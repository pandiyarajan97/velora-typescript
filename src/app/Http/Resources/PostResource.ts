import { PostRow } from '../../Models/models.js';

export function postResource(post: PostRow): Record<string, any> {
  return {
    id: post.id,
    user_id: post.user_id,
    title: post.title,
    slug: post.slug,
    body: post.body,
    published: Boolean(post.published),
    created_at: post.created_at,
    updated_at: post.updated_at,
  };
}
