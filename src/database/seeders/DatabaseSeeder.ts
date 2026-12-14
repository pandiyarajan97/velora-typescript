import { createPostModel, createUserModel } from '../../app/Models/models.js';
import { Application } from '../../framework/index.js';

export function seedDatabase(app: Application): void {
  const users = createUserModel(app.db);
  if (users.query().count() > 0) return;

  const admin = users.create({
    name: 'Taylor Otwell',
    email: 'taylor@velora.dev',
    password: app.hash.make('secret123'),
    role: 'admin',
  });

  createPostModel(app.db).create({
    user_id: admin.id,
    title: 'Welcome to Velora TypeScript',
    slug: 'welcome-to-velora-ts',
    body: 'Strict TypeScript, FastAPI-style OpenAPI schemas, and Laravel developer happiness on Node.js 22+.',
    published: true,
  });
}
