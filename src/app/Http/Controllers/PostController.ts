import {
  abort,
  Application,
  defineEndpoint,
  jsonResourceCollection,
  Str,
  VeloraRequest,
  VeloraResponse,
} from '../../../framework/index.js';
import { createPostModel, PostRow } from '../../Models/models.js';
import { postResource } from '../Resources/PostResource.js';

interface StorePostInput {
  title: string;
  body: string;
  published?: boolean;
}

export class PostController {
  constructor(private readonly app: Application) {}

  index(req: VeloraRequest): Record<string, any> {
    const page = req.integer('page', 1);
    const posts = createPostModel(this.app.db);
    const paginated = posts.query().where('published', true).latest('id').paginate(10, page);
    return jsonResourceCollection(paginated, (row) => postResource(posts.castOut(row)));
  }

  storeEndpoint() {
    return defineEndpoint<StorePostInput>({
      tags: ['Posts'],
      summary: 'Create a new post',
      schema: {
        title: { type: 'string', minLength: 3, maxLength: 150, description: 'Post title' },
        body: { type: 'string', minLength: 10, description: 'Post markdown/text content' },
        published: { type: 'boolean', required: false },
      },
      authorize: (req) => Boolean(req.user()),
      handle: (req) => {
        const data = req.validatedBody!;
        const post = createPostModel(this.app.db).create({
          user_id: Number(req.user()!.id),
          title: data.title,
          slug: `${Str.slug(data.title)}-${Str.random(5)}`,
          body: data.body,
          published: data.published ?? true,
        });
        return VeloraResponse.json({ data: postResource(post) }, 201);
      },
    });
  }

  show(req: VeloraRequest): Record<string, any> {
    const post = (req.boundModels['post'] as PostRow | undefined) ??
      createPostModel(this.app.db).findOrFail(req.params['post']);
    return { data: postResource(post) };
  }

  update(req: VeloraRequest): Record<string, any> {
    const posts = createPostModel(this.app.db);
    const post = (req.boundModels['post'] as PostRow | undefined) ?? posts.findOrFail(req.params['post']);
    if (!this.app.gate.allows(req.user(), 'update', 'post', post)) {
      abort(403, 'This action is unauthorized.');
    }
    const data = req.validate<Partial<StorePostInput>>({
      title: 'sometimes|string|min:3|max:150',
      body: 'sometimes|string|min:10',
      published: 'sometimes|boolean',
    });
    const updated = posts.updateById(post.id, data);
    return { data: postResource(updated) };
  }

  destroy(req: VeloraRequest): VeloraResponse {
    const posts = createPostModel(this.app.db);
    const post = (req.boundModels['post'] as PostRow | undefined) ?? posts.findOrFail(req.params['post']);
    if (!this.app.gate.allows(req.user(), 'delete', 'post', post)) {
      abort(403, 'This action is unauthorized.');
    }
    posts.delete(post.id);
    return VeloraResponse.text('', 204);
  }
}
