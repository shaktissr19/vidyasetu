import { query } from '../config/db';

export type AdminListQuery = Record<string, unknown>;

function badRequest(message: string): never {
  throw Object.assign(new Error(message), { statusCode: 400 });
}

export function listText(input: AdminListQuery, key: string, max = 200): string {
  const value = input[key];
  if (value === undefined || value === '') return '';
  if (typeof value !== 'string' || value.length > max) badRequest(`Invalid ${key}`);
  return value.trim();
}

export function listEnum(input: AdminListQuery, key: string, allowed: readonly string[]): string {
  const value = listText(input, key);
  if (value && !allowed.includes(value)) badRequest(`Invalid ${key}`);
  return value;
}

export function listInteger(input: AdminListQuery, key: string, fallback: number, min: number, max: number): number {
  const value = listText(input, key);
  if (!value) return fallback;
  if (!/^\d+$/.test(value) || !Number.isSafeInteger(Number(value)) || Number(value) < min || Number(value) > max) badRequest(`Invalid ${key}`);
  return Number(value);
}

export function listUuid(input: AdminListQuery, key: string): string {
  const value = listText(input, key);
  if (value && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)) badRequest(`Invalid ${key}`);
  return value;
}

export class ListFilters {
  readonly clauses: string[] = [];
  readonly values: unknown[];
  constructor(values: unknown[] = []) { this.values = [...values]; }
  add(value: unknown, clause: (parameter: string) => string) {
    this.values.push(value);
    this.clauses.push(clause(`$${this.values.length}`));
  }
  search(value: string, expression: string) {
    if (value) this.add(value, p => `strpos(lower(${expression}),lower(${p}::text))>0`);
  }
  get where() { return this.clauses.length ? `WHERE ${this.clauses.join(' AND ')}` : ''; }
}

export function hasListPaging(input: AdminListQuery): boolean {
  return input.page !== undefined || input.limit !== undefined;
}

// SQL and sort expressions are internal constants. User values are always bind parameters.
export async function adminListPage(sql: string, orderBy: string, filters: ListFilters, input: AdminListQuery) {
  const page = listInteger(input, 'page', 1, 1, 100000);
  const limit = listInteger(input, 'limit', 25, 1, 100);
  const offset = (page - 1) * limit;
  const from = `FROM (${sql}) records ${filters.where}`;
  const result = await query(`SELECT records.*, count(*) OVER()::int AS _total_count ${from} ORDER BY ${orderBy} LIMIT $${filters.values.length+1} OFFSET $${filters.values.length+2}`, [...filters.values,limit,offset]);
  const total = result.rows.length ? Number(result.rows[0]._total_count) : offset ? Number((await query(`SELECT count(*)::int AS total ${from}`,filters.values)).rows[0]?.total || 0) : 0;
  const data = result.rows.map(({ _total_count, _sort, ...row }) => row);
  const totalPages = Math.ceil(total/limit);
  return { data, meta: { page, limit, total, totalPages, hasNext: page < totalPages, hasPrev: page > 1 } };
}
