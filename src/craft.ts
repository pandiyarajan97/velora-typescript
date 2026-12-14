import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createApplication } from './bootstrap/app.js';
import { allMigrations } from './database/migrations/migrations.js';
import { seedDatabase } from './database/seeders/DatabaseSeeder.js';
import { Migrator } from './framework/index.js';

const cwd = process.cwd();
const [cmd = 'list', ...args] = process.argv.slice(2);

function printHelp(): void {
  console.log(`Velora TypeScript Craft CLI

Available commands:
  list               List all available Craft commands
  serve              Start the HTTP server (--port=3000)
  route:list         List all registered web, API, and OpenAPI routes
  migrate            Run pending SQLite migrations
  migrate:rollback   Rollback the last migration batch
  migrate:refresh    Rollback and re-run all migrations
  db:seed            Seed starter database records
  key:generate       Generate an AES-256-GCM APP_KEY in .env
  docs:export        Export openapi.json to storage/openapi.json
  make:controller    Scaffold a TypeScript controller in src/app/Http/Controllers`);
}

if (cmd === 'list') {
  printHelp();
  process.exit(0);
}

if (cmd === 'key:generate') {
  const key = `base64:${randomBytes(32).toString('base64')}`;
  const envPath = join(cwd, '.env');
  const raw = existsSync(envPath) ? readFileSync(envPath, 'utf8') : '';
  const updated = /^APP_KEY=.*$/m.test(raw)
    ? raw.replace(/^APP_KEY=.*$/m, `APP_KEY=${key}`)
    : `${raw.trim()}\nAPP_KEY=${key}\n`;
  writeFileSync(envPath, updated);
  console.log('Application key set successfully.');
  process.exit(0);
}

if (cmd === 'make:controller') {
  const name = args[0];
  if (!name) {
    console.error('Usage: craft make:controller <Name>');
    process.exit(1);
  }
  const dir = join(cwd, 'src/app/Http/Controllers');
  mkdirSync(dir, { recursive: true });
  const target = join(dir, `${name}.ts`);
  writeFileSync(
    target,
    `import { Application, VeloraRequest } from '../../../framework/index.js';

export class ${name} {
  constructor(private readonly app: Application) {}

  index(_req: VeloraRequest): Record<string, any> {
    return { data: [], app: this.app.cfg.get('app.name') };
  }
}
`
  );
  console.log(`Controller created: ${target}`);
  process.exit(0);
}

const app = createApplication(cwd);
const migrator = new Migrator(app.db, allMigrations);

switch (cmd) {
  case 'migrate': {
    const ran = migrator.run();
    if (ran.length === 0) console.log('Nothing to migrate.');
    else ran.forEach((m) => console.log(`Migrated: ${m}`));
    break;
  }
  case 'migrate:rollback':
    migrator.rollback().forEach((m) => console.log(`Rolled back: ${m}`));
    break;
  case 'migrate:refresh':
    console.log(`Refreshed ${migrator.refresh().length} migration(s).`);
    break;
  case 'db:seed':
    seedDatabase(app);
    console.log('Database seeding completed successfully.');
    break;
  case 'route:list': {
    console.log(`${'METHODS'.padEnd(16)} ${'URI'.padEnd(28)} ${'NAME'.padEnd(24)} MIDDLEWARE`);
    console.log('-'.repeat(88));
    for (const r of app.router.routes()) {
      console.log(
        `${r.methods.join('|').padEnd(16)} ${r.uri.padEnd(28)} ${r.name.padEnd(24)} ${r.middleware.join(', ')}`
      );
    }
    break;
  }
  case 'docs:export': {
    const out = join(cwd, 'storage/openapi.json');
    mkdirSync(join(cwd, 'storage'), { recursive: true });
    writeFileSync(out, JSON.stringify(app.router.toOpenApiSpec(app.cfg.get('app.name', 'VeloraTS')), null, 2));
    console.log(`Exported OpenAPI spec to ${out}`);
    break;
  }
  case 'serve': {
    const portArg = args.find((a) => a.startsWith('--port='));
    const port = portArg ? Number(portArg.split('=')[1]) : 3000;
    app.createHttpServer().listen(port, '127.0.0.1', () => {
      console.log(`Velora TypeScript running at http://127.0.0.1:${port} (Docs: /docs)`);
    });
    break;
  }
  default:
    console.error(`Unknown command: ${cmd}\n`);
    printHelp();
    process.exit(1);
}
