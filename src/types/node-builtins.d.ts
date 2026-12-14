declare module 'node:fs' {
  export function existsSync(path: string): boolean;
  export function readFileSync(path: string, encoding: 'utf8' | 'utf-8'): string;
  export function readFileSync(path: string): Uint8Array;
  export function writeFileSync(path: string, data: string | Uint8Array): void;
  export function mkdirSync(path: string, options?: { recursive?: boolean }): void;
}

declare module 'node:path' {
  export function join(...paths: string[]): string;
  export function resolve(...paths: string[]): string;
  export function dirname(p: string): string;
  export function isAbsolute(p: string): boolean;
}

declare module 'node:crypto' {
  export function randomBytes(size: number): Uint8Array & { toString(enc?: string): string };
  export function randomUUID(): string;
  export function createHash(alg: string): {
    update(data: string | Uint8Array): any;
    digest(enc?: string): any;
  };
  export function createHmac(alg: string, key: string | Uint8Array): {
    update(data: string | Uint8Array): any;
    digest(enc?: string): any;
  };
  export function timingSafeEqual(a: Uint8Array, b: Uint8Array): boolean;
  export function scryptSync(password: string, salt: string, keylen: number): Uint8Array & { toString(enc?: string): string };
  export function createCipheriv(alg: string, key: Uint8Array, iv: Uint8Array): {
    update(data: string | Uint8Array, inEnc?: string): Uint8Array;
    final(): Uint8Array;
    getAuthTag(): Uint8Array;
  };
  export function createDecipheriv(alg: string, key: Uint8Array, iv: Uint8Array): {
    setAuthTag(tag: Uint8Array): void;
    update(data: Uint8Array): Uint8Array;
    final(): Uint8Array;
  };
}

declare module 'node:async_hooks' {
  export class AsyncLocalStorage<T> {
    run<R>(store: T, callback: () => R): R;
    getStore(): T | undefined;
  }
}

declare module 'node:sqlite' {
  export interface StatementSync {
    run(...params: any[]): { changes: number | bigint; lastInsertRowid: number | bigint };
    get(...params: any[]): Record<string, any> | undefined;
    all(...params: any[]): Record<string, any>[];
  }
  export class DatabaseSync {
    constructor(location: string);
    exec(sql: string): void;
    prepare(sql: string): StatementSync;
    close(): void;
  }
}

declare module 'node:http' {
  export interface IncomingMessage {
    method?: string;
    url?: string;
    headers: Record<string, string | string[] | undefined>;
    socket?: { remoteAddress?: string };
    [Symbol.asyncIterator](): AsyncIterableIterator<Uint8Array>;
  }
  export interface ServerResponse {
    statusCode: number;
    setHeader(name: string, value: string): void;
    end(chunk?: string | Uint8Array): void;
  }
  export interface Server {
    listen(port: number, host?: string, cb?: () => void): void;
    close(cb?: () => void): void;
  }
  export function createServer(handler: (req: IncomingMessage, res: ServerResponse) => void): Server;
}

declare module 'node:test' {
  export interface TestContext {
    skip(msg?: string): void;
  }
  export default function test(name: string, fn: (t: TestContext) => void | Promise<void>): void;
  export function describe(name: string, fn: () => void): void;
  export function it(name: string, fn: (t: TestContext) => void | Promise<void>): void;
}

declare module 'node:assert/strict' {
  const assert: {
    ok(value: unknown, message?: string): asserts value;
    equal<T>(actual: unknown, expected: T, message?: string): asserts actual is T;
    notEqual(actual: unknown, expected: unknown, message?: string): void;
    deepEqual(actual: unknown, expected: unknown, message?: string): void;
    match(value: string, regexp: RegExp, message?: string): void;
    rejects(fn: Promise<unknown> | (() => Promise<unknown>), error?: RegExp | Function, message?: string): Promise<void>;
    throws(fn: () => unknown, error?: RegExp | Function, message?: string): void;
  };
  export default assert;
}

declare const process: {
  cwd(): string;
  argv: string[];
  env: Record<string, string | undefined>;
  exit(code?: number): never;
};

declare const Buffer: {
  from(data: string | Uint8Array, enc?: string): Uint8Array & { toString(enc?: string): string };
  concat(list: Uint8Array[]): Uint8Array & { toString(enc?: string): string };
};
