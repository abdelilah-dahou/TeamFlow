import { Prisma } from '../src/generated/prisma/client.js';

type Row = Record<string, any>;

/** The process stopped. Nothing works any more until the next start, also not the code that reports errors. */
export class Crash extends Error {}

const RELATIONS: Record<string, Record<string, [table: string, key: string]>> = {
  agentExecutionTrace: { task: ['task', 'taskId'] },
  approvalRequest: { task: ['task', 'taskId'], decidedBy: ['user', 'decidedById'], trace: ['agentExecutionTrace', 'traceId'] },
  membership: { user: ['user', 'userId'], organization: ['organization', 'organizationId'] },
  task: { project: ['project', 'projectId'], assignee: ['user', 'assigneeId'] },
};
const DEFAULTS: Record<string, () => Row> = {
  agentExecutionTrace: () => ({ status: 'running', steps: [], tokensUsed: 0, costUsd: 0, durationSeconds: 0, workflowRunId: null, finishedAt: null }),
  approvalRequest: () => ({ status: 'pending', kind: 'release', result: null, workflowRunId: null, decidedAt: null, decidedById: null, decisionReason: '' }),
  organization: () => ({ subscriptionTier: 'free', subscriptionStatus: 'active' }),
  user: () => ({ isActive: true, agentKey: '', isStaff: false, userStatus: 'active', dateJoined: new Date() }),
};
const UNIQUE = ['id', 'stepKey', 'workflowRunId', 'sourceKey'];

const isNull = (value: unknown) => value === Prisma.DbNull || value === Prisma.AnyNull || value === null;
const plain = (value: unknown): any => (isNull(value) ? null : structuredClone(value));

/**
 * The few things of a database that agent runs rely on, in memory: conditions in updates, unique
 * keys, and transactions that happen one after another, completely or not at all. With `crashAt`
 * the process stops at that contact with the outside, before or after it took effect.
 */
export class FakeDatabase {
  tables: Record<string, Row[]> = {};
  contacts = 0;
  crashAt = 0;
  crash: 'before' | 'after' = 'before';
  private isDown = false;
  private queue: Promise<unknown> = Promise.resolve();
  readonly client: any;

  constructor(
    rows: Record<string, Row[]>,
    readonly now: () => Date,
  ) {
    this.tables = structuredClone(rows);
    this.client = this.open((work) => this.contact(work));
  }

  /** Starts the process again after a crash. */
  restart() {
    this.isDown = false;
    this.crashAt = 0;
  }

  rows = (table: string) => (this.tables[table] ??= []);

  /** One contact with the outside: a statement, a whole transaction, or a call of another service. */
  async contact<T>(work: () => T | Promise<T>): Promise<T> {
    if (this.isDown) throw new Crash('down');
    this.contacts += 1;
    const stops = this.contacts === this.crashAt;
    if (stops && this.crash === 'before') this.stop();
    const result = await work();
    if (stops) this.stop();
    return result;
  }

  private stop(): never {
    this.isDown = true;
    throw new Crash('stopped');
  }

  private open(run: (work: () => any) => Promise<any>) {
    const special: Row = {
      $transaction: (work: any) => run(() => this.alone(work)),
      $queryRaw: () => run(() => []),
      $executeRaw: () => run(() => 1),
    };
    return new Proxy(special, {
      get: (_target, name: string) => {
        if (name in special) return special[name];
        if (name === 'then') return undefined;
        return new Proxy({}, { get: (_model, method: string) => (args: any = {}) => run(() => this.call(name, method, args)) });
      },
    });
  }

  private alone(work: (tx: any) => Promise<any>) {
    const mine = this.queue.then(async () => {
      const before = structuredClone(this.tables);
      try {
        return await work(this.open(async (inner) => inner()));
      } catch (error) {
        this.tables = before;
        throw error;
      }
    });
    this.queue = mine.catch(() => {});
    return mine;
  }

  private related(table: string, row: Row, name: string): Row | null {
    const [other, key] = RELATIONS[table][name];
    return this.rows(other).find(({ id }) => id === row[key]) ?? null;
  }

  private show(table: string, row: Row | undefined): Row | null {
    if (!row) return null;
    const shown = structuredClone(row);
    for (const name of Object.keys(RELATIONS[table] ?? {})) shown[name] = this.show(RELATIONS[table][name][0], this.related(table, row, name) ?? undefined);
    return shown;
  }

