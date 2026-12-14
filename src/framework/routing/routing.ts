import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { Model, Row } from '../database/database.js';
import {
  FormRequestContract,
  HandlerFn,
  HttpException,
  MiddlewareFn,
  toVeloraResponse,
  VeloraRequest,
  VeloraResponse,
} from '../http/http.js';
import { OpenApiFieldSpec, schemaToOpenApi } from '../validation/validator.js';

export interface GroupOptions {
  prefix?: string;
  middleware?: string[];
  as?: string;
  tags?: string[];
}

export class RouteDefinition {
  public name = '';
  public middleware: string[] = [];
  public constraints: Record<string, string> = {};
  public summaryText = '';
  public tags: string[] = [];
  public requestSchema?: Record<string, OpenApiFieldSpec>;

  constructor(
    public readonly methods: string[],
    public readonly uri: string,
    public readonly handler: HandlerFn,
    public readonly segments: string[],
    public readonly paramNames: (string | undefined)[],
    private readonly namePrefix = '',
    initialTags: string[] = []
  ) {
    this.tags = [...initialTags];
  }

  setName(name: string): this {
    this.name = `${this.namePrefix}${name}`;
    return this;
  }

  where(param: string, regex: string): this {
    this.constraints[param] = regex;
    return this;
  }

  whereNumber(param: string): this {
    return this.where(param, '^[0-9]+$');
  }

  summary(text: string): this {
    this.summaryText = text;
    return this;
  }

  schema(fields: Record<string, OpenApiFieldSpec>): this {
    this.requestSchema = fields;
    return this;
  }
}

export type ModelBinder = (value: string, req: VeloraRequest) => any | Promise<any>;

export interface ResourceController {
  index: HandlerFn;
  store: HandlerFn;
  show: HandlerFn;
  update: HandlerFn;
  destroy: HandlerFn;
}

/** Expressive Laravel-inspired Router with Route Model Binding and OpenAPI 3.1 export. */
export class Router {
  private routesList: RouteDefinition[] = [];
  private groupStack: GroupOptions[] = [];
  private middlewareAliases = new Map<string, MiddlewareFn>();
  private middlewareGroups = new Map<string, string[]>();
  private binders = new Map<string, ModelBinder>();

  aliasMiddleware(name: string, fn: MiddlewareFn): void {
    this.middlewareAliases.set(name, fn);
  }

  middlewareGroup(name: string, aliases: string[]): void {
    this.middlewareGroups.set(name, aliases);
  }

  model<T extends Row>(param: string, model: Model<T>): void {
    this.bind(param, (val) => model.findOrFail(val));
  }

  bind(param: string, fn: ModelBinder): void {
    this.binders.set(param, fn);
  }

  group(opts: GroupOptions, fn: (r: Router) => void): void {
    this.groupStack.push(opts);
    try {
      fn(this);
    } finally {
      this.groupStack.pop();
    }
  }

  add(methods: string[], uri: string, target: HandlerFn | { handler: HandlerFn; contract: FormRequestContract<any> }): RouteDefinition {
    const prefixes: string[] = [];
    const mws: string[] = [];
    const tags: string[] = [];
    let namePrefix = '';

    for (const g of this.groupStack) {
      const p = (g.prefix ?? '').replace(/^\/+|\/+$/g, '');
      if (p) prefixes.push(p);
      if (g.middleware) mws.push(...g.middleware);
      if (g.as) namePrefix += g.as;
      if (g.tags) tags.push(...g.tags);
    }
    const clean = uri.replace(/^\/+|\/+$/g, '');
    if (clean) prefixes.push(clean);
    const fullUri = '/' + prefixes.join('/');

    const segs = splitSegments(fullUri);
    const paramNames = segs.map((s) => (s.startsWith('{') && s.endsWith('}') ? s.slice(1, -1) : undefined));

    const handler = typeof target === 'function' ? target : target.handler;
    const def = new RouteDefinition(methods, fullUri, handler, segs, paramNames, namePrefix, tags);
    def.middleware = mws;
    if (namePrefix) def.name = namePrefix;

    if (typeof target !== 'function') {
      def.requestSchema = target.contract.schema;
      if (target.contract.summary) def.summaryText = target.contract.summary;
      if (target.contract.tags?.length) def.tags = [...def.tags, ...target.contract.tags];
    }

    this.routesList.push(def);
    return def;
  }

