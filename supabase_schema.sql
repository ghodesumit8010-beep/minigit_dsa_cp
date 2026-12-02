-- ============================================================================
-- MiniGit Studio - Relational PostgreSQL Schema for Supabase
-- Run this once in: Supabase Dashboard -> SQL Editor -> New Query
-- ============================================================================

create extension if not exists pgcrypto;

-- 1. User Profiles (1:1 with Supabase auth.users)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text unique not null,
  email text not null,
  created_at timestamptz not null default now()
);

-- 2. Repositories (1 User -> Many Repositories)
create table if not exists public.repositories (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  name text not null,
  description text not null default '',
  current_branch text not null default 'main',
  created_at timestamptz not null default now(),
  unique (owner_id, name)
);

-- 3. Commits (DAG Nodes scoped to a Repository)
create table if not exists public.commits (
  repo_id uuid not null references public.repositories(id) on delete cascade,
  id text not null,
  message text not null,
  timestamp text not null,
  branch text not null,
  seq bigserial not null,
  primary key (repo_id, id)
);

-- 4. Commit Parents (DAG Edges: child -> parent(s), supports merge commits)
create table if not exists public.commit_parents (
  repo_id uuid not null,
  commit_id text not null,
  parent_id text not null,
  parent_order integer not null default 0,
  primary key (repo_id, commit_id, parent_id),
  foreign key (repo_id, commit_id) references public.commits(repo_id, id) on delete cascade,
  foreign key (repo_id, parent_id) references public.commits(repo_id, id) on delete cascade
);

-- 5. Commit File Snapshots (1 Commit -> Many Files)
create table if not exists public.commit_files (
  repo_id uuid not null,
  commit_id text not null,
  file_path text not null,
  content text not null default '',
  primary key (repo_id, commit_id, file_path),
  foreign key (repo_id, commit_id) references public.commits(repo_id, id) on delete cascade
);

-- 6. Branches (Named pointers to HEAD commit_id)
create table if not exists public.branches (
  repo_id uuid not null references public.repositories(id) on delete cascade,
  name text not null,
  head_commit_id text not null default '',
  primary key (repo_id, name)
);

-- 7. Tags (Named pointers to specific commits)
create table if not exists public.tags (
  repo_id uuid not null references public.repositories(id) on delete cascade,
  name text not null,
  commit_id text not null,
  primary key (repo_id, name),
  foreign key (repo_id, commit_id) references public.commits(repo_id, id) on delete cascade
);

-- 8. Reflog Entries (Audit trail per repository)
create table if not exists public.reflog_entries (
  id bigserial primary key,
  repo_id uuid not null references public.repositories(id) on delete cascade,
  action text not null,
  commit_id text not null default '',
  timestamp text not null,
  branch text not null
);

-- 9. Undo / Redo Stacks per repository
create table if not exists public.repo_stacks (
  repo_id uuid primary key references public.repositories(id) on delete cascade,
  undo_stack jsonb not null default '[]'::jsonb,
  redo_stack jsonb not null default '[]'::jsonb
);

-- 10. Live Workspace Files & Folders (IDE working tree per repository)
create table if not exists public.workspace_entries (
  repo_id uuid not null references public.repositories(id) on delete cascade,
  path text not null,
  is_folder boolean not null default false,
  content text not null default '',
  primary key (repo_id, path)
);

-- Helpful indexes
create index if not exists idx_repositories_owner on public.repositories(owner_id);
create index if not exists idx_commits_repo_seq on public.commits(repo_id, seq);
create index if not exists idx_reflog_repo on public.reflog_entries(repo_id, id);

-- ============================================================================
-- Automatic Profile Creation on User Signup (no default repo created)
-- ============================================================================
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  base_username text;
  final_username text;