  private matches(table: string, row: Row | null, where: Row = {}): boolean {
    if (!row) return false;
    return Object.entries(where).every(([key, wanted]) => {
      if (wanted === undefined) return true;
      if (key === 'OR') return wanted.some((one: Row) => this.matches(table, row, one));
      if (key === 'userId_organizationId') return this.matches(table, row, wanted);
      if (RELATIONS[table]?.[key]) return this.matches(RELATIONS[table][key][0], this.related(table, row, key), wanted);
      const value = row[key] ?? null;
      if (isNull(wanted)) return value === null;
      if (typeof wanted !== 'object' || wanted instanceof Date) return value === wanted;
      if ('path' in wanted) return wanted.path.reduce((part: any, step: string) => part?.[step], value) === wanted.equals;
      if ('equals' in wanted) return isNull(wanted.equals) ? value === null : value === wanted.equals;
      if ('in' in wanted) return wanted.in.includes(value);
      if ('lt' in wanted) return value !== null && value < wanted.lt;
      if ('gt' in wanted) return value !== null && value > wanted.gt;
      if ('not' in wanted) return isNull(wanted.not) ? value !== null : value !== wanted.not;
      throw new Error(`This fake database does not know ${key}: ${JSON.stringify(wanted)}`);
    });
  }

  private write(table: string, row: Row, data: Row) {
    for (const [key, value] of Object.entries(data)) {
      if (value === undefined) continue;
      row[key] = value?.increment === undefined ? plain(value) : row[key] + value.increment;
    }
    const same = this.rows(table).filter((other) => other !== row && UNIQUE.some((key) => row[key] != null && other[key] === row[key]));
    const isSecondPending = table === 'approvalRequest' && row.status === 'pending'
      && this.rows(table).some((other) => other !== row && other.taskId === row.taskId && other.status === 'pending');
    if (same.length || isSecondPending) throw Object.assign(new Error('unique'), { code: 'P2002' });
  }

  private create(table: string, data: Row): Row {
    const rows = this.rows(table);
    const row = { id: rows.length + 1, createdAt: this.now(), requestedAt: this.now(), startedAt: this.now(), ...DEFAULTS[table]?.() };
    this.write(table, row, data);
    rows.push(row);
    return row;
  }

  private call(table: string, method: string, { where, data, skipDuplicates }: Row): any {
    const found = () => this.rows(table).filter((row) => this.matches(table, row, where));
    const first = () => found()[0];
    const existing = () => first() ?? Object.assign(this.none(table), {});
    switch (method) {
      case 'findUnique':
      case 'findFirst':
        return this.show(table, first());
      case 'findUniqueOrThrow':
        return this.show(table, existing());
      case 'findMany':
        return found().map((row) => this.show(table, row));
      case 'count':
        return found().length;
      case 'create': {
        const { memberships, ...own } = data;
        const row = this.create(table, own);
        if (memberships) this.create('membership', { status: 'active', organizationId: row.id, ...memberships.create });
        return this.show(table, row);
      }
      case 'createMany':
        for (const row of [data].flat()) {
          const isThere = this.rows(table).some((other) => ['stepKey', 'sourceKey'].some((key) => row[key] != null && other[key] === row[key]));
          if (!(skipDuplicates && isThere)) this.create(table, row);
        }
        return { count: 1 };
      case 'update': {
        const row = existing();
        this.change(table, row, data);
        return this.show(table, row);
      }
      case 'updateMany': {
        const rows = found();
        for (const row of rows) this.change(table, row, data);
        return { count: rows.length };
      }
      case 'deleteMany': {
        const rows = found();
        this.tables[table] = this.rows(table).filter((row) => !rows.includes(row));
        return { count: rows.length };
      }
      default:
        throw new Error(`This fake database does not know ${table}.${method}`);
    }
  }

  private change(table: string, row: Row, data: Row) {
    const before = structuredClone(row);
    try {
      this.write(table, row, data);
    } catch (error) {
      Object.assign(row, before);
      throw error;
    }
  }

  private none(table: string): never {
    throw new Error(`No ${table} found.`);
  }
}
