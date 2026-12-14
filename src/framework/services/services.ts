import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

/** In-memory TTL Cache & Atomic Locks. */
export class CacheManager {
  private store = new Map<string, { value: any; expiresAt?: number }>();
  private locks = new Map<string, number>();

  put(key: string, value: any, ttlSeconds = 0): void {
    const expiresAt = ttlSeconds > 0 ? Date.now() + ttlSeconds * 1000 : undefined;
    this.store.set(key, { value, expiresAt });
  }

  get<T = any>(key: string, fallback?: T): T | undefined {
    const entry = this.store.get(key);
    if (!entry) return fallback;
    if (entry.expiresAt !== undefined && Date.now() > entry.expiresAt) {
      this.store.delete(key);
      return fallback;
    }
    return entry.value as T;
  }

  remember<T>(key: string, ttlSeconds: number, fn: () => T): T {
    const existing = this.get<T>(key);
    if (existing !== undefined) return existing;
    const val = fn();
    this.put(key, val, ttlSeconds);
    return val;
  }

  forget(key: string): void {
    this.store.delete(key);
  }

  acquireLock(name: string, ttlSeconds = 10): boolean {
    const exp = this.locks.get(name);
    if (exp && Date.now() < exp) return false;
    this.locks.set(name, Date.now() + ttlSeconds * 1000);
    return true;
  }

  releaseLock(name: string): void {
    this.locks.delete(name);
  }
}

export type EventListener = (payload: any, eventName: string) => void | Promise<void>;

/** Wildcard EventDispatcher with test fake support. */
export class EventDispatcher {
  private listeners = new Map<string, EventListener[]>();
  private fakeMode = false;
  public dispatched: string[] = [];

  fake(): void {
    this.fakeMode = true;
    this.dispatched = [];
  }

  listen(pattern: string, fn: EventListener): void {
    const list = this.listeners.get(pattern) ?? [];
    list.push(fn);
    this.listeners.set(pattern, list);
  }

  async dispatch(eventName: string, payload?: any): Promise<void> {
    this.dispatched.push(eventName);
    if (this.fakeMode) return;
    for (const [pattern, fns] of this.listeners.entries()) {
      const matched =
        pattern === eventName ||
        (pattern.endsWith('*') && eventName.startsWith(pattern.slice(0, -1)));
      if (matched) {
        for (const fn of fns) await fn(payload, eventName);
      }
    }
  }
}

export interface QueuedJob {
  name: string;
  maxTries?: number;
  handle: () => void | Promise<void>;
}

/** QueueManager with retries, failed job tracking, and test fake support. */
export class QueueManager {
  private pending: QueuedJob[] = [];
  public failed: QueuedJob[] = [];
  private fakeMode = false;
  public pushed: string[] = [];

  fake(): void {
    this.fakeMode = true;
    this.pushed = [];
  }

  push(job: QueuedJob): void {
    this.pushed.push(job.name);
    if (!this.fakeMode) {
      this.pending.push({ ...job, maxTries: job.maxTries ?? 1 });
    }
  }

  async work(): Promise<{ processed: number; failed: number }> {
    const jobs = this.pending.splice(0, this.pending.length);
    let processed = 0;
    let failed = 0;
    for (const job of jobs) {
      let ok = false;
      const tries = job.maxTries ?? 1;
      for (let i = 0; i < tries; i++) {
        try {
          await job.handle();
          ok = true;
          break;
        } catch {
          // retry
        }
      }
      if (ok) processed++;
      else {
        failed++;
        this.failed.push(job);
      }
    }
    return { processed, failed };
  }
}

export interface MailMessage {
  to: string;
  subject: string;
  body: string;
}

/** Mailer with array/fake test capture. */
export class Mailer {
  public sent: MailMessage[] = [];

  fake(): void {
    this.sent = [];
  }

  send(msg: MailMessage): void {
    this.sent.push(msg);
  }
}

/** FilesystemManager supporting local and memory disks. */
export class FilesystemManager {
  private memory = new Map<string, string>();

  constructor(private readonly root: string) {}

  put(disk: 'local' | 'memory', relPath: string, content: string): void {
    if (disk === 'memory') {
      this.memory.set(relPath, content);
      return;
    }
    const full = join(this.root, relPath);
    mkdirSync(dirname(full), { recursive: true });
    writeFileSync(full, content);
  }

  get(disk: 'local' | 'memory', relPath: string): string | undefined {
    if (disk === 'memory') {
      return this.memory.get(relPath);
    }
    const full = join(this.root, relPath);
    return existsSync(full) ? readFileSync(full, 'utf8') : undefined;
  }
}

/** Structured LogManager. */
export class LogManager {
  public entries: string[] = [];

  info(message: string, context?: Record<string, any>): void {
    const suffix = context ? ` ${JSON.stringify(context)}` : '';
    this.entries.push(`[${new Date().toISOString()}] INFO: ${message}${suffix}`);
  }
}
