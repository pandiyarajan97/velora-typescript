# Velora TypeScript — Complete Developer Guide

## Chapter 1: Getting Started

Velora TypeScript runs on **Node.js 22+ (ESM)** compiled with **TypeScript (`strict: true`)** and zero external runtime dependencies.

```bash
cd velora-typescript
npm run build
npm run craft -- migrate
npm run craft -- db:seed
npm run craft -- route:list
npm test
npm start
```

Once running:
- Welcome Blade view: `http://127.0.0.1:3000/`
- OpenAPI 3.1 UI: `http://127.0.0.1:3000/docs`
- OpenAPI 3.1 JSON: `http://127.0.0.1:3000/openapi.json`

---

## Chapter 2: Typed IoC Container & Service Providers

```ts
app.bind('token.gen', () => Str.random(16));
app.singleton('metrics', () => new MetricsClient());
app.scoped('request.trace', () => ({ traceId: Str.uuid() }));

app.when('ReportController').needs('Disk').give(() => s3Disk);
```

---

## Chapter 3: FastAPI-Inspired Typed Contracts & OpenAPI + Laravel Routing

Use `defineEndpoint<TBody>()` to define **one typed contract** that handles authorization, runtime validation (`422` JSON), TypeScript request typing, and OpenAPI 3.1 schema generation automatically:

```ts
defineEndpoint<StorePostInput>({
  tags: ['Posts'],
  summary: 'Create a new post',
  schema: {
    title: { type: 'string', minLength: 3, maxLength: 150 },
    body: { type: 'string', minLength: 10 },
    published: { type: 'boolean', required: false },
  },
  authorize: (req) => Boolean(req.user()),
  handle: (req) => {
    const data = req.validatedBody!;
    // ...
  },
});
```

---

## Chapter 4: SQLite Migrations & Typed `Model<T>`

```ts
const posts = createPostModel(app.db);
const post = posts.create({
  user_id: 1,
  title: 'Hello TypeScript',
  slug: 'hello-typescript',
  body: 'Strict types with SQLite.',
  published: true,
});

const page1 = posts.query().where('published', true).latest('id').paginate(10, 1);
posts.delete(post.id);   // Soft delete
posts.restore(post.id);  // Restore
```

---

## Chapter 5: Testing with `TestCase`

```ts
const tc = new TestCase(app);
const res = await tc.actingAs(user).postJson('/api/posts', {
  title: 'Tested in TypeScript',
  body: 'In-process full-stack feature test.',
});
res.assertCreated();
```
