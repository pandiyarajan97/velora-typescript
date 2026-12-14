import { existsSync, readFileSync } from 'node:fs';

/** Parses .env files with ${VAR} expansion into process.env. */
export class EnvLoader {
  load(path: string, overwrite = false): void {
    if (!existsSync(path)) return;
    const raw = readFileSync(path, 'utf8');
    for (const rawLine of raw.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;
      const idx = line.indexOf('=');
      if (idx <= 0) continue;
      const key = line.slice(0, idx).trim();
      let val = line.slice(idx + 1).trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1);
      }
      val = val.replace(/\$\{([A-Za-z0-9_]+)\}/g, (_, k: string) => process.env[k] ?? '');
      if (overwrite || !(key in process.env)) {
        process.env[key] = val;
      }
    }
  }
}

/** Reads typed environment values with fallback casting. */
export function env<T = string>(key: string, fallback?: T): T {
  const raw = process.env[key];
  if (raw === undefined || raw === '') return fallback as T;
  if (typeof fallback === 'boolean') {
    return (raw.toLowerCase() === 'true' || raw === '1') as T;
  }
  if (typeof fallback === 'number') {
    const n = Number(raw);
    return (Number.isNaN(n) ? fallback : n) as T;
  }
  return raw as T;
}

/** Dot-notation configuration store. */
export class ConfigRepository {
  private items: Record<string, any>;

  constructor(initial: Record<string, any> = {}) {
    this.items = initial;
  }

  get<T = unknown>(key: string, fallback?: T): T {
    if (!key) return this.items as T;
    let curr: any = this.items;
    for (const part of key.split('.')) {
      if (curr == null || typeof curr !== 'object' || !(part in curr)) {
        return fallback as T;
      }
      curr = curr[part];
    }
    return curr as T;
  }

  set(key: string, value: unknown): void {
    const parts = key.split('.');
    let curr = this.items;
    for (let i = 0; i < parts.length - 1; i++) {
      const p = parts[i];
      if (typeof curr[p] !== 'object' || curr[p] === null) {
        curr[p] = {};
      }
      curr = curr[p];
    }
    curr[parts[parts.length - 1]] = value;
  }
}
