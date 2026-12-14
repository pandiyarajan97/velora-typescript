import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import test from 'node:test';
import { createApplication } from '../bootstrap/app.js';
import { allMigrations } from '../database/migrations/migrations.js';
import { seedDatabase } from '../database/seeders/DatabaseSeeder.js';
import { abort, Migrator, TestCase } from '../framework/index.js';

test('Full-stack TypeScript Feature: Blade View, OpenAPI /docs, Auth, Typed CRUD, Policy & Signed URLs', async () => {
  process.env.DB_DATABASE = ':memory:';
  process.env.APP_ENV = 'testing';

  const basePath = resolve(process.cwd());
  const app = createApplication(basePath);
  new Migrator(app.db, allMigrations).run();
  seedDatabase(app);

  const tc = new TestCase(app);

  // 1. Web Blade view & OpenAPI spec
  (await tc.get('/')).assertOk().assertContains('Velora TypeScript Enterprise Framework');
  (await tc.get('/health')).assertOk().assertContains('"ok"');
  const spec = (await tc.get('/openapi.json')).assertOk().json<Record<string, any>>();
  assert.equal(spec.openapi, '3.1.0');
  assert.ok(spec.paths['/api/posts']?.post?.requestBody);
  (await tc.get('/docs')).assertOk().assertContains('OpenAPI 3.1');

  // 2. Register & 422 validation
  (await tc.postJson('/api/auth/register', { name: 'A', email: 'bad', password: '12' }))
    .assertStatus(422)
    .assertContains('errors');

  const reg = (await tc.postJson('/api/auth/register', {
    name: 'Ada Lovelace',
    email: 'ada@velora.dev',
    password: 'secret123',
    password_confirmation: 'secret123',
  }))
    .assertCreated()
    .json<{ token: string }>();

  // 3. Typed OpenAPI endpoint create + Route Model Binding + Policy authorization
  const created = (await tc.withToken(reg.token).postJson('/api/posts', {
    title: 'Typed OpenAPI Post',
    body: 'Validated via defineEndpoint contract.',
  }))
    .assertCreated()
    .json<{ data: { id: number } }>();
  assert.equal(created.data.id, 2);

  (await tc.withoutToken().get('/api/posts')).assertOk().assertContains('Typed OpenAPI Post');
  (await tc.get('/api/posts/99999')).assertStatus(404);
  (await tc.postJson('/api/posts', { title: 'Nope', body: 'Unauthorized check' })).assertStatus(401);

  const bob = (await tc.postJson('/api/auth/register', {
    name: 'Bob',
    email: 'bob@velora.dev',
    password: 'secret123',
    password_confirmation: 'secret123',
  }))
    .assertCreated()
    .json<{ token: string }>();

  (await tc.withToken(bob.token).putJson('/api/posts/2', { title: 'Hijack attempt' })).assertStatus(403);
  (await tc.withToken(reg.token).putJson('/api/posts/2', { title: 'Updated Typed Post' }))
    .assertOk()
    .assertContains('Updated Typed Post');

  (await tc.withToken(reg.token).delete('/api/posts/2')).assertNoContent();
  (await tc.get('/api/posts/2')).assertStatus(404);

  // 4. 405 Method Not Allowed & Signed URL
  (await tc.delete('/health')).assertStatus(405);

  app.router.get('/invites/{id}', (req) => {
    if (!app.url.hasValidSignature(req)) abort(403, 'Invalid signature');
    return { accepted: req.params.id };
  }).setName('invites.accept');

  const signed = app.url.temporarySignedRoute('invites.accept', 60, { id: 42 });
  const parsedPath = signed.replace('http://localhost:3000', '');
  (await tc.withoutToken().get(parsedPath)).assertOk().assertContains('"42"');

  app.db.close();
});
