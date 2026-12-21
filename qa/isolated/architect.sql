-- Staging only, no production attestations or authorization grants.
create table public.mc_audit_log (
 id bigint generated always as identity primary key, architect text not null,
 ts text not null, ord integer not null default 0, entry jsonb not null,
 created_at timestamptz not null default now(), entry_id text
);
create index mc_audit_log_arch_idx on public.mc_audit_log(architect);
create unique index mc_audit_log_arch_entry_uidx on public.mc_audit_log(architect,entry_id);
create table public.mc_meta (
 architect text primary key, added_keys jsonb not null default '{}',
 decided jsonb not null default '{}', updated_at timestamptz not null default now()
);
create table public.mc_recent_items (
 architect text not null, key text not null, ord integer not null default 0,
 item jsonb not null, updated_at timestamptz not null default now(), primary key(architect,key)
);
create table public.mc_work_queue (
 architect text not null, key text not null, tab text not null check(tab in ('critical','needs','approval','codex')),
 ord integer not null default 0, item jsonb not null, updated_at timestamptz not null default now(),
 primary key(architect,key)
);
create table public.v1_architect_certification_records (
 id uuid primary key default gen_random_uuid(), commit_sha text not null, deployment_id text not null,
 environment text not null default 'staging' check(environment='staging'),
 status text not null check(status in ('pass','failed')),
 readiness_percent integer not null check(readiness_percent between 0 and 100),
 gate_counts jsonb not null default '{}', evidence jsonb not null default '{}',
 integrity_algorithm text not null default 'sha256', integrity_signature text not null,
 signed_by_profile_id uuid references public.profiles(id) on delete set null,
 signed_at timestamptz not null default now(), created_at timestamptz not null default now(),
 constraint v1_architect_certification_commit_unique unique(commit_sha,environment)
);
create table public.v1_certification_records (
 id uuid primary key default gen_random_uuid(), release_version text not null,
 commit_sha text not null constraint v1_certification_records_commit_unique unique,
 deployment_id text, deployment_url text, status text not null check(status in ('pass','failed')),
 v1_ready_percent integer not null check(v1_ready_percent between 0 and 100),
 certificate_hash text not null, signed_by_profile_id uuid references public.profiles(id) on delete restrict,
 signed_by_authority text not null default 'architect', signed_at timestamptz not null default now(),
 evidence jsonb not null default '{}', created_at timestamptz not null default now(),
 check((status='pass' and v1_ready_percent=100) or (status='failed' and v1_ready_percent<100))
);
create index v1_certification_records_signed_at_idx on public.v1_certification_records(signed_at desc);
create function public.prevent_v1_certification_record_mutation() returns trigger
language plpgsql set search_path = public as $$
begin raise exception 'V1 certification records are immutable'; end;
$$;
create trigger v1_certification_records_immutable before delete or update on public.v1_certification_records
for each row execute function public.prevent_v1_certification_record_mutation();
do $$
declare t text;
begin
 foreach t in array array['mc_audit_log','mc_meta','mc_recent_items','mc_work_queue','v1_architect_certification_records','v1_certification_records'] loop
   execute format('alter table public.%I enable row level security',t);
   execute format('revoke all on public.%I from public, anon, authenticated',t);
 end loop;
end;
$$;
