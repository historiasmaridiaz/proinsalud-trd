-- Migración aditiva, ejecutar una vez en la base de pruebas existente. No elimina ni importa datos.
begin;
create table if not exists gms.table_versions(table_name text primary key, version bigint not null default 1);
insert into gms.table_versions(table_name) select distinct table_name from gms.records on conflict do nothing;
create or replace function gms.bump_record_version() returns trigger language plpgsql set search_path=pg_catalog,gms as $$
begin
 if TG_OP='DELETE' or TG_OP='UPDATE' then
   insert into gms.table_versions(table_name,version) values(old.table_name,1) on conflict(table_name) do update set version=gms.table_versions.version+1;
 end if;
 if TG_OP='INSERT' or (TG_OP='UPDATE' and new.table_name is distinct from old.table_name) then
   insert into gms.table_versions(table_name,version) values(new.table_name,1) on conflict(table_name) do update set version=gms.table_versions.version+1;
 end if;
 return null;
end $$;
drop trigger if exists gms_record_version on gms.records;
create trigger gms_record_version after insert or update or delete on gms.records for each row execute function gms.bump_record_version();
-- TRUNCATE no dispara triggers por fila: invalidar todas las versiones.
create or replace function gms.bump_truncate_version() returns trigger language plpgsql set search_path=pg_catalog,gms as $$ begin update gms.table_versions set version=version+1; return null; end $$;
drop trigger if exists gms_record_truncate on gms.records;
create trigger gms_record_truncate after truncate on gms.records for each statement execute function gms.bump_truncate_version();
do $$ declare p record; begin for p in select inhrelid::regclass as tab from pg_inherits where inhparent='gms.records'::regclass loop execute format('drop trigger if exists gms_record_truncate on %s',p.tab); execute format('create trigger gms_record_truncate after truncate on %s for each statement execute function gms.bump_truncate_version()',p.tab); end loop; end $$;
create table if not exists gms.wa_inbox(id text primary key, phone text not null, body text not null default '', kind text not null, received_at timestamptz not null, created_at timestamptz not null default now());
create index if not exists wa_inbox_received_idx on gms.wa_inbox(received_at desc);
create index if not exists wa_inbox_phone_idx on gms.wa_inbox(phone,received_at desc);
create table if not exists gms.wa_status(message_id text primary key, status text not null, event_at timestamptz not null);
create table if not exists gms.wa_reply(inbound_id text primary key references gms.wa_inbox(id), phone text not null, body text not null, state text not null default 'PENDING', created_at timestamptz not null default now(), attempted_at timestamptz, message_id text, error text);
create index if not exists wa_reply_queue_idx on gms.wa_reply(state,created_at);
create index if not exists wa_reply_phone_idx on gms.wa_reply(phone,attempted_at desc);
alter table gms.table_versions enable row level security;
alter table gms.wa_inbox enable row level security;
alter table gms.wa_status enable row level security;
alter table gms.wa_reply enable row level security;
revoke all on gms.table_versions,gms.wa_inbox,gms.wa_status,gms.wa_reply from public,anon,authenticated;
commit;
