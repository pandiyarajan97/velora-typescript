import assert from 'node:assert/strict';
import test from 'node:test';
import { createPostModel, createUserModel } from '../app/Models/models.js';
import { allMigrations } from '../database/migrations/migrations.js';
import { DatabaseManager, Migrator, Model } from '../framework/index.js';

test('Database: Migrator, QueryBuilder, Transactions, SoftDeletes, Observers & Pagination', () => {
  const db = new DatabaseManager(':memory:');
  const migrator = new Migrator(db, allMigrations);

  const ran = migrator.run();
  assert.equal(ran.length, 3);
  assert.equal(migrator.rollback().length, 3);
  assert.equal(db.schema().hasTable('posts'), false);
  assert.equal(migrator.refresh().length, 3);

  let createdHooks = 0;
  const posts = new Model(db, {
    ...createPostModel(db).options,
    observers: [{ created: () => { createdHooks++; } }],
  });

  const p1 = posts.create({
    user_id: 1,
    title: 'Hello TS',
    slug: 'hello-ts',
    body: 'Body text here',
    published: true,
  });
  assert.equal(createdHooks, 1);

  posts.delete(p1.id);
  assert.equal(posts.find(p1.id), undefined);
  posts.restore(p1.id);
  assert.ok(posts.find(p1.id));

  const users = createUserModel(db);
  assert.throws(() => {
    db.transaction(() => {
      users.create({ name: 'Tmp', email: 'tmp@velora.dev', password: 'x', role: 'member' });
      throw new Error('rollback');
    });
  });
  assert.equal(users.query().count(), 0);

  for (let i = 0; i < 4; i++) {
    posts.create({ user_id: 1, title: `Post ${i}`, slug: `post-${i}`, body: 'Body text here', published: true });
  }
  const page = posts.query().latest('id').paginate(2, 2);
  assert.equal(page.total, 5);
  assert.equal(page.data.length, 2);
  assert.equal(page.last_page, 3);

  db.close();
});
