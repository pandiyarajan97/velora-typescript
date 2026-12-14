import { createServer, IncomingMessage, Server, ServerResponse } from 'node:http';
import { isAbsolute, join } from 'node:path';
import { ConfigRepository, env, EnvLoader } from '../config/config.js';
import { Container } from '../container/container.js';
import { DatabaseManager } from '../database/database.js';
import {
  authenticateMiddleware,
  corsMiddleware,
  MiddlewareFn,
  RateLimiter,
  renderError,
  securityHeadersMiddleware,
  VeloraRequest,
  VeloraResponse,
} from '../http/http.js';
import { Router, UrlGenerator } from '../routing/routing.js';
import { AuthManager, Encrypter, Gate, HashManager } from '../security/security.js';
import {
  CacheManager,
  EventDispatcher,
  FilesystemManager,
  LogManager,
  Mailer,
  QueueManager,
} from '../services/services.js';
import { Validator } from '../validation/validator.js';
import { ViewFactory } from '../view/view.js';

export interface ServiceProvider {
  register?(app: Application): void;
  boot?(app: Application): void;
}

/** Root Velora TypeScript Application & IoC Container. */
export class Application extends Container {
  public readonly cfg: ConfigRepository;
  public readonly db: DatabaseManager;
  public readonly router: Router;
  public readonly url: UrlGenerator;
  public readonly auth: AuthManager;
  public readonly gate: Gate;
  public readonly hash: HashManager;
  public readonly crypt: Encrypter;
  public readonly validator: Validator;
  public readonly cache: CacheManager;
  public readonly events: EventDispatcher;
  public readonly queue: QueueManager;
  public readonly mail: Mailer;
  public readonly storage: FilesystemManager;
  public readonly log: LogManager;
  public readonly views: ViewFactory;
  public readonly rateLimiter: RateLimiter;

  private globalMiddleware: MiddlewareFn[];
  private providers: ServiceProvider[] = [];
  private booted = false;

  constructor(public readonly basePath: string, envFile?: string) {
    super();
    new EnvLoader().load(envFile ?? join(basePath, '.env'));

    const appKey = env('APP_KEY', 'base64:dmVsb3JhLXR5cGVzY3JpcHQtMzItYnl0ZS1rZXk=');
    const appUrl = env('APP_URL', 'http://localhost:3000');
    let dbLoc = env('DB_DATABASE', 'database/velora.sqlite');
    if (dbLoc !== ':memory:' && !isAbsolute(dbLoc)) {
      dbLoc = join(basePath, dbLoc);
    }

    this.cfg = new ConfigRepository({
      app: {
        name: env('APP_NAME', 'VeloraTS'),
        env: env('APP_ENV', 'local'),
        debug: env('APP_DEBUG', true),
        url: appUrl,
        key: appKey,
      },
      database: {
        connection: env('DB_CONNECTION', 'sqlite'),
        database: dbLoc,
      },
    });

    this.db = new DatabaseManager(dbLoc);
    this.router = new Router();
    this.url = new UrlGenerator(this.router, appUrl, appKey);
    this.auth = new AuthManager(this.db, appKey);
    this.gate = new Gate();
    this.hash = new HashManager();
    this.crypt = new Encrypter(appKey);
    this.validator = new Validator(this.db);
    this.cache = new CacheManager();
    this.events = new EventDispatcher();
    this.queue = new QueueManager();
    this.mail = new Mailer();
    this.storage = new FilesystemManager(join(basePath, 'storage/app'));
    this.log = new LogManager();
    this.views = new ViewFactory(join(basePath, 'resources/views'));
    this.rateLimiter = new RateLimiter();

    this.globalMiddleware = [corsMiddleware('*'), securityHeadersMiddleware()];

    this.router.aliasMiddleware('auth:api', authenticateMiddleware(this.auth));
    this.router.middlewareGroup('web', []);
    this.router.middlewareGroup('api', []);

    // Built-in FastAPI-inspired OpenAPI endpoints
    this.router.get('/openapi.json', () =>
      this.router.toOpenApiSpec(this.cfg.get('app.name', 'VeloraTS'))
    );
    this.router.get('/docs', () =>
      VeloraResponse.html(`<!doctype html>
<html><head><title>${this.cfg.get('app.name', 'VeloraTS')} API Docs</title>
<style>body{font-family:system-ui,sans-serif;max-width:900px;margin:40px auto;padding:0 20px}pre{background:#0f172a;color:#e2e8f0;padding:16px;border-radius:8px;overflow:auto}</style>
</head><body><h1>${this.cfg.get('app.name', 'VeloraTS')} — OpenAPI 3.1</h1>
<p>JSON spec: <a href="/openapi.json">/openapi.json</a></p>
<pre id="spec">Loading...</pre>
<script>fetch('/openapi.json').then(r=>r.json()).then(d=>{document.getElementById('spec').textContent=JSON.stringify(d,null,2);});</script>
</body></html>`)
    );

    this.instance('app', this);
    this.instance('config', this.cfg);
    this.instance('db', this.db);
    this.instance('router', this.router);
    this.instance('auth', this.auth);
    this.instance('gate', this.gate);
  }

  registerProvider(provider: ServiceProvider): void {
    this.providers.push(provider);
    provider.register?.(this);
    if (this.booted) provider.boot?.(this);
  }

  boot(): void {
    if (this.booted) return;
    for (const p of this.providers) p.boot?.(this);
    this.booted = true;
  }

  async handleRequest(req: VeloraRequest): Promise<VeloraResponse> {
    this.boot();
    return this.runInScope(async () => {
      try {
        const runGlobal = (idx: number): Promise<VeloraResponse> => {
          if (idx >= this.globalMiddleware.length) {
            return this.router.dispatch(req);
          }
          return Promise.resolve(this.globalMiddleware[idx](req, () => runGlobal(idx + 1)));
        };
        return await runGlobal(0);
      } catch (err) {
        return renderError(err, this.cfg.get('app.debug', false));
      }
    });
  }

  createHttpServer(): Server {
    return createServer(async (nodeReq: IncomingMessage, nodeRes: ServerResponse) => {
      const req = await VeloraRequest.fromNode(nodeReq, this.validator);
      const resp = await this.handleRequest(req);
      nodeRes.statusCode = resp.statusCode;
      for (const [k, v] of Object.entries(resp.headers)) {
        nodeRes.setHeader(k, v);
      }
      nodeRes.end(resp.body);
    });
  }
}