  get(uri: string, target: HandlerFn | { handler: HandlerFn; contract: FormRequestContract<any> }): RouteDefinition {
    return this.add(['GET', 'HEAD'], uri, target);
  }
  post(uri: string, target: HandlerFn | { handler: HandlerFn; contract: FormRequestContract<any> }): RouteDefinition {
    return this.add(['POST'], uri, target);
  }
  put(uri: string, target: HandlerFn | { handler: HandlerFn; contract: FormRequestContract<any> }): RouteDefinition {
    return this.add(['PUT'], uri, target);
  }
  patch(uri: string, target: HandlerFn | { handler: HandlerFn; contract: FormRequestContract<any> }): RouteDefinition {
    return this.add(['PATCH'], uri, target);
  }
  delete(uri: string, target: HandlerFn | { handler: HandlerFn; contract: FormRequestContract<any> }): RouteDefinition {
    return this.add(['DELETE'], uri, target);
  }
  match(methods: string[], uri: string, target: HandlerFn | { handler: HandlerFn; contract: FormRequestContract<any> }): RouteDefinition {
    return this.add(methods, uri, target);
  }

  apiResource(name: string, ctrl: ResourceController): void {
    const clean = name.replace(/^\/+|\/+$/g, '');
    const singular = clean.endsWith('s') ? clean.slice(0, -1) : 'id';
    this.get(`/${clean}`, ctrl.index).setName(`${clean}.index`);
    this.post(`/${clean}`, ctrl.store).setName(`${clean}.store`);
    this.get(`/${clean}/{${singular}}`, ctrl.show).setName(`${clean}.show`);
    this.match(['PUT', 'PATCH'], `/${clean}/{${singular}}`, ctrl.update).setName(`${clean}.update`);
    this.delete(`/${clean}/{${singular}}`, ctrl.destroy).setName(`${clean}.destroy`);
  }

  routes(): RouteDefinition[] {
    return [...this.routesList];
  }

  findByName(name: string): RouteDefinition | undefined {
    return this.routesList.find((r) => r.name === name);
  }

  async dispatch(req: VeloraRequest): Promise<VeloraResponse> {
    const reqSegs = splitSegments(req.path);
    let pathMatched = false;
    const allowed: string[] = [];

    for (const rec of this.routesList) {
      const params = matchSegments(rec, reqSegs);
      if (!params) continue;
      pathMatched = true;
      allowed.push(...rec.methods);
      if (!rec.methods.includes(req.method)) continue;

      req.params = params;
      for (const [k, v] of Object.entries(params)) {
        const binder = this.binders.get(k);
        if (binder) {
          req.boundModels[k] = await binder(v, req);
        }
      }

      const mws = this.resolveMiddleware(rec.middleware);
      const runChain = (idx: number): Promise<VeloraResponse> => {
        if (idx >= mws.length) {
          return Promise.resolve(rec.handler(req)).then(toVeloraResponse);
        }
        return Promise.resolve(mws[idx](req, () => runChain(idx + 1)));
      };
      return runChain(0);
    }

    if (pathMatched) {
      throw new HttpException(405, 'Method Not Allowed.', { Allow: [...new Set(allowed)].join(', ') });
    }
    throw new HttpException(404, 'Not Found.');
  }

