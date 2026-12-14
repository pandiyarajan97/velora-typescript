import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export type Row = Record<string, any>;

export class RecordNotFoundError extends Error {
  constructor(message = 'Record not found.') {
    super(message);
    this.name = 'RecordNotFoundError';
  }
}

export interface PaginatedResult<T = Row> {
  data: T[];
  total: number;
  per_page: number;
  current_page: number;
  last_page: number;
}

/** Manages SQLite connections and transactions using Node.js 22 native node:sqlite. */
export class DatabaseManager {
  public readonly conn: DatabaseSync;

  constructor(location: string) {
    if (location !== ':memory:') {
      mkdirSync(dirname(location), { recursive: true });
    }
    this.conn = new DatabaseSync(location);
    this.conn.exec('PRAGMA foreign_keys = ON;');
  }

  table<T extends Row = Row>(name: string): QueryBuilder<T> {
    return new QueryBuilder<T>(this, name);
  }

  schema(): SchemaBuilder {
    return new SchemaBuilder(this);
  }

  transaction<R>(fn: () => R): R {
    this.conn.exec('BEGIN');
    try {
      const res = fn();
      this.conn.exec('COMMIT');
      return res;
    } catch (err) {
      this.conn.exec('ROLLBACK');
      throw err;
    }
  }

  close(): void {
    this.conn.close();
  }
}

/** Blueprint DDL column builder for SQLite migrations. */
export class Blueprint {
  public readonly columns: string[] = [];

  id(name = 'id'): void {
    this.columns.push(`"${name}" INTEGER PRIMARY KEY AUTOINCREMENT`);
  }
  string(name: string): ColumnDef {
    return this.addCol(name, 'TEXT NOT NULL');
  }
  text(name: string): ColumnDef {
    return this.addCol(name, 'TEXT NOT NULL');
  }
  integer(name: string): ColumnDef {
    return this.addCol(name, 'INTEGER NOT NULL');
  }
  boolean(name: string): ColumnDef {
    return this.addCol(name, 'INTEGER NOT NULL DEFAULT 0');
  }
  foreignId(name: string): ColumnDef {
    return this.addCol(name, 'INTEGER NOT NULL');
  }
  timestamp(name: string): ColumnDef {
    return this.addCol(name, 'TEXT');
  }
  timestamps(): void {
    this.columns.push('"created_at" TEXT', '"updated_at" TEXT');
  }
  softDeletes(): void {
    this.columns.push('"deleted_at" TEXT');
  }

  private addCol(name: string, typeSql: string): ColumnDef {
    const idx = this.columns.length;
    this.columns.push(`"${name}" ${typeSql}`);
    return new ColumnDef(this.columns, idx, name, typeSql);
  }
}

export class ColumnDef {
  constructor(
    private readonly cols: string[],
    private readonly idx: number,
    private readonly name: string,
    private typeSql: string
  ) {}

  nullable(): this {
    this.typeSql = this.typeSql.replace(' NOT NULL', '');
    this.cols[this.idx] = `"${this.name}" ${this.typeSql}`;
    return this;
  }

  default(val: string | number | boolean): this {
    const literal = typeof val === 'boolean' ? (val ? 1 : 0) : typeof val === 'string' ? `'${val}'` : val;
    this.typeSql += ` DEFAULT ${literal}`;
    this.cols[this.idx] = `"${this.name}" ${this.typeSql}`;
    return this;
  }

  unique(): this {
    this.typeSql += ' UNIQUE';
    this.cols[this.idx] = `"${this.name}" ${this.typeSql}`;
    return this;
  }
}

export class SchemaBuilder {
  constructor(private readonly db: DatabaseManager) {}

  create(table: string, define: (t: Blueprint) => void): void {
    const bp = new Blueprint();
    define(bp);
    this.db.conn.exec(`CREATE TABLE IF NOT EXISTS "${table}" (${bp.columns.join(', ')});`);
  }

  hasTable(table: string): boolean {
    const row = this.db.conn
      .prepare(`SELECT name FROM sqlite_master WHERE type='table' AND name=?`)
      .get(table);
    return Boolean(row);
  }

  dropIfExists(table: string): void {
    this.db.conn.exec(`DROP TABLE IF EXISTS "${table}";`);
  }
}

interface WhereClause {
  sql: string;
  params: any[];
  boolean: 'AND' | 'OR';
}

/** Parameterized fluent SQL QueryBuilder. */
export class QueryBuilder<T extends Row = Row> {
  private wheres: WhereClause[] = [];
  private orders: string[] = [];
  private limitVal?: number;
  private offsetVal?: number;

  constructor(private readonly db: DatabaseManager, private readonly tableName: string) {}

  where(col: string, opOrVal: any, val?: any): this {
    return this.addWhere('AND', col, opOrVal, val);
  }

  orWhere(col: string, opOrVal: any, val?: any): this {
    return this.addWhere('OR', col, opOrVal, val);
  }

  whereNull(col: string): this {
    this.wheres.push({ sql: `"${col}" IS NULL`, params: [], boolean: 'AND' });
    return this;
  }

