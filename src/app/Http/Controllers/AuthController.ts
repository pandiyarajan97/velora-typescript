import { Application, VeloraRequest, VeloraResponse } from '../../../framework/index.js';
import { createUserModel } from '../../Models/models.js';

export class AuthController {
  constructor(private readonly app: Application) {}

  register(req: VeloraRequest): VeloraResponse {
    const data = req.validate<{ name: string; email: string; password: string }>({
      name: 'required|string|min:2|max:100',
      email: 'required|email|unique:users,email',
      password: 'required|string|min:6|confirmed',
    });

    const users = createUserModel(this.app.db);
    const user = users.create({
      name: data.name,
      email: data.email,
      password: this.app.hash.make(data.password),
      role: 'member',
    });
    const token = this.app.auth.issueToken(user, 'api-token');
    return VeloraResponse.json({ user: users.sanitize(user), token }, 201);
  }

  login(req: VeloraRequest): VeloraResponse {
    const data = req.validate<{ email: string; password: string }>({
      email: 'required|email',
      password: 'required|string',
    });

    const user = this.app.auth.attempt(data.email, data.password);
    if (!user) {
      return VeloraResponse.json({ message: 'Invalid credentials.' }, 401);
    }
    const token = this.app.auth.issueToken(user, 'api-token');
    return VeloraResponse.json({ user: createUserModel(this.app.db).sanitize(user), token });
  }

  me(req: VeloraRequest): VeloraResponse {
    const user = req.user();
    return VeloraResponse.json({
      user: user ? createUserModel(this.app.db).sanitize(user) : null,
    });
  }

  logout(req: VeloraRequest): VeloraResponse {
    this.app.auth.revokeToken(req.token());
    return VeloraResponse.json({ message: 'Logged out.' });
  }
}