  /** FastAPI-inspired OpenAPI 3.1 schema compiler from registered routes & contracts. */
  toOpenApiSpec(title: string, version = '1.0.0'): Record<string, any> {
    const paths: Record<string, Record<string, any>> = {};
    for (const rec of this.routesList) {
      if (rec.uri === '/openapi.json' || rec.uri === '/docs') continue;
      paths[rec.uri] ??= {};
      for (const m of rec.methods) {
        if (m === 'HEAD') continue;
        const lower = m.toLowerCase();
        const parameters = rec.paramNames
          .filter((p): p is string => Boolean(p))
          .map((name) => ({ name, in: 'path', required: true, schema: { type: 'string' } }));
        const op: Record<string, any> = {
          summary: rec.summaryText || rec.name || `${m} ${rec.uri}`,
          tags: rec.tags.length ? rec.tags : ['Default'],
          responses: { '200': { description: 'Success' } },
        };
        if (parameters.length) op.parameters = parameters;
        if (rec.middleware.includes('auth:api')) op.security = [{ BearerAuth: [] }];
        if (rec.requestSchema && ['post', 'put', 'patch'].includes(lower)) {
          op.requestBody = {
            required: true,
            content: { 'application/json': { schema: schemaToOpenApi(rec.requestSchema) } },
          };
        }
        paths[rec.uri][lower] = op;
      }
    }
    return {
      openapi: '3.1.0',
      info: { title, version },
      components: {
        securitySchemes: {
          BearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
        },
      },
      paths,
    };
  }

  private resolveMiddleware(names: string[]): MiddlewareFn[] {
    const out: MiddlewareFn[] = [];
    for (const n of names) {
      const grp = this.middlewareGroups.get(n);
      if (grp) {
        out.push(...this.resolveMiddleware(grp));
        continue;
      }
      const mw = this.middlewareAliases.get(n);
      if (mw) out.push(mw);
    }
    return out;
  }
}

function splitSegments(uri: string): string[] {
  const clean = uri.replace(/^\/+|\/+$/g, '');
  return clean ? clean.split('/') : [];
}

function matchSegments(rec: RouteDefinition, reqSegs: string[]): Record<string, string> | undefined {
  if (rec.segments.length !== reqSegs.length) return undefined;
  const params: Record<string, string> = {};
  for (let i = 0; i < rec.segments.length; i++) {
    const pName = rec.paramNames[i];
    if (pName) {
      const val = reqSegs[i];
      const pattern = rec.constraints[pName];
      if (pattern && !new RegExp(pattern).test(val)) return undefined;
      params[pName] = val;
    } else if (rec.segments[i] !== reqSegs[i]) {
      return undefined;
    }
  }
  return params;
}

/** Named route URL builder & HMAC-SHA256 Signed URLs. */
export class UrlGenerator {
  private readonly secret: Uint8Array;

  constructor(private readonly router: Router, private readonly baseUrl: string, appKey: string) {
    this.secret = createHash('sha256').update(appKey).digest() as Uint8Array;
  }

  route(name: string, params: Record<string, string | number> = {}): string {
    const rec = this.router.findByName(name);
    if (!rec) throw new Error(`Route "${name}" not found.`);
    let uri = rec.uri;
    for (const [k, v] of Object.entries(params)) {
      uri = uri.replace(`{${k}}`, encodeURIComponent(String(v)));
    }
    return `${this.baseUrl.replace(/\/+$/, '')}${uri}`;
  }

  temporarySignedRoute(name: string, ttlSeconds: number, params: Record<string, string | number> = {}): string {
    const base = this.route(name, params);
    const expires = Math.floor(Date.now() / 1000) + ttlSeconds;
    const unsigned = `${base}?expires=${expires}`;
    const sig = createHmac('sha256', this.secret).update(unsigned).digest('hex');
    return `${unsigned}&signature=${sig}`;
  }

  hasValidSignature(req: VeloraRequest): boolean {
    const sig = req.query['signature'];
    if (!sig) return false;
    const exp = Number(req.query['expires'] ?? '0');
    if (exp && Math.floor(Date.now() / 1000) > exp) return false;

    const entries = Object.entries(req.query)
      .filter(([k]) => k !== 'signature')
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`);
    const base = `${this.baseUrl.replace(/\/+$/, '')}${req.path}${entries.length ? `?${entries.join('&')}` : ''}`;
    const expected = createHmac('sha256', this.secret).update(base).digest();
    const got = Buffer.from(sig, 'hex');
    return expected.length === got.length && timingSafeEqual(expected, got);
  }
}
