import { IncomingMessage } from 'node:http';
import { PaginatedResult, RecordNotFoundError, Row } from '../database/database.js';
import { AuthManager } from '../security/security.js';
import { OpenApiFieldSpec, schemaToRules, ValidationException, Validator } from '../validation/validator.js';

export class HttpException extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly headers: Record<string, string> = {}
  ) {
    super(message);
    this.name = 'HttpException';
  }
}

export function abort(status: number, message: string): never {
  throw new HttpException(status, message);
}

/** HTTP Response object returned by handlers and middleware. */
export class VeloraResponse {
  public readonly headers: Record<string, string>;

  constructor(
    public body: string,
    public statusCode = 200,
    headers: Record<string, string> = {}
  ) {
    this.headers = { ...headers };
  }

  header(name: string, value: string): this {
    this.headers[name] = value;
    return this;
  }

  status(code: number): this {
    this.statusCode = code;
    return this;
  }

  static json(data: unknown, status = 200): VeloraResponse {
    return new VeloraResponse(JSON.stringify(data), status, {
      'Content-Type': 'application/json; charset=utf-8',
    });
  }

  static html(html: string, status = 200): VeloraResponse {
    return new VeloraResponse(html, status, {
      'Content-Type': 'text/html; charset=utf-8',
    });
  }

  static text(text: string, status = 200): VeloraResponse {
    return new VeloraResponse(text, status, {
      'Content-Type': 'text/plain; charset=utf-8',
    });
  }
}

/** Typed HTTP Request wrapper with params, query, user, bound models, and validation. */
export class VeloraRequest<
  TBody extends Record<string, any> = Record<string, any>,
  TParams extends Record<string, string> = Record<string, string>,
> {
  public params: TParams = {} as TParams;
  public boundModels: Record<string, any> = {};
  public query: Record<string, string> = {};
  private authUser?: Row;
  private bearer = '';
  public validatedBody?: TBody;

  constructor(
    public readonly method: string,
    public readonly path: string,
    public readonly headers: Record<string, string>,
    private readonly rawBody: string,
    private readonly validator: Validator,
    public readonly remoteAddr = '127.0.0.1',
    public readonly rawUrl = path
  ) {}

  static async fromNode(req: IncomingMessage, validator: Validator): Promise<VeloraRequest> {
    const chunks: Uint8Array[] = [];
    for await (const chunk of req) chunks.push(chunk);
    const bodyStr = chunks.length ? Buffer.concat(chunks).toString('utf8') : '';
    const fullUrl = req.url ?? '/';
    const [path, queryStr] = fullUrl.split('?', 2);
    const headers: Record<string, string> = {};
    for (const [k, v] of Object.entries(req.headers)) {
      if (typeof v === 'string') headers[k.toLowerCase()] = v;
      else if (Array.isArray(v)) headers[k.toLowerCase()] = v[0] ?? '';
    }
    const vReq = new VeloraRequest(
      (req.method ?? 'GET').toUpperCase(),
      path || '/',
      headers,
      bodyStr,
      validator,
      req.socket?.remoteAddress ?? '127.0.0.1',
      fullUrl
    );
    if (queryStr) {
      for (const pair of queryStr.split('&')) {
        const [k, v = ''] = pair.split('=', 2);
        if (k) vReq.query[decodeURIComponent(k)] = decodeURIComponent(v);
      }
    }
    return vReq;
  }

  integer(key: string, fallback = 0): number {
    const raw = this.query[key];
    if (!raw) return fallback;
    const n = Number.parseInt(raw, 10);
    return Number.isNaN(n) ? fallback : n;
  }

  bearerToken(): string {
    const auth = this.headers['authorization'] ?? '';
    return auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
  }

  jsonBody(): Record<string, any> {
    if (!this.rawBody.trim()) return {};
    try {
      return JSON.parse(this.rawBody);
    } catch {
      return {};
    }
  }

  validate<T extends Record<string, any> = Record<string, any>>(rules: Record<string, string>): T {
    return this.validator.validate<T>(this.jsonBody(), rules);
  }

  setUser(user: Row, token: string): void {
    this.authUser = user;
    this.bearer = token;
  }

  user(): Row | undefined {
    return this.authUser;
  }

  token(): string {
    return this.bearer;
  }
}

