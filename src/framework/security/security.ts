import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  scryptSync,
  timingSafeEqual,
} from 'node:crypto';
import { DatabaseManager, Row } from '../database/database.js';

/** Salted scrypt password hashing manager. */
export class HashManager {
  make(plain: string): string {
    const salt = randomBytes(16).toString('hex');
    const derived = scryptSync(plain, salt, 32).toString('hex');
    return `scrypt$${salt}$${derived}`;
  }

  check(plain: string, stored: string): boolean {
    const parts = stored.split('$');
    if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
    const [, salt, expectedHex] = parts;
    const derived = scryptSync(plain, salt, 32);
    const expected = Buffer.from(expectedHex, 'hex');
    return derived.length === expected.length && timingSafeEqual(derived, expected);
  }
}

/** AES-256-GCM authenticated encryption. */
export class Encrypter {
  private readonly key: Uint8Array;

  constructor(rawKey: string) {
    const cleaned = rawKey.startsWith('base64:') ? rawKey.slice(7) : rawKey;
    const decoded = Buffer.from(cleaned, 'base64');
    if (decoded.length === 32) {
      this.key = decoded;
    } else {
      this.key = createHash('sha256').update(rawKey).digest() as Uint8Array;
    }
  }

  encrypt(plaintext: string): string {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.key, iv);
    const enc = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();
    return Buffer.concat([iv, tag, enc]).toString('base64');
  }

  decrypt(payload: string): string {
    const raw = Buffer.from(payload, 'base64');
    const iv = raw.slice(0, 12);
    const tag = raw.slice(12, 28);
    const data = raw.slice(28);
    const decipher = createDecipheriv('aes-256-gcm', this.key, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
  }
}

export type PolicyFn<U = Row, T = any> = (user: U | undefined, target?: T) => boolean;

/** Authorization Gate & Resource Policy registry. */
export class Gate {
  private abilities = new Map<string, PolicyFn>();
  private policies = new Map<string, Record<string, PolicyFn>>();

  define(ability: string, fn: PolicyFn): void {
    this.abilities.set(ability, fn);
  }

  policy(resource: string, handlers: Record<string, PolicyFn>): void {
    this.policies.set(resource, handlers);
  }

  allows(user: Row | undefined, ability: string, resource?: string, target?: any): boolean {
    if (resource) {
      const fn = this.policies.get(resource)?.[ability];
      if (fn) return fn(user, target);
    }
    const abilityFn = this.abilities.get(ability);
    return abilityFn ? abilityFn(user, target) : false;
  }
}

/** Issues and verifies Sanctum Personal Access Tokens and HS256 JWTs. */
export class AuthManager {
  private readonly secret: Uint8Array;
  private readonly hash = new HashManager();

  constructor(private readonly db: DatabaseManager, appKey: string) {
    this.secret = createHash('sha256').update(appKey).digest() as Uint8Array;
  }

  attempt(email: string, password: string): Row | undefined {
    const user = this.db.table('users').where('email', email).first();
    if (!user || !this.hash.check(password, String(user.password))) return undefined;
    return user;
  }

  issueToken(user: Row, name = 'api-token'): string {
    const plain = randomBytes(24).toString('hex');
    const tokenHash = createHash('sha256').update(plain).digest('hex');
    const rec = this.db.table('personal_access_tokens').insert({
      user_id: user.id,
      name,
      token: tokenHash,
      abilities: '["*"]',
      created_at: new Date().toISOString(),
    });
    return `${rec.id}|${plain}`;
  }

  verifyToken(bearer: string): Row | undefined {
    const token = bearer.replace(/^Bearer\s+/i, '').trim();
    if (!token) return undefined;

    if (token.includes('|')) {
      const [id, plain] = token.split('|', 2);
      const tokenHash = createHash('sha256').update(plain).digest('hex');
      const pat = this.db
        .table('personal_access_tokens')
        .where('id', Number(id))
        .where('token', tokenHash)
        .first();
      if (!pat) return undefined;
      return this.db.table('users').where('id', pat.user_id).first();
    }

    const claims = this.verifyJwt(token);
    if (!claims) return undefined;
    return this.db.table('users').where('id', claims.sub).first();
  }

  revokeToken(bearer: string): void {
    const token = bearer.replace(/^Bearer\s+/i, '').trim();
    if (!token.includes('|')) return;
    const [id] = token.split('|', 2);
    this.db.table('personal_access_tokens').where('id', Number(id)).delete();
  }

  issueJwt(user: Row, ttlSeconds = 3600): string {
    const hdr = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
    const payload = Buffer.from(
      JSON.stringify({ sub: user.id, exp: Math.floor(Date.now() / 1000) + ttlSeconds })
    ).toString('base64url');
    const unsigned = `${hdr}.${payload}`;
    const sig = createHmac('sha256', this.secret).update(unsigned).digest('base64url');
    return `${unsigned}.${sig}`;
  }

  verifyJwt(token: string): Record<string, any> | undefined {
    const parts = token.split('.');
    if (parts.length !== 3) return undefined;
    const unsigned = `${parts[0]}.${parts[1]}`;
    const expected = createHmac('sha256', this.secret).update(unsigned).digest();
    const got = Buffer.from(parts[2], 'base64url');
    if (expected.length !== got.length || !timingSafeEqual(expected, got)) return undefined;
    const claims = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
    if (typeof claims.exp === 'number' && claims.exp < Math.floor(Date.now() / 1000)) return undefined;
    return claims;
  }
}
