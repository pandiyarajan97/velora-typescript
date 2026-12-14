import { DatabaseManager, Model, Row } from '../../framework/index.js';

export interface UserRow extends Row {
  id: number;
  name: string;
  email: string;
  password: string;
  role: string;
  created_at?: string;
  updated_at?: string;
}

export interface PostRow extends Row {
  id: number;
  user_id: number;
  title: string;
  slug: string;
  body: string;
  published: boolean;
  created_at?: string;
  updated_at?: string;
  deleted_at?: string | null;
}

export function createUserModel(db: DatabaseManager): Model<UserRow> {
  return new Model<UserRow>(db, {
    table: 'users',
    fillable: ['name', 'email', 'password', 'role'],
    hidden: ['password'],
    timestamps: true,
  });
}

export function createPostModel(db: DatabaseManager): Model<PostRow> {
  return new Model<PostRow>(db, {
    table: 'posts',
    fillable: ['user_id', 'title', 'slug', 'body', 'published'],
    booleans: ['published'],
    timestamps: true,
    softDeletes: true,
  });
}
