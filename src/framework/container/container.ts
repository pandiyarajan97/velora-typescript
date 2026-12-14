import { AsyncLocalStorage } from 'node:async_hooks';

export type BindingFactory<T = any> = (c: Container) => T;

interface BindingEntry<T = any> {
  factory: BindingFactory<T>;
  singleton: boolean;
  scoped: boolean;
}

/**
 * Typed IoC Dependency Injection Container supporting transient, singleton,
 * AsyncLocalStorage request-scoped bindings, contextual bindings, tags, and extenders.
 */
export class Container {
  private bindings = new Map<string, BindingEntry>();
  private instances = new Map<string, any>();
  private aliases = new Map<string, string>();
  private tags = new Map<string, string[]>();
  private contextual = new Map<string, Map<string, BindingFactory>>();
  private extenders = new Map<string, Array<(inst: any, c: Container) => any>>();
  private scopeStorage = new AsyncLocalStorage<Map<string, any>>();
  private resolving = new Set<string>();

  bind<T>(abstract: string, factory: BindingFactory<T>): this {
    this.bindings.set(abstract, { factory, singleton: false, scoped: false });
    return this;
  }

  singleton<T>(abstract: string, factory: BindingFactory<T>): this {
    this.bindings.set(abstract, { factory, singleton: true, scoped: false });
    return this;
  }

  scoped<T>(abstract: string, factory: BindingFactory<T>): this {
    this.bindings.set(abstract, { factory, singleton: false, scoped: true });
    return this;
  }

  instance<T>(abstract: string, value: T): this {
    this.instances.set(abstract, value);
    return this;
  }

  alias(abstract: string, aliasName: string): this {
    this.aliases.set(aliasName, abstract);
    return this;
  }

  tag(abstracts: string[], tagName: string): this {
    const existing = this.tags.get(tagName) ?? [];
    this.tags.set(tagName, [...existing, ...abstracts]);
    return this;
  }

  tagged<T = any>(tagName: string): T[] {
    return (this.tags.get(tagName) ?? []).map((name) => this.make<T>(name));
  }

  extend<T>(abstract: string, fn: (instance: T, c: Container) => T): this {
    const list = this.extenders.get(abstract) ?? [];
    list.push(fn);
    this.extenders.set(abstract, list);
    if (this.instances.has(abstract)) {
      this.instances.set(abstract, fn(this.instances.get(abstract), this));
    }
    return this;
  }

  when(consumer: string) {
    return {
      needs: (dependency: string) => ({
        give: <T>(factory: BindingFactory<T>) => {
          if (!this.contextual.has(consumer)) {
            this.contextual.set(consumer, new Map());
          }
          this.contextual.get(consumer)!.set(dependency, factory);
        },
      }),
    };
  }

  makeFor<T = any>(consumer: string, abstract: string): T {
    const factory = this.contextual.get(consumer)?.get(abstract);
    if (factory) return factory(this) as T;
    return this.make<T>(abstract);
  }

  runInScope<R>(fn: () => R): R {
    return this.scopeStorage.run(new Map(), fn);
  }

  make<T = any>(abstract: string): T {
    const canonical = this.aliases.get(abstract) ?? abstract;
    if (this.instances.has(canonical)) {
      return this.instances.get(canonical) as T;
    }

    const entry = this.bindings.get(canonical);
    if (!entry) {
      throw new Error(`Container binding "${canonical}" not found.`);
    }

    if (entry.scoped) {
      const store = this.scopeStorage.getStore();
      if (store?.has(canonical)) {
        return store.get(canonical) as T;
      }
    }

    if (this.resolving.has(canonical)) {
      throw new Error(`Circular dependency detected while resolving "${canonical}".`);
    }

    this.resolving.add(canonical);
    let inst: any;
    try {
      inst = entry.factory(this);
    } finally {
      this.resolving.delete(canonical);
    }

    for (const ext of this.extenders.get(canonical) ?? []) {
      inst = ext(inst, this);
    }

    if (entry.singleton) {
      this.instances.set(canonical, inst);
    } else if (entry.scoped) {
      this.scopeStorage.getStore()?.set(canonical, inst);
    }

    return inst as T;
  }
}
