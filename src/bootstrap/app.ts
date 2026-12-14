import { AppServiceProvider } from '../app/Providers/AppServiceProvider.js';
import { Application } from '../framework/index.js';
import { registerApiRoutes } from '../routes/api.js';
import { registerWebRoutes } from '../routes/web.js';

export function createApplication(basePath: string, envFile?: string): Application {
  const app = new Application(basePath, envFile);
  app.registerProvider(new AppServiceProvider());
  registerWebRoutes(app);
  registerApiRoutes(app);
  app.boot();
  return app;
}
