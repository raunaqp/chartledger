import { Pool } from "pg";
import type { PoolClient, QueryResultRow } from "pg";
import { requireDatabaseUrl } from "./env";

/**
 * Postgres access for the chart ledger. One pool per process, cached on
 * globalThis so Next.js dev hot-reloads do not leak connections.
 */
const g = globalThis as unknown as {
  __chartledgerPool?: Pool;
  __chartledgerSchema?: Promise<void>;
};

function needsSsl(url: string): boolean {
  if (/sslmode=disable/.test(url)) return false;
  if (/sslmode=require|sslmode=no-verify/.test(url)) return true;
  return !/@(localhost|127\.0\.0\.1)/.test(url);
}

export function pool(): Pool {
  if (!g.__chartledgerPool) {
    const url = requireDatabaseUrl();
    g.__chartledgerPool = new Pool({
      connectionString: url,
      ssl: needsSsl(url) ? { rejectUnauthorized: false } : undefined,
      max: 5,
      idleTimeoutMillis: 20_000,
      connectionTimeoutMillis: 10_000,
    });
  }
  return g.__chartledgerPool;
}

export async function query<T extends QueryResultRow = QueryResultRow>(
  text: string,
  params: unknown[] = [],
): Promise<T[]> {
  await ensureSchema();
  const res = await pool().query<T>(text, params);
  return res.rows;
}

/** Same as query() but skips the schema guard — used by ensureSchema itself. */
async function raw<T extends QueryResultRow = QueryResultRow>(
  text: string,
  params: unknown[] = [],
): Promise<T[]> {
  const res = await pool().query<T>(text, params);
  return res.rows;
}

export async function one<T extends QueryResultRow = QueryResultRow>(
  text: string,
  params: unknown[] = [],
): Promise<T | null> {
  const rows = await query<T>(text, params);
  return rows[0] ?? null;
}

export async function transaction<T>(
  fn: (client: PoolClient) => Promise<T>,
): Promise<T> {
  await ensureSchema();
  const client = await pool().connect();
  try {
    await client.query("begin");
    const out = await fn(client);
    await client.query("commit");
    return out;
  } catch (err) {
    await client.query("rollback").catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

const SCHEMA = `
create table if not exists config (
  key        text primary key,
  value      text not null,
  updated_at timestamptz not null default now()
);

create sequence if not exists chart_seq;

create table if not exists vendors (
  id     text primary key,
  name   text not null,
  city   text not null,
  coders integer not null default 0
);

create table if not exists charts (
  id                     text primary key,
  stripe_customer_id     text not null,
  outcome                text not null,
  billable_cents         integer not null,
  specialty              text not null,
  payer                  text not null,
  cpt_count              integer not null,
  icd_count              integer not null,
  vendor_id              text not null,
  coder_ref              text not null,
  processed_at           timestamptz not null,
  period                 text not null,
  billing_status         text not null default 'pending',
  audit_status           text not null default 'not_audited',
  meter_event_name       text,
  meter_event_identifier text,
  meter_event_status     text not null default 'not_sent',
  meter_event_error      text,
  stripe_invoice_id      text,
  credit_note_id         text,
  credit_cents           integer,
  created_at             timestamptz not null default now()
);

create index if not exists charts_period_idx on charts (period);
create index if not exists charts_outcome_idx on charts (outcome);
create index if not exists charts_audit_idx on charts (audit_status);
create index if not exists charts_billing_idx on charts (billing_status);
create index if not exists charts_processed_idx on charts (processed_at desc);

create table if not exists audits (
  id                      bigserial primary key,
  chart_id                text not null,
  credit_key              text not null unique,
  result                  text not null,
  reason                  text,
  original_cents          integer not null,
  credit_cents            integer not null,
  correction_status       text not null,
  stripe_credit_note_id   text,
  stripe_balance_txn_id   text,
  error                   text,
  created_at              timestamptz not null default now()
);

create index if not exists audits_chart_idx on audits (chart_id);

create table if not exists invoices (
  id                 text primary key,
  status             text not null,
  total_cents        integer,
  amount_due_cents   integer,
  currency           text,
  period_label       text,
  hosted_invoice_url text,
  pdf_url            text,
  chart_count        integer not null default 0,
  created_at         timestamptz not null default now(),
  finalized_at       timestamptz,
  paid_at            timestamptz
);

create table if not exists prepaid_credits (
  session_id      text primary key,
  amount_cents    integer not null,
  currency        text not null default 'usd',
  customer_id     text,
  event_id        text,
  balance_txn_id  text,
  grant_error     text,
  created_at      timestamptz not null default now()
);

alter table prepaid_credits add column if not exists balance_txn_id text;
alter table prepaid_credits add column if not exists grant_error text;

create table if not exists stripe_events (
  id          text primary key,
  type        text not null,
  received_at timestamptz not null default now(),
  handled     boolean not null default false,
  note        text
);

create table if not exists activity (
  id         bigserial primary key,
  kind       text not null,
  message    text not null,
  ref        text,
  created_at timestamptz not null default now()
);

create index if not exists activity_created_idx on activity (created_at desc);
`;

export function ensureSchema(): Promise<void> {
  if (!g.__chartledgerSchema) {
    g.__chartledgerSchema = raw(SCHEMA)
      .then(() => undefined)
      .catch((err) => {
        g.__chartledgerSchema = undefined;
        throw err;
      });
  }
  return g.__chartledgerSchema;
}

/* ---------------------------------------------------------------- config */

export async function getConfig(key: string): Promise<string | null> {
  const row = await one<{ value: string }>(
    "select value from config where key = $1",
    [key],
  );
  return row?.value ?? null;
}

export async function getConfigMap(): Promise<Record<string, string>> {
  const rows = await query<{ key: string; value: string }>(
    "select key, value from config",
  );
  return Object.fromEntries(rows.map((r) => [r.key, r.value]));
}

export async function setConfig(key: string, value: string): Promise<void> {
  await query(
    `insert into config (key, value) values ($1, $2)
     on conflict (key) do update set value = excluded.value, updated_at = now()`,
    [key, value],
  );
}

export async function logActivity(
  kind: string,
  message: string,
  ref?: string | null,
): Promise<void> {
  await query("insert into activity (kind, message, ref) values ($1, $2, $3)", [
    kind,
    message,
    ref ?? null,
  ]);
}