  whereNotNull(col: string): this {
    this.wheres.push({ sql: `"${col}" IS NOT NULL`, params: [], boolean: 'AND' });
    return this;
  }

  orderBy(col: string, dir: 'asc' | 'desc' = 'asc'): this {
    this.orders.push(`"${col}" ${dir.toUpperCase()}`);
    return this;
  }

  latest(col = 'created_at'): this {
    return this.orderBy(col, 'desc');
  }

  limit(n: number): this {
    this.limitVal = n;
    return this;
  }

  offset(n: number): this {
    this.offsetVal = n;
    return this;
  }

  get(): T[] {
    const { whereSql, params } = this.compileWhere();
    let sql = `SELECT * FROM "${this.tableName}"${whereSql}`;
    if (this.orders.length > 0) sql += ` ORDER BY ${this.orders.join(', ')}`;
    if (this.limitVal !== undefined) sql += ` LIMIT ${this.limitVal}`;
    if (this.offsetVal !== undefined) sql += ` OFFSET ${this.offsetVal}`;
    return this.db.conn.prepare(sql).all(...params) as T[];
  }

  first(): T | undefined {
    return this.limit(1).get()[0];
  }

  firstOrFail(): T {
    const row = this.first();
    if (!row) throw new RecordNotFoundError(`No record found in ${this.tableName}.`);
    return row;
  }

  find(id: number | string): T | undefined {
    return this.where('id', id).first();
  }

  count(): number {
    const { whereSql, params } = this.compileWhere();
    const row = this.db.conn.prepare(`SELECT COUNT(*) AS cnt FROM "${this.tableName}"${whereSql}`).get(...params);
    return Number(row?.cnt ?? 0);
  }

  paginate(perPage = 15, page = 1): PaginatedResult<T> {
    const safePer = Math.max(1, perPage);
    const safePage = Math.max(1, page);
    const total = this.count();
    const lastPage = Math.max(1, Math.ceil(total / safePer));
    const data = this.limit(safePer).offset((safePage - 1) * safePer).get();
    return { data, total, per_page: safePer, current_page: safePage, last_page: lastPage };
  }

  insert(data: Row): T {
    const keys = Object.keys(data);
    const placeholders = keys.map(() => '?').join(', ');
    const cols = keys.map((k) => `"${k}"`).join(', ');
    const values = keys.map((k) => normalizeParam(data[k]));
    const res = this.db.conn
      .prepare(`INSERT INTO "${this.tableName}" (${cols}) VALUES (${placeholders})`)
      .run(...values);
    const id = data.id ?? Number(res.lastInsertRowid);
    return this.db.table<T>(this.tableName).where('id', id).first() as T;
  }

  update(data: Row): number {
    const keys = Object.keys(data);
    if (keys.length === 0) return 0;
    const setSql = keys.map((k) => `"${k}" = ?`).join(', ');
    const setParams = keys.map((k) => normalizeParam(data[k]));
    const { whereSql, params } = this.compileWhere();
    const res = this.db.conn
      .prepare(`UPDATE "${this.tableName}" SET ${setSql}${whereSql}`)
      .run(...setParams, ...params);
    return Number(res.changes);
  }

  delete(): number {
    const { whereSql, params } = this.compileWhere();
    const res = this.db.conn.prepare(`DELETE FROM "${this.tableName}"${whereSql}`).run(...params);
    return Number(res.changes);
  }

  private addWhere(boolean: 'AND' | 'OR', col: string, opOrVal: any, val?: any): this {
    let op = '=';
    let target = opOrVal;
    if (val !== undefined) {
      op = String(opOrVal);
      target = val;
    }
    this.wheres.push({ sql: `"${col}" ${op} ?`, params: [normalizeParam(target)], boolean });
    return this;
  }

  private compileWhere(): { whereSql: string; params: any[] } {
    if (this.wheres.length === 0) return { whereSql: '', params: [] };
    const parts: string[] = [];
    const params: any[] = [];
    this.wheres.forEach((w, idx) => {
      parts.push(idx === 0 ? w.sql : `${w.boolean} ${w.sql}`);
      params.push(...w.params);
    });
    return { whereSql: ` WHERE ${parts.join(' ')}`, params };
  }
}

function normalizeParam(v: any): any {
  if (typeof v === 'boolean') return v ? 1 : 0;
  return v;
}

export interface Migration {
  name: string;
  up(schema: SchemaBuilder): void;
  down(schema: SchemaBuilder): void;
}

/** Tracks and executes versioned SQLite migrations in batches. */
export class Migrator {
  constructor(private readonly db: DatabaseManager, private readonly migrations: Migration[]) {}

  private ensureTable(): void {
    this.db.schema().create('migrations', (t) => {
      t.id();
      t.string('migration');
      t.integer('batch');
      t.timestamp('created_at');
    });
  }

