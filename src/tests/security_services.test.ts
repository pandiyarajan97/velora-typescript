import assert from 'node:assert/strict';
import test from 'node:test';
import { allMigrations } from '../database/migrations/migrations.js';
import {
  AuthManager,
  BladeEngine,
  CacheManager,
  collect,
  DatabaseManager,
  Encrypter,
  EventDispatcher,
  FilesystemManager,
  HashManager,
  Mailer,
  Migrator,
  QueueManager,
  Str,
} from '../framework/index.js';

test('Security & Services: scrypt, AES-256-GCM, JWT, Cache, Events, Queue, Mail, Blade & Helpers', async () => {
  const hash = new HashManager();
  const hashed = hash.make('secret123');
  assert.equal(hash.check('secret123', hashed), true);
  assert.equal(hash.check('wrong', hashed), false);

  const enc = new Encrypter('base64:dmVsb3JhLXR5cGVzY3JpcHQtMzItYnl0ZS1rZXk=');
  const cipher = enc.encrypt('velora-ts-secret');
  assert.equal(enc.decrypt(cipher), 'velora-ts-secret');

  const db = new DatabaseManager(':memory:');
  new Migrator(db, allMigrations).run();
  const auth = new AuthManager(db, 'jwt-secret');
  const jwt = auth.issueJwt({ id: 99 }, 3600);
  const claims = auth.verifyJwt(jwt);
  assert.equal(claims?.sub, 99);
  db.close();

  const cache = new CacheManager();
  assert.equal(cache.remember('k', 60, () => 'cached-val'), 'cached-val');
  assert.equal(cache.acquireLock('bill', 10), true);
  assert.equal(cache.acquireLock('bill', 10), false);
  cache.releaseLock('bill');

  const events = new EventDispatcher();
  let fired = 0;
  events.listen('order.*', () => { fired++; });
  await events.dispatch('order.paid', { id: 1 });
  assert.equal(fired, 1);

  const queue = new QueueManager();
  let tries = 0;
  queue.push({
    name: 'retryable',
    maxTries: 2,
    handle: () => {
      tries++;
      if (tries === 1) throw new Error('transient');
    },
  });
  const stats = await queue.work();
  assert.deepEqual(stats, { processed: 1, failed: 0 });

  const mail = new Mailer();
  mail.fake();
  mail.send({ to: 'ada@velora.dev', subject: 'Hi', body: 'Hello' });
  assert.equal(mail.sent.length, 1);

  const fs = new FilesystemManager('/tmp/velora-ts-test');
  fs.put('memory', 'hello.txt', 'velora');
  assert.equal(fs.get('memory', 'hello.txt'), 'velora');

  const blade = new BladeEngine();
  const html = blade.render('<ul>@foreach(x in items)<li>{{ x }}</li>@endforeach</ul>', {
    items: ['<b>safe</b>', 'ok'],
  });
  assert.ok(html.includes('&lt;b&gt;safe&lt;/b&gt;'));

  assert.equal(Str.slug('Hello Velora TS!'), 'hello-velora-ts');
  assert.equal(collect([1, 2, 3, 4]).filter((n) => n % 2 === 0).count(), 2);
});
