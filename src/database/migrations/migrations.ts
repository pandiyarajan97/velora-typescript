import { Migration } from '../../framework/index.js';

export const allMigrations: Migration[] = [
  {
    name: '2026_01_01_000001_create_users_table',
    up(schema) {
      schema.create('users', (t) => {
        t.id();
        t.string('name');
        t.string('email').unique();
        t.string('password');
        t.string('role').default('member');
        t.timestamps();
      });
    },
    down(schema) {
      schema.dropIfExists('users');
    },
  },
  {
    name: '2026_01_01_000002_create_posts_table',
    up(schema) {
      schema.create('posts', (t) => {
        t.id();
        t.foreignId('user_id');
        t.string('title');
        t.string('slug');
        t.text('body');
        t.boolean('published').default(true);
        t.timestamps();
        t.softDeletes();
      });
    },
    down(schema) {
      schema.dropIfExists('posts');
    },
  },
  {
    name: '2026_01_01_000003_create_personal_access_tokens_table',
    up(schema) {
      schema.create('personal_access_tokens', (t) => {
        t.id();
        t.foreignId('user_id');
        t.string('name');
        t.string('token').unique();
        t.text('abilities');
        t.timestamp('created_at');
      });
    },
    down(schema) {
      schema.dropIfExists('personal_access_tokens');
    },
  },
];
