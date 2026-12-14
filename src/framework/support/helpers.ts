import { randomBytes, randomUUID } from 'node:crypto';

/** Laravel-inspired string utilities. */
export const Str = {
  slug(input: string): string {
    return input
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
  },
  random(length = 16): string {
    if (length <= 0) return '';
    return randomBytes(Math.ceil(length / 2)).toString('hex').slice(0, length);
  },
  uuid(): string {
    return randomUUID();
  },
  snake(input: string): string {
    return input
      .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
      .replace(/[-\s]+/g, '_')
      .toLowerCase();
  },
  camel(input: string): string {
    return input
      .toLowerCase()
      .replace(/[-_\s]+(.)?/g, (_, c?: string) => (c ? c.toUpperCase() : ''));
  },
};

/** Fluent typed Collection wrapper. */
export class Collection<T> {
  private readonly items: T[];

  constructor(items: T[] = []) {
    this.items = [...items];
  }

  all(): T[] {
    return [...this.items];
  }

  count(): number {
    return this.items.length;
  }

  first(): T | undefined {
    return this.items[0];
  }

  filter(predicate: (item: T, index: number) => boolean): Collection<T> {
    return new Collection(this.items.filter(predicate));
  }

  map<R>(mapper: (item: T, index: number) => R): Collection<R> {
    return new Collection(this.items.map(mapper));
  }

  pluck<K extends keyof T>(key: K): Collection<T[K]> {
    return new Collection(this.items.map((item) => item[key]));
  }
}

export function collect<T>(items: T[]): Collection<T> {
  return new Collection(items);
}

/** Resolve dot-notation paths from nested plain objects. */
export function dataGet<T = unknown>(obj: Record<string, any> | undefined, path: string, fallback?: T): T {
  if (!obj || !path) return fallback as T;
  let curr: any = obj;
  for (const part of path.split('.')) {
    if (curr == null || typeof curr !== 'object' || !(part in curr)) {
      return fallback as T;
    }
    curr = curr[part];
  }
  return curr as T;
}
