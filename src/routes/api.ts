import { AuthController } from '../app/Http/Controllers/AuthController.js';
import { PostController } from '../app/Http/Controllers/PostController.js';
import { Application } from '../framework/index.js';

export function registerApiRoutes(app: Application): void {
  const authCtrl = new AuthController(app);
  const postCtrl = new PostController(app);

  app.router.group({ prefix: 'api', middleware: ['api'] }, (r) => {
    r.group({ tags: ['Auth'] }, (authGroup) => {
      authGroup.post('/auth/register', (req) => authCtrl.register(req))
        .setName('api.auth.register')
        .summary('Register a new user')
        .schema({
          name: { type: 'string', minLength: 2, maxLength: 100 },
          email: { type: 'string', format: 'email' },
          password: { type: 'string', minLength: 6 },
        });

      authGroup.post('/auth/login', (req) => authCtrl.login(req))
        .setName('api.auth.login')
        .summary('Login and issue Sanctum token')
        .schema({
          email: { type: 'string', format: 'email' },
          password: { type: 'string' },
        });
    });

    r.group({ tags: ['Posts'] }, (pubPosts) => {
      pubPosts.get('/posts', (req) => postCtrl.index(req)).setName('posts.index').summary('List published posts');
      pubPosts.get('/posts/{post}', (req) => postCtrl.show(req)).setName('posts.show').summary('Get a post by ID');
    });

    r.group({ middleware: ['auth:api'] }, (authed) => {
      authed.get('/auth/me', (req) => authCtrl.me(req)).setName('api.auth.me').summary('Current authenticated user');
      authed.post('/auth/logout', (req) => authCtrl.logout(req)).setName('api.auth.logout').summary('Revoke current token');

      authed.post('/posts', postCtrl.storeEndpoint()).setName('posts.store');
      authed.match(['PUT', 'PATCH'], '/posts/{post}', (req) => postCtrl.update(req)).setName('posts.update').summary('Update a post');
      authed.delete('/posts/{post}', (req) => postCtrl.destroy(req)).setName('posts.destroy').summary('Soft-delete a post');
    });
  });
}
