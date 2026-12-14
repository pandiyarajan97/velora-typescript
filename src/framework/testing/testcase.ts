import assert from 'node:assert/strict';
import { Row } from '../database/database.js';
import { Application } from '../foundation/application.js';
import { VeloraRequest, VeloraResponse } from '../http/http.js';

export class TestResponse {
  constructor(public readonly raw: VeloraResponse) {}

  assertStatus(expected: number): this {
    assert.equal(
      this.raw.statusCode,
      expected,
      `Expected status ${expected}, got ${this.raw.statusCode}: ${this.raw.body}`
    );
    return this;
  }

  assertOk(): this { return this.assertStatus(200); }
  assertCreated(): this { return this.assertStatus(201); }
  assertNoContent(): this { return this.assertStatus(204); }

  assertContains(sub: string): this {
    assert.ok(this.raw.body.includes(sub), `Expected body to contain "${sub}", got ${this.raw.body}`);
    return this;
  }

  json<T = Record<string, any>>(): T {
    return JSON.parse(this.raw.body) as T;
  }
}

/** In-process HTTP feature test client for Velora TypeScript Applications. */
export class TestCase {
  private token = '';

  constructor(private readonly app: Application) {}

  actingAs(user: Row): this {
    this.token = this.app.auth.issueToken(user, 'test-suite');
    return this;
  }

  withToken(token: string): this {
    this.token = token;
    return this;
  }

  withoutToken(): this {
    this.token = '';
    return this;
  }

  async request(method: string, fullPath: string, body?: Record<string, any>): Promise<TestResponse> {
    const [path, queryStr] = fullPath.split('?', 2);
    const headers: Record<string, string> = { 'content-type': 'application/json' };
    if (this.token) headers['authorization'] = `Bearer ${this.token}`;

    const req = new VeloraRequest(
      method.toUpperCase(),
      path || '/',
      headers,
      body ? JSON.stringify(body) : '',
      this.app.validator,
      '127.0.0.1',
      fullPath
    );
    if (queryStr) {
      for (const pair of queryStr.split('&')) {
        const [k, v = ''] = pair.split('=', 2);
        if (k) req.query[decodeURIComponent(k)] = decodeURIComponent(v);
      }
    }
    const resp = await this.app.handleRequest(req);
    return new TestResponse(resp);
  }

  get(path: string): Promise<TestResponse> { return this.request('GET', path); }
  postJson(path: string, body: Record<string, any>): Promise<TestResponse> { return this.request('POST', path, body); }
  putJson(path: string, body: Record<string, any>): Promise<TestResponse> { return this.request('PUT', path, body); }
  patchJson(path: string, body: Record<string, any>): Promise<TestResponse> { return this.request('PATCH', path, body); }
  delete(path: string): Promise<TestResponse> { return this.request('DELETE', path); }
}
