// Minimal localStorage-backed shim for the slice of Dexie's API the storage
// helpers actually use. Used only when IndexedDB is unavailable (CLAUDE.md §3.7).
//
// Performance is fine for the v1 budget (100 JDs / 1000 skills / 500 credentials)
// because every read/write touches a single JSON blob per table.

const PREFIX = 'job-academy::';

function readTable<T>(name: string): T[] {
  try {
    const raw = localStorage.getItem(PREFIX + name);
    return raw ? (JSON.parse(raw) as T[]) : [];
  } catch {
    return [];
  }
}

function writeTable<T>(name: string, rows: T[]): void {
  localStorage.setItem(PREFIX + name, JSON.stringify(rows));
}

interface Indexable {
  id?: string;
}

class WhereClause<T extends Indexable> {
  private readonly tableName: string;
  private readonly field: keyof T;
  private readonly equalsValue: unknown;
  private readonly extraFilter: ((row: T) => boolean) | null;
  constructor(
    tableName: string,
    field: keyof T,
    equalsValue: unknown,
    extraFilter: ((row: T) => boolean) | null = null,
  ) {
    this.tableName = tableName;
    this.field = field;
    this.equalsValue = equalsValue;
    this.extraFilter = extraFilter;
  }

  and(predicate: (row: T) => boolean): WhereClause<T> {
    return new WhereClause(this.tableName, this.field, this.equalsValue, (row) =>
      (this.extraFilter ? this.extraFilter(row) : true) && predicate(row),
    );
  }

  private rows(): T[] {
    return readTable<T>(this.tableName).filter(
      (r) =>
        r[this.field] === this.equalsValue && (this.extraFilter ? this.extraFilter(r) : true),
    );
  }

  async toArray(): Promise<T[]> {
    return this.rows();
  }

  async first(): Promise<T | undefined> {
    return this.rows()[0];
  }

  async delete(): Promise<number> {
    const all = readTable<T>(this.tableName);
    const matches = new Set(this.rows().map((r) => r.id));
    const remaining = all.filter((r) => !matches.has(r.id));
    writeTable(this.tableName, remaining);
    return all.length - remaining.length;
  }
}

class OrderClause<T extends Indexable> {
  private readonly tableName: string;
  private readonly field: keyof T;
  constructor(tableName: string, field: keyof T) {
    this.tableName = tableName;
    this.field = field;
  }

  async toArray(): Promise<T[]> {
    const rows = readTable<T>(this.tableName);
    return [...rows].sort((a, b) => {
      const av = a[this.field];
      const bv = b[this.field];
      if (av === bv) return 0;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any -- numeric/string compare on unknown index field
      return (av as any) < (bv as any) ? -1 : 1;
    });
  }
}

class FilterClause<T extends Indexable> {
  private readonly tableName: string;
  private readonly predicate: (row: T) => boolean;
  constructor(tableName: string, predicate: (row: T) => boolean) {
    this.tableName = tableName;
    this.predicate = predicate;
  }

  async toArray(): Promise<T[]> {
    return readTable<T>(this.tableName).filter(this.predicate);
  }
}

export class LocalStorageTable<T extends Indexable> {
  private readonly name: string;
  constructor(name: string) {
    this.name = name;
  }

  async add(record: T): Promise<string> {
    const rows = readTable<T>(this.name);
    rows.push(record);
    writeTable(this.name, rows);
    return record.id ?? '';
  }

  async bulkAdd(records: T[]): Promise<void> {
    const rows = readTable<T>(this.name);
    rows.push(...records);
    writeTable(this.name, rows);
  }

  async bulkDelete(ids: string[]): Promise<void> {
    const drop = new Set(ids);
    writeTable(this.name, readTable<T>(this.name).filter((r) => !drop.has(r.id ?? '')));
  }

  async get(id: string): Promise<T | undefined> {
    return readTable<T>(this.name).find((r) => r.id === id);
  }

  async put(record: T): Promise<string> {
    const rows = readTable<T>(this.name);
    const idx = rows.findIndex((r) => r.id === record.id);
    if (idx === -1) rows.push(record);
    else rows[idx] = record;
    writeTable(this.name, rows);
    return record.id ?? '';
  }

  async update(id: string, updates: Partial<T>): Promise<number> {
    const rows = readTable<T>(this.name);
    const idx = rows.findIndex((r) => r.id === id);
    if (idx === -1) return 0;
    rows[idx] = { ...rows[idx], ...updates };
    writeTable(this.name, rows);
    return 1;
  }

  async delete(id: string): Promise<void> {
    writeTable(this.name, readTable<T>(this.name).filter((r) => r.id !== id));
  }

  async clear(): Promise<void> {
    writeTable(this.name, []);
  }

  async toArray(): Promise<T[]> {
    return readTable<T>(this.name);
  }

  where(field: keyof T): { equals: (value: unknown) => WhereClause<T> } {
    return {
      equals: (value: unknown) => new WhereClause<T>(this.name, field, value),
    };
  }

  orderBy(field: keyof T): OrderClause<T> {
    return new OrderClause<T>(this.name, field);
  }

  filter(predicate: (row: T) => boolean): FilterClause<T> {
    return new FilterClause<T>(this.name, predicate);
  }
}

export class LocalStorageDB {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- generic table registry; per-table types are recovered at the helper call sites
  private tables: Record<string, LocalStorageTable<any>> = {};

  jobDescriptions = this.makeTable('jobDescriptions');
  skills = this.makeTable('skills');
  skillMentions = this.makeTable('skillMentions');
  jobTitles = this.makeTable('jobTitles');
  industries = this.makeTable('industries');
  credentials = this.makeTable('credentials');
  reviewQueue = this.makeTable('reviewQueue');
  settings = this.makeTable('settings');

  private makeTable<T extends Indexable>(name: string): LocalStorageTable<T> {
    const t = new LocalStorageTable<T>(name);
    this.tables[name] = t;
    return t;
  }

  table<T extends Indexable>(name: string): LocalStorageTable<T> {
    const existing = this.tables[name];
    if (existing) return existing as LocalStorageTable<T>;
    return this.makeTable<T>(name);
  }

  async transaction(
    _mode: 'rw',
    _tables: unknown[],
    fn: () => Promise<void>,
  ): Promise<void> {
    // No-op transaction: localStorage writes are synchronous and atomic per key.
    await fn();
  }
}
