import { PolicyFn, Row } from '../../framework/index.js';
import { PostRow } from '../Models/models.js';

export const PostPolicy: Record<string, PolicyFn<Row, PostRow>> = {
  update(user, post) {
    if (!user || !post) return false;
    return user.role === 'admin' || Number(post.user_id) === Number(user.id);
  },
  delete(user, post) {
    if (!user || !post) return false;
    return user.role === 'admin' || Number(post.user_id) === Number(user.id);
  },
};