  run(): string[] {
    this.ensureTable();
    const rows = this.db.table('migrations').get();
    const applied = new Set(rows.map((r) => String(r.migration)));
    const maxBatch = rows.reduce((m, r) => Math.max(m, Number(r.batch ?? 0)), 0);
    const nextBatch = maxBatch + 1;
    const ran: string[] = [];

    for (const mig of this.migrations) {
      if (applied.has(mig.name)) continue;
      mig.up(this.db.schema());
      this.db.table('migrations').insert({
        migration: mig.name,
        batch: nextBatch,
        created_at: new Date().toISOString(),
      });
      ran.push(mig.name);
    }
    return ran;
  }

  rollback(): string[] {
    this.ensureTable();
    const rows = this.db.table('migrations').get();
    if (rows.length === 0) return [];
    const maxBatch = rows.reduce((m, r) => Math.max(m, Number(r.batch ?? 0)), 0);
    const byName = new Map(this.migrations.map((m) => [m.name, m]));
    const rolled: string[] = [];

    for (let i = rows.length - 1; i >= 0; i--) {
      const r = rows[i];
      if (Number(r.batch) !== maxBatch) continue;
      const mig = byName.get(String(r.migration));
      mig?.down(this.db.schema());
      this.db.table('migrations').where('migration', r.migration).delete();
      rolled.push(String(r.migration));
    }
    return rolled;
  }

  refresh(): string[] {
    while (this.rollback().length > 0) {
      // keep rolling back batches
    }
    return this.run();
  }
}

export interface ModelObserver<T extends Row = Row> {
  creating?: (data: Partial<T>) => void;
  created?: (row: T) => void;
  updating?: (data: Partial<T>) => void;
  updated?: (row: T) => void;
  deleting?: (row: T) => void;
  deleted?: (row: T) => void;
}

export interface ModelOptions<T extends Row = Row> {
  table: string;
  fillable?: string[];
  hidden?: string[];
  booleans?: string[];
  timestamps?: boolean;
  softDeletes?: boolean;
  observers?: ModelObserver<T>[];
}

/** Eloquent-inspired Active Record repository with typed rows, scopes, casts & SoftDeletes. */
export class Model<T extends Row = Row> {
  constructor(private readonly db: DatabaseManager, public readonly options: ModelOptions<T>) {}

  query(): QueryBuilder<T> {
    const qb = this.db.table<T>(this.options.table);
    if (this.options.softDeletes) {
      qb.whereNull('deleted_at');
    }
    return qb;
  }

  withTrashed(): QueryBuilder<T> {
    return this.db.table<T>(this.options.table);
  }

  create(input: Partial<T>): T {
    const data = this.filterFillable(input);
    const now = new Date().toISOString();
    if (this.options.timestamps) {
      if (!('created_at' in data)) data.created_at = now;
      if (!('updated_at' in data)) data.updated_at = now;
    }
    for (const obs of this.options.observers ?? []) obs.creating?.(data as Partial<T>);
    const row = this.castOut(this.db.table<T>(this.options.table).insert(data));
    for (const obs of this.options.observers ?? []) obs.created?.(row);
    return row;
  }

  find(id: number | string): T | undefined {
    const row = this.query().where('id', id).first();
    return row ? this.castOut(row) : undefined;
  }

  findOrFail(id: number | string): T {
    return this.castOut(this.query().where('id', id).firstOrFail());
  }

  updateById(id: number | string, input: Partial<T>): T {
    const data = this.filterFillable(input);
    if (this.options.timestamps) data.updated_at = new Date().toISOString();
    for (const obs of this.options.observers ?? []) obs.updating?.(data as Partial<T>);
    this.query().where('id', id).update(data);
    const updated = this.findOrFail(id);
    for (const obs of this.options.observers ?? []) obs.updated?.(updated);
    return updated;
  }

  delete(id: number | string): void {
    const existing = this.findOrFail(id);
    for (const obs of this.options.observers ?? []) obs.deleting?.(existing);
    if (this.options.softDeletes) {
      this.db.table(this.options.table).where('id', id).update({ deleted_at: new Date().toISOString() });
    } else {
      this.db.table(this.options.table).where('id', id).delete();
    }
    for (const obs of this.options.observers ?? []) obs.deleted?.(existing);
  }

  restore(id: number | string): void {
    if (!this.options.softDeletes) return;
    this.db.table(this.options.table).where('id', id).update({ deleted_at: null });
  }

  sanitize(row: Row): Row {
    const copy: Row = { ...row };
    for (const h of this.options.hidden ?? []) {
      delete copy[h];
    }
    return copy;
  }

  castOut(row: T): T {
    const copy: Row = { ...row };
    for (const col of this.options.booleans ?? []) {
      if (col in copy && copy[col] !== null) {
        copy[col] = Boolean(copy[col]);
      }
    }
    return copy as T;
  }

  private filterFillable(input: Partial<T>): Row {
    if (!this.options.fillable?.length) return { ...input };
    const allowed = new Set(this.options.fillable);
    const out: Row = {};
    for (const [k, v] of Object.entries(input)) {
      if (allowed.has(k)) out[k] = v;
    }
    return out;
  }
}