begin
  base_username := coalesce(
    nullif(trim(new.raw_user_meta_data->>'username'), ''),
    split_part(coalesce(new.email, 'user'), '@', 1)
  );
  final_username := base_username;

  if exists (select 1 from public.profiles where username = final_username) then
    final_username := base_username || '_' || substr(replace(new.id::text, '-', ''), 1, 5);
  end if;

  insert into public.profiles (id, username, email)
  values (new.id, final_username, coalesce(new.email, ''))
  on conflict (id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- ============================================================================
-- Row Level Security (RLS) Policies
-- ============================================================================
alter table public.profiles enable row level security;
alter table public.repositories enable row level security;
alter table public.commits enable row level security;
alter table public.commit_parents enable row level security;
alter table public.commit_files enable row level security;
alter table public.branches enable row level security;
alter table public.tags enable row level security;
alter table public.reflog_entries enable row level security;
alter table public.repo_stacks enable row level security;
alter table public.workspace_entries enable row level security;

drop policy if exists "profiles_select_own" on public.profiles;
create policy "profiles_select_own" on public.profiles
  for select using (auth.uid() = id);

drop policy if exists "profiles_insert_own" on public.profiles;
create policy "profiles_insert_own" on public.profiles
  for insert with check (auth.uid() = id);

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own" on public.profiles
  for update using (auth.uid() = id);

drop policy if exists "repos_all_own" on public.repositories;
create policy "repos_all_own" on public.repositories
  for all using (auth.uid() = owner_id) with check (auth.uid() = owner_id);

drop policy if exists "commits_all_own" on public.commits;
create policy "commits_all_own" on public.commits
  for all using (
    exists (select 1 from public.repositories r where r.id = repo_id and r.owner_id = auth.uid())
  )
  with check (
    exists (select 1 from public.repositories r where r.id = repo_id and r.owner_id = auth.uid())
  );

drop policy if exists "commit_parents_all_own" on public.commit_parents;
create policy "commit_parents_all_own" on public.commit_parents
  for all using (
    exists (select 1 from public.repositories r where r.id = repo_id and r.owner_id = auth.uid())
  )
  with check (
    exists (select 1 from public.repositories r where r.id = repo_id and r.owner_id = auth.uid())
  );

drop policy if exists "commit_files_all_own" on public.commit_files;
create policy "commit_files_all_own" on public.commit_files
  for all using (
    exists (select 1 from public.repositories r where r.id = repo_id and r.owner_id = auth.uid())
  )
  with check (
    exists (select 1 from public.repositories r where r.id = repo_id and r.owner_id = auth.uid())
  );

drop policy if exists "branches_all_own" on public.branches;
create policy "branches_all_own" on public.branches
  for all using (
    exists (select 1 from public.repositories r where r.id = repo_id and r.owner_id = auth.uid())
  )
  with check (
    exists (select 1 from public.repositories r where r.id = repo_id and r.owner_id = auth.uid())
  );

drop policy if exists "tags_all_own" on public.tags;
create policy "tags_all_own" on public.tags
  for all using (
    exists (select 1 from public.repositories r where r.id = repo_id and r.owner_id = auth.uid())
  )
  with check (
    exists (select 1 from public.repositories r where r.id = repo_id and r.owner_id = auth.uid())
  );

drop policy if exists "reflog_all_own" on public.reflog_entries;
create policy "reflog_all_own" on public.reflog_entries
  for all using (
    exists (select 1 from public.repositories r where r.id = repo_id and r.owner_id = auth.uid())
  )
  with check (
    exists (select 1 from public.repositories r where r.id = repo_id and r.owner_id = auth.uid())
  );

drop policy if exists "repo_stacks_all_own" on public.repo_stacks;
create policy "repo_stacks_all_own" on public.repo_stacks
  for all using (
    exists (select 1 from public.repositories r where r.id = repo_id and r.owner_id = auth.uid())
  )
  with check (
    exists (select 1 from public.repositories r where r.id = repo_id and r.owner_id = auth.uid())
  );

drop policy if exists "workspace_entries_all_own" on public.workspace_entries;
create policy "workspace_entries_all_own" on public.workspace_entries
  for all using (
    exists (select 1 from public.repositories r where r.id = repo_id and r.owner_id = auth.uid())
  )
  with check (
    exists (select 1 from public.repositories r where r.id = repo_id and r.owner_id = auth.uid())
  );

-- ============================================================================
-- Explicit Role Grants (required for service_role / sb_secret_ & authenticated)
-- ============================================================================
grant usage on schema public to anon, authenticated, service_role;
grant all privileges on all tables in schema public to service_role;
grant all privileges on all sequences in schema public to service_role;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;

