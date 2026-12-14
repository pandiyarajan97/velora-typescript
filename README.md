# Velora TypeScript Framework

**An enterprise-grade, Laravel-inspired & FastAPI-typed full-stack Node.js TypeScript framework with zero external runtime dependencies.**

Velora TypeScript combines **strict TypeScript** and **FastAPI-style typed endpoint contracts + automatic OpenAPI 3.1 (`/docs`, `/openapi.json`)** with **Taylor Otwell's Laravel architecture** on **Node.js 22+ (ESM + `node:sqlite`)**.

---

## Feature Parity Matrix

| Domain | Velora TypeScript Subsystem | Key Capabilities |
| :--- | :--- | :--- |
| **Core & IoC** | `Application`, `Container`, `ServiceProvider` | Typed `make<T>()`, `bind`, `singleton`, `scoped` (`AsyncLocalStorage`), `when().needs().give()`, `tag`, `extend`, circular detection |
| **Config & Env** | `EnvLoader`, `ConfigRepository`, `env()` | `.env` parsing with `${VAR}` expansion, typed `env<T>()` casting, dot-notation `cfg.get<T>()` |
| **HTTP, Routing & OpenAPI** | `Router`, `RouteDefinition`, `UrlGenerator`, `defineEndpoint` | Route groups, `apiResource`, regex constraints, Route Model Binding, HMAC-SHA256 Signed URLs, FastAPI-style `defineEndpoint<TBody>()` generating OpenAPI 3.1 (`/openapi.json` & `/docs`) |
| **Validation & Views** | `Validator`, `ValidationException`, `BladeEngine` | Pipe-delimited rules (`unique`/`exists`, `confirmed`, `sometimes`) + `schemaToRules()` compiler, `.vel.html` templates (`@foreach`, `@if`, XSS escaping) |
| **Database & ORM** | `DatabaseManager`, `QueryBuilder`, `SchemaBuilder`, `Migrator`, `Model<T>` | Native `node:sqlite` (`DatabaseSync`), Blueprint DDL migrations with batching & rollback, typed `Model<T>` (`SoftDeletes`, `Timestamps`, `Observers`, `Paginate`, `transaction`) |
| **Auth & Security** | `AuthManager`, `Gate`, `HashManager`, `Encrypter` | Sanctum Personal Access Tokens + HS256 JWT, `Gate` & `PolicyFn`, `scrypt` password hashing, `AES-256-GCM` encryption |
| **Async & CLI** | `CacheManager`, `EventDispatcher`, `QueueManager`, `Mailer`, `FilesystemManager`, `TestCase` | TTL cache + locks, wildcard events, job queue retries, `.fake()` test helpers, `craft` CLI (`npm run craft -- ...`), `TestCase` |

---

## Quick Start

```bash
cd velora-typescript

# 1. Create environment file & build TypeScript
cp .env.example .env
npm run build

# 2. Generate key, migrate SQLite & seed starter data
npm run craft -- key:generate
npm run craft -- migrate
npm run craft -- db:seed

# 3. Inspect routes & export OpenAPI spec
npm run craft -- route:list
npm run craft -- docs:export

# 4. Run typecheck + automated test suite
npm run typecheck
npm test

# 5. Start the server (OpenAPI UI at http://127.0.0.1:3000/docs)
npm start
```

---

## Documentation

- [End-to-End Developer Guide (Markdown)](docs/developer-guide.md)
