import { Application, VeloraResponse } from '../framework/index.js';

export function registerWebRoutes(app: Application): void {
  app.router.group({ middleware: ['web'], tags: ['Web'] }, (r) => {
    r.get('/', () => {
      const html = app.views.make('welcome', {
        version: '1.0.0',
        title: 'Velora TypeScript Enterprise Framework',
        subtitle: 'Strict TypeScript, FastAPI-inspired OpenAPI schemas, and Laravel batteries-included DX on Node.js 22+.',
        features: [
          'Strict TypeScript IoC Container (AsyncLocalStorage Scoped, Contextual & Tagged)',
          'FastAPI-Style Typed Endpoint Contracts & Auto OpenAPI 3.1 (/docs, /openapi.json)',
          'SQLite QueryBuilder, Migrations & Typed Eloquent Models (node:sqlite)',
          'Sanctum PAT & HS256 JWT Auth, AES-256-GCM Encryption, Gates & Policies',
          'Queues, TTL Cache & Locks, Wildcard Events, Blade Views & Craft CLI',
        ],
      });
      return VeloraResponse.html(html);
    }).setName('home').summary('Welcome page');

    r.get('/health', () => ({ status: 'ok', timestamp: new Date().toISOString() }))
      .setName('health')
      .summary('Health check');
  });
}