export type HandlerResult = VeloraResponse | Record<string, any> | string | void;
export type HandlerFn = (req: VeloraRequest<any, any>) => HandlerResult | Promise<HandlerResult>;
export type MiddlewareFn = (
  req: VeloraRequest,
  next: () => Promise<VeloraResponse>
) => Promise<VeloraResponse> | VeloraResponse;

export function toVeloraResponse(res: HandlerResult): VeloraResponse {
  if (res instanceof VeloraResponse) return res;
  if (typeof res === 'string') return VeloraResponse.html(res);
  if (res === undefined || res === null) return VeloraResponse.text('', 204);
  return VeloraResponse.json(res);
}

/** FastAPI-inspired + Laravel FormRequest contract with OpenAPI schema generation. */
export interface FormRequestContract<TBody extends Record<string, any> = Record<string, any>> {
  tags?: string[];
  summary?: string;
  schema: Record<string, OpenApiFieldSpec>;
  authorize?: (req: VeloraRequest) => boolean;
  handle: (req: VeloraRequest<TBody>) => HandlerResult | Promise<HandlerResult>;
}

export function defineEndpoint<TBody extends Record<string, any> = Record<string, any>>(
  contract: FormRequestContract<TBody>
): { handler: HandlerFn; contract: FormRequestContract<TBody> } {
  const rules = schemaToRules(contract.schema);
  const handler: HandlerFn = async (req) => {
    if (contract.authorize && !contract.authorize(req)) {
      abort(403, 'This action is unauthorized.');
    }
    req.validatedBody = req.validate<TBody>(rules);
    return contract.handle(req as VeloraRequest<TBody>);
  };
  return { handler, contract };
}

export function renderError(err: unknown, debug: boolean): VeloraResponse {
  if (err instanceof ValidationException) {
    return VeloraResponse.json({ message: err.message, errors: err.errors }, 422);
  }
  if (err instanceof HttpException) {
    const resp = VeloraResponse.json({ message: err.message }, err.status);
    for (const [k, v] of Object.entries(err.headers)) resp.header(k, v);
    return resp;
  }
  if (err instanceof RecordNotFoundError) {
    return VeloraResponse.json({ message: 'Resource not found.' }, 404);
  }
  const message = debug && err instanceof Error ? err.message : 'Server Error';
  return VeloraResponse.json({ message }, 500);
}

export function corsMiddleware(origin = '*'): MiddlewareFn {
  return async (req, next) => {
    if (req.method === 'OPTIONS') {
      return VeloraResponse.text('', 204)
        .header('Access-Control-Allow-Origin', origin)
        .header('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS')
        .header('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    }
    const resp = await next();
    return resp.header('Access-Control-Allow-Origin', origin);
  };
}

export function securityHeadersMiddleware(): MiddlewareFn {
  return async (_req, next) => {
    const resp = await next();
    return resp
      .header('X-Content-Type-Options', 'nosniff')
      .header('X-Frame-Options', 'SAMEORIGIN')
      .header('X-XSS-Protection', '1; mode=block');
  };
}

export function authenticateMiddleware(auth: AuthManager): MiddlewareFn {
  return async (req, next) => {
    const token = req.bearerToken();
    if (!token) abort(401, 'Unauthenticated.');
    const user = auth.verifyToken(token);
    if (!user) abort(401, 'Unauthenticated.');
    req.setUser(user, token);
    return next();
  };
}

export class RateLimiter {
  private buckets = new Map<string, number[]>();

  allow(key: string, limit: number, windowMs: number): { allowed: boolean; remaining: number } {
    const now = Date.now();
    const kept = (this.buckets.get(key) ?? []).filter((ts) => ts > now - windowMs);
    if (kept.length >= limit) {
      this.buckets.set(key, kept);
      return { allowed: false, remaining: 0 };
    }
    kept.push(now);
    this.buckets.set(key, kept);
    return { allowed: true, remaining: limit - kept.length };
  }
}

export function jsonResourceCollection<T extends Row>(
  paginated: PaginatedResult<T>,
  transform: (row: T) => Record<string, any>
): Record<string, any> {
  return {
    data: paginated.data.map(transform),
    meta: {
      total: paginated.total,
      per_page: paginated.per_page,
      current_page: paginated.current_page,
      last_page: paginated.last_page,
    },
  };
}
