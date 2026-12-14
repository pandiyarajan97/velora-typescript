import { Application, ServiceProvider } from '../../framework/index.js';
import { createPostModel } from '../Models/models.js';
import { PostPolicy } from '../Policies/PostPolicy.js';

export class AppServiceProvider implements ServiceProvider {
  register(_app: Application): void {}

  boot(app: Application): void {
    app.gate.policy('post', PostPolicy);
    app.router.model('post', createPostModel(app.db));
  }
}
