import { adminPool, verifyKeycloakTokenString } from '@/lib/keycloak-pg';

type FilterOp =
  | { type: 'eq' | 'neq' | 'gt' | 'gte' | 'lt' | 'lte' | 'like' | 'ilike'; col: string; val: any }
  | { type: 'is'; col: string; val: any }
  | { type: 'in'; col: string; val: any[] }
  | { type: 'not'; col: string; op: string; val: any }
  | { type: 'or'; expr: string };

function quoteIdent(ident: string): string {
  if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(ident)) {
    throw new Error(`Invalid SQL identifier: ${ident}`);
  }
  return `"${ident}"`;
}

function parseSelectCols(cols: string | undefined): { selectExpr: string; joins: { alias: string; table: string; innerCols: string[] }[] } {
  if (!cols || cols.trim() === '*') return { selectExpr: '*', joins: [] };
  const joins: { alias: string; table: string; innerCols: string[] }[] = [];
  const parts: string[] = [];
  let depth = 0;
  let cur = '';
  for (const ch of cols) {
    if (ch === '(') depth++;
    if (ch === ')') depth--;
    if (ch === ',' && depth === 0) {
      parts.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  if (cur.trim()) parts.push(cur.trim());

  const sqlCols: string[] = [];
  for (const p of parts) {
    const m = p.match(/^([a-zA-Z0-9_]+)(?::([a-zA-Z0-9_]+))?(?:![a-zA-Z0-9_]+)?\(([^)]+)\)$/);
    if (m) {
      const alias = m[1];
      const table = m[2] || m[1];
      const innerCols = m[3].split(',').map((s) => s.trim()).filter(Boolean);
      joins.push({ alias, table, innerCols });
    } else if (p === '*') {
      sqlCols.push('t.*');
    } else {
      const clean = p.split(':')[0].trim();
      if (/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(clean)) {
        sqlCols.push(`t.${quoteIdent(clean)}`);
      }
    }
  }
  return { selectExpr: sqlCols.length ? sqlCols.join(', ') : 't.*', joins };
}

class PgQueryBuilder implements PromiseLike<any> {
  private table: string;
  private mode: 'select' | 'insert' | 'update' | 'upsert' | 'delete' = 'select';
  private selectCols = '*';
  private countMode: string | null = null;
  private headOnly = false;
  private payload: any = null;
  private upsertConflict: string | null = null;
  private filters: FilterOp[] = [];
  private orders: { col: string; asc: boolean }[] = [];
  private limitVal: number | null = null;
  private offsetVal: number | null = null;
  private wantSingle = false;
  private wantMaybeSingle = false;
  private returnAfterWrite = false;
  private pool: any;

  constructor(pool: any, table: string) {
    this.pool = pool;
    this.table = table;
  }

  select(cols = '*', opts?: { count?: 'exact' | 'planned' | 'estimated'; head?: boolean }) {
    if (this.mode === 'insert' || this.mode === 'update' || this.mode === 'upsert' || this.mode === 'delete') {
      this.returnAfterWrite = true;
      this.selectCols = cols;
    } else {
      this.mode = 'select';
      this.selectCols = cols;
      this.countMode = opts?.count || null;
      this.headOnly = Boolean(opts?.head);
    }
    return this;
  }

  insert(values: any) {
    this.mode = 'insert';
    this.payload = values;
    return this;
  }

  update(values: any) {
    this.mode = 'update';
    this.payload = values;
    return this;
  }

  upsert(values: any, opts?: { onConflict?: string }) {
    this.mode = 'upsert';
    this.payload = values;
    this.upsertConflict = opts?.onConflict || null;
    return this;
  }

  delete() {
    this.mode = 'delete';
    return this;
  }

  eq(col: string, val: any) { this.filters.push({ type: 'eq', col, val }); return this; }
  neq(col: string, val: any) { this.filters.push({ type: 'neq', col, val }); return this; }
  gt(col: string, val: any) { this.filters.push({ type: 'gt', col, val }); return this; }
  gte(col: string, val: any) { this.filters.push({ type: 'gte', col, val }); return this; }
  lt(col: string, val: any) { this.filters.push({ type: 'lt', col, val }); return this; }
  lte(col: string, val: any) { this.filters.push({ type: 'lte', col, val }); return this; }
  like(col: string, val: any) { this.filters.push({ type: 'like', col, val }); return this; }
  ilike(col: string, val: any) { this.filters.push({ type: 'ilike', col, val }); return this; }
  is(col: string, val: any) { this.filters.push({ type: 'is', col, val }); return this; }
  in(col: string, val: any[]) { this.filters.push({ type: 'in', col, val }); return this; }
  not(col: string, op: string, val: any) { this.filters.push({ type: 'not', col, op, val }); return this; }
  match(obj: Record<string, any>) { for (const [k, v] of Object.entries(obj || {})) this.eq(k, v); return this; }
  or(expr: string) { this.filters.push({ type: 'or', expr }); return this; }

  order(col: string, opts?: { ascending?: boolean }) {
    this.orders.push({ col, asc: opts?.ascending !== false });
    return this;
  }

  limit(n: number) { this.limitVal = n; return this; }
  range(from: number, to: number) {
    this.offsetVal = from;
    this.limitVal = Math.max(0, to - from + 1);
    return this;
  }
  single() { this.wantSingle = true; return this; }
  maybeSingle() { this.wantMaybeSingle = true; return this; }

  private buildWhere(params: any[], aliasPrefix = ''): string {
    if (!this.filters.length) return '';
    const clauses: string[] = [];
    const pfx = aliasPrefix ? `${aliasPrefix}.` : '';
    for (const f of this.filters) {
      if (f.type === 'is') {
        if (f.val === null) clauses.push(`${pfx}${quoteIdent(f.col)} IS NULL`);
        else clauses.push(`${pfx}${quoteIdent(f.col)} IS ${f.val ? 'TRUE' : 'FALSE'}`);
      } else if (f.type === 'in') {
        if (!Array.isArray(f.val) || f.val.length === 0) {
          clauses.push('FALSE');
        } else {
          params.push(f.val);
          clauses.push(`${pfx}${quoteIdent(f.col)} = ANY($${params.length})`);
        }
      } else if (f.type === 'not') {
        if (f.op === 'is' && f.val === null) clauses.push(`${pfx}${quoteIdent(f.col)} IS NOT NULL`);
        else if (f.op === 'eq') {
          params.push(f.val);
          clauses.push(`${pfx}${quoteIdent(f.col)} <> $${params.length}`);
        } else if (f.op === 'in' && Array.isArray(f.val)) {
          params.push(f.val);
          clauses.push(`NOT (${pfx}${quoteIdent(f.col)} = ANY($${params.length}))`);
        }
      } else if (f.type === 'or') {
        const sub = f.expr.split(',').map((part) => {
          const m = part.trim().match(/^([a-zA-Z0-9_]+)\.(eq|neq|ilike|is)\.(.*)$/);
          if (!m) return 'TRUE';
          const [, c, op, raw] = m;
          if (op === 'is' && raw === 'null') return `${pfx}${quoteIdent(c)} IS NULL`;
          params.push(raw);
          const sqlOp = op === 'eq' ? '=' : op === 'neq' ? '<>' : 'ILIKE';
          return `${pfx}${quoteIdent(c)} ${sqlOp} $${params.length}`;
        });
        clauses.push(`(${sub.join(' OR ')})`);
      } else {
        const opMap: Record<string, string> = { eq: '=', neq: '<>', gt: '>', gte: '>=', lt: '<', lte: '<=', like: 'LIKE', ilike: 'ILIKE' };
        params.push(f.val);
        clauses.push(`${pfx}${quoteIdent(f.col)} ${opMap[f.type]} $${params.length}`);
      }
    }
    return clauses.length ? ` WHERE ${clauses.join(' AND ')}` : '';
  }

  async exec(): Promise<{ data: any[] & Record<string, any>; error: any; count?: number | null }> {
    try {
      const tbl = quoteIdent(this.table);
      const params: any[] = [];

      if (this.mode === 'select') {
        const { selectExpr } = parseSelectCols(this.selectCols);
        const whereSql = this.buildWhere(params, 't');
        let count: number | null = null;
        if (this.countMode) {
          const cr = await this.pool.query(`SELECT COUNT(*)::int AS cnt FROM ${tbl} t${whereSql}`, params);
          count = cr.rows[0]?.cnt ?? 0;
          if (this.headOnly) return { data: null as any, error: null, count };
        }
        let sql = `SELECT ${selectExpr} FROM ${tbl} t${whereSql}`;
        if (this.orders.length) {
          sql += ' ORDER BY ' + this.orders.map((o) => `t.${quoteIdent(o.col)} ${o.asc ? 'ASC' : 'DESC'}`).join(', ');
        }
        if (this.limitVal !== null) {
          params.push(this.limitVal);
          sql += ` LIMIT $${params.length}`;
        }
        if (this.offsetVal !== null) {
          params.push(this.offsetVal);
          sql += ` OFFSET $${params.length}`;
        }
        const r = await this.pool.query(sql, params);
        if (this.wantSingle) {
          if (!r.rows.length) return { data: null as any, error: { message: 'Row not found', code: 'PGRST116' }, count };
          return { data: r.rows[0], error: null, count };
        }
        if (this.wantMaybeSingle) {
          return { data: (r.rows[0] ?? null) as any, error: null, count };
        }
        return { data: r.rows as any, error: null, count };
      }

      if (this.mode === 'insert' || this.mode === 'upsert') {
        const rows = Array.isArray(this.payload) ? this.payload : [this.payload];
        if (!rows.length) return { data: [] as any, error: null as any };
        const keys = Object.keys(rows[0]);
        const colSql = keys.map(quoteIdent).join(', ');
        const valGroups: string[] = [];
        for (const row of rows) {
          const ph: string[] = [];
          for (const k of keys) {
            params.push(row[k] === undefined ? null : row[k]);
            ph.push(`$${params.length}`);
          }
          valGroups.push(`(${ph.join(', ')})`);
        }
        let sql = `INSERT INTO ${tbl} (${colSql}) VALUES ${valGroups.join(', ')}`;
        if (this.mode === 'upsert' && this.upsertConflict) {
          const confCols = this.upsertConflict.split(',').map((s) => quoteIdent(s.trim())).join(', ');
          const updCols = keys.filter((k) => !this.upsertConflict!.split(',').map((s) => s.trim()).includes(k));
          if (updCols.length) {
            sql += ` ON CONFLICT (${confCols}) DO UPDATE SET ` + updCols.map((k) => `${quoteIdent(k)} = EXCLUDED.${quoteIdent(k)}`).join(', ');
          } else {
            sql += ` ON CONFLICT (${confCols}) DO NOTHING`;
          }
        }
        sql += ' RETURNING *';
        const r = await this.pool.query(sql, params);
        const out = this.wantSingle || this.wantMaybeSingle ? (r.rows[0] ?? null) : (Array.isArray(this.payload) ? r.rows : r.rows);
        return { data: out as any, error: null as any };
      }

      if (this.mode === 'update') {
        const keys = Object.keys(this.payload || {});
        if (!keys.length) return { data: null as any, error: null as any };
        const sets = keys.map((k) => {
          params.push(this.payload[k]);
          return `${quoteIdent(k)} = $${params.length}`;
        });
        const whereSql = this.buildWhere(params);
        const sql = `UPDATE ${tbl} SET ${sets.join(', ')}${whereSql} RETURNING *`;
        const r = await this.pool.query(sql, params);
        const out = this.wantSingle || this.wantMaybeSingle ? (r.rows[0] ?? null) : r.rows;
        return { data: out as any, error: null as any };
      }

      if (this.mode === 'delete') {
        const whereSql = this.buildWhere(params);
        const sql = `DELETE FROM ${tbl}${whereSql} RETURNING *`;
        const r = await this.pool.query(sql, params);
        const out = this.wantSingle || this.wantMaybeSingle ? (r.rows[0] ?? null) : r.rows;
        return { data: out as any, error: null as any };
      }

      return { data: null as any, error: null as any };
    } catch (e: any) {
      return { data: null as any, error: { message: e.message, code: e.code || 'PG_ERROR' }, count: null };
    }
  }

  then<TResult1 = any, TResult2 = never>(
    onfulfilled?: ((value: any) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | null
  ): Promise<TResult1 | TResult2> {
    return this.exec().then(onfulfilled, onrejected);
  }
}

export function createPgDb(pool: any = adminPool) {
  return {
    from(table: string) {
      return new PgQueryBuilder(pool, table);
    },
    async rpc(fnName: string, args: Record<string, any> = {}) {
      try {
        if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(fnName)) {
          throw new Error(`Invalid RPC name: ${fnName}`);
        }
        const keys = Object.keys(args);
        const params = keys.map((k) => args[k]);
        const ph = keys.map((k, i) => `${quoteIdent(k)} => $${i + 1}`).join(', ');
        const r = await pool.query(`SELECT * FROM ${quoteIdent(fnName)}(${ph})`, params);
        return { data: r.rows.length === 1 ? r.rows[0] : r.rows, error: null as any };
      } catch (e: any) {
        return { data: null as any, error: { message: e.message } };
      }
    },
    pool,
    auth: {
      getUser: async (token?: string) => {
        if (!token) return { data: { user: null }, error: { message: 'Missing token' } };
        const res = await verifyKeycloakTokenString(token, 'skilllinkr-ams');
        return res.ok ? { data: { user: res.user }, error: null as any } : { data: { user: null }, error: { message: res.error } };
      },
      admin: {
        getUserById: async (id: string) => {
          const r = await pool.query(`SELECT id, email, full_name FROM users WHERE id = $1 LIMIT 1`, [id]);
          return { data: { user: r.rows[0] || null }, error: null as any };
        },
        listUsers: async (_opts?: any) => {
          const r = await pool.query(`SELECT id, email, full_name FROM users LIMIT 1000`);
          return { data: { users: r.rows.map((row: any) => ({ id: row.id, email: row.email, user_metadata: { full_name: row.full_name } })) }, error: null as any };
        },
        createUser: async (attrs: any) => {
          const crypto = await import('crypto');
          const id = crypto.randomUUID();
          const email = (attrs.email || '').toLowerCase().trim();
          await pool.query(
            `INSERT INTO users (id, email, full_name) VALUES ($1, $2, $3) ON CONFLICT (email) DO NOTHING`,
            [id, email, attrs.user_metadata?.full_name || null]
          );
          const r = await pool.query(`SELECT id, email FROM users WHERE lower(email) = $1 LIMIT 1`, [email]);
          return { data: { user: r.rows[0] || { id, email } }, error: null as any };
        },
        deleteUser: async (id: string) => {
          await pool.query(`DELETE FROM users WHERE id = $1`, [id]);
          return { data: {}, error: null as any };
        },
        updateUserById: async (id: string, attrs: any) => {
          if (attrs?.email) {
            await pool.query(`UPDATE users SET email = $1 WHERE id = $2`, [attrs.email.toLowerCase().trim(), id]);
          }
          return { data: { user: { id, ...attrs } }, error: null as any };
        },
        generateLink: async (opts: any) => ({ data: { properties: { action_link: opts?.options?.redirectTo || '/ams/login', email_otp: '' } }, error: null as any }),
      },
    },
  };
}

export const pgDb = createPgDb(adminPool);

export async function getAuthUserByEmail(email: string) {
  const normalized = (email || '').toLowerCase().trim();
  if (!normalized) return null;
  try {
    const r = await adminPool.query('SELECT id, email, full_name FROM users WHERE lower(email) = $1 LIMIT 1', [normalized]);
    if (r.rows[0]) return { id: r.rows[0].id, email: r.rows[0].email, user_metadata: { full_name: r.rows[0].full_name } };
  } catch {}
  return null;
}
