begin;
create table if not exists gms.wa_test_jobs(id uuid primary key, phone text not null, payload jsonb not null, due_at timestamptz not null, state text not null default 'PENDING', created_at timestamptz not null default now(), message_id text, error text);
alter table gms.wa_test_jobs add column if not exists individual_v51 boolean not null default false;
create index if not exists wa_test_due on gms.wa_test_jobs(due_at) where state='PENDING';
alter table gms.wa_test_jobs enable row level security;
revoke all on gms.wa_test_jobs from public, anon, authenticated;
commit;
