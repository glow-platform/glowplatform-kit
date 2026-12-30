import { applyKitSchema } from "../db/kit-schema.js";
export const FILE_STATUSES = ["pending", "done", "crc_mismatch", "conflict", "failed", "redacted", "row_gone", "unscoped"];
export const FILE_FINAL = ["done", "redacted", "row_gone", "unscoped"];
export const CONFLICT_REASONS = ["kit_changed", "kit_deleted", "id_collision", "other_shop"];
export const EXPORT_SCHEMA_SQL = `
create schema if not exists kit;
create table if not exists kit.export_progress (
  app text not null,
  model text not null,
  pass integer not null default 1,
  cursor text,
  done boolean not null default false,
  pages integer not null default 0,
  rows_seen bigint not null default 0,
  inserted bigint not null default 0,
  updated bigint not null default 0,
  orphans bigint not null default 0,
  requests integer not null default 0,
  started_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  finished_at timestamptz,
  primary key (app, model)
);
comment on table kit.export_progress is 'glow-kit export: per-model progress of the current pass; cursor is the source cursor after the last committed page.';
create table if not exists kit.file_migration (
  app text not null,
  model text not null,
  record_id text not null,
  field text not null,
  shop_id text,
  source text not null,
  dest_key text,
  file_name text,
  mime_type text,
  expected_size bigint,
  size bigint,
  crc32c text,
  status text not null default 'pending' check (status in (${FILE_STATUSES.map((s) => `'${s}'`).join(", ")})),
  attempts integer not null default 0,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  copied_at timestamptz,
  primary key (app, model, record_id, field)
);
create index if not exists file_migration_open on kit.file_migration (app, model) where status <> 'done';
do $$ begin
  -- A table made by an earlier version of this PR: shop_id and dest_key were NOT NULL, and the
  -- status check lacked redacted, row_gone and unscoped.
  if exists (select 1 from pg_attribute where attrelid = 'kit.file_migration'::regclass and attname = 'dest_key' and attnotnull) then
    alter table kit.file_migration alter column shop_id drop not null, alter column dest_key drop not null;
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'kit.file_migration'::regclass and contype = 'c' and pg_get_constraintdef(oid) like '%unscoped%') then
    alter table kit.file_migration drop constraint if exists file_migration_status_check;
    alter table kit.file_migration add constraint file_migration_status_check check (status in (${FILE_STATUSES.map((s) => `'${s}'`).join(", ")}));
  end if;
end $$;
comment on table kit.file_migration is 'glow-kit export: one row per exported file. source is the URL without its query string (no credential). done = copied with ifGenerationMatch=0 and CRC32C verified.';
create table if not exists kit.export_orphan (
  app text not null,
  model text not null,
  record_id text not null,
  field text not null,
  parent_model text not null,
  parent_id text not null,
  seen_at timestamptz not null default now(),
  primary key (app, model, record_id, field)
);
create table if not exists kit.export_row (
  app text not null,
  model text not null,
  record_id text not null,
  pass integer not null,
  digest text,
  files text,
  redacted boolean not null default false,
  primary key (app, model, record_id)
);
do $$ begin
  if not exists (select 1 from pg_attribute where attrelid = 'kit.export_row'::regclass and attname = 'redacted' and not attisdropped) then
    alter table kit.export_row add column redacted boolean not null default false;
  end if;
  if not exists (select 1 from pg_attribute where attrelid = 'kit.export_row'::regclass and attname = 'digest_columns' and not attisdropped) then
    alter table kit.export_row add column digest_columns text[];
  end if;
end $$;
-- When the App's first pass began: started_at is reset by each pass. Known for a model still on pass 1; one already on a
-- later pass keeps null, which reads as unknown.
do $$ begin
  if not exists (select 1 from pg_attribute where attrelid = 'kit.export_progress'::regclass and attname = 'first_started_at' and not attisdropped) then
    alter table kit.export_progress add column first_started_at timestamptz;
    update kit.export_progress set first_started_at = started_at where pass = 1;
    alter table kit.export_progress alter column first_started_at set default now();
  end if;
end $$;
comment on table kit.export_row is 'glow-kit export: the pass that last saw each record in Gadget; digest, the md5 of the imported columns as the export last wrote or adopted them (null: never written); digest_columns, the columns that digest was taken over, in order (null: written before the Kit recorded them, read as the columns the model imports now); files, the md5 of the file pointer columns as the export last left them; redacted, the row matched a customers/redact request when last seen.';
create table if not exists kit.export_conflict (
  app text not null,
  model text not null,
  record_id text not null,
  reason text not null check (reason in (${CONFLICT_REASONS.map((r) => `'${r}'`).join(", ")})),
  pass integer not null,
  seen_at timestamptz not null default now(),
  primary key (app, model, record_id)
);
comment on table kit.export_conflict is 'glow-kit export: rows the export refused to write: the Kit changed (kit_changed) or deleted (kit_deleted) them since the export last wrote them, holds another record under the same id (id_collision), or they belong to another Shop (other_shop).';
comment on table kit.export_orphan is 'glow-kit export: rows not imported because their belongsTo parent does not exist.';
`;
export async function ensureExportSchema(db) {
    await applyKitSchema(db, EXPORT_SCHEMA_SQL);
}
