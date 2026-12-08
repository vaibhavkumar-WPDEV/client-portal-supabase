-- Client portal schema for Supabase (Postgres 15+)
-- Clients see only their own organisation's data. Staff see everything.
-- Every table has row level security (RLS) switched on.

-- gen_random_uuid() is built into Postgres 13+, no extension needed.

create type public.app_role as enum ('client', 'staff');
create type public.project_status as enum ('planning', 'in_progress', 'review', 'done');
create type public.task_status as enum ('todo', 'doing', 'done');
create type public.invoice_status as enum ('draft', 'open', 'paid', 'void');

create table public.organizations (
  id                  uuid primary key default gen_random_uuid(),
  name                text not null,
  airtable_record_id  text,
  created_at          timestamptz not null default now()
);

create table public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  org_id      uuid references public.organizations (id) on delete set null,
  full_name   text not null,
  role        public.app_role not null default 'client',
  created_at  timestamptz not null default now()
);

create table public.projects (
  id                  uuid primary key default gen_random_uuid(),
  org_id              uuid not null references public.organizations (id) on delete cascade,
  name                text not null,
  status              public.project_status not null default 'planning',
  due_date            date,
  airtable_record_id  text,
  created_at          timestamptz not null default now()
);

create table public.tasks (
  id          uuid primary key default gen_random_uuid(),
  project_id  uuid not null references public.projects (id) on delete cascade,
  title       text not null,
  status      public.task_status not null default 'todo',
  assignee    text,
  due_date    date,
  created_at  timestamptz not null default now()
);

create table public.files (
  id            uuid primary key default gen_random_uuid(),
  project_id    uuid not null references public.projects (id) on delete cascade,
  storage_path  text not null unique,
  file_name     text not null,
  uploaded_by   uuid not null references public.profiles (id),
  created_at    timestamptz not null default now()
);

create table public.invoices (
  id                          uuid primary key default gen_random_uuid(),
  org_id                      uuid not null references public.organizations (id) on delete cascade,
  project_id                  uuid references public.projects (id) on delete set null,
  number                      text not null unique,
  amount_cents                integer not null check (amount_cents > 0),
  currency                    text not null default 'usd',
  status                      public.invoice_status not null default 'open',
  due_date                    date,
  stripe_checkout_session_id  text,
  paid_at                     timestamptz,
  created_at                  timestamptz not null default now()
);

create index on public.projects (org_id);
create index on public.tasks (project_id);
create index on public.files (project_id);
create index on public.invoices (org_id, status);

-- Helper functions. SECURITY DEFINER so policies can read profiles
-- without the policy on profiles calling itself.
create or replace function public.is_staff()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'staff');
$$;

create or replace function public.my_org()
returns uuid language sql stable security definer set search_path = public as $$
  select org_id from public.profiles where id = auth.uid();
$$;

create or replace function public.can_see_project(p_project uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_staff()
      or exists (select 1 from public.projects where id = p_project and org_id = public.my_org());
$$;

alter table public.organizations enable row level security;
alter table public.profiles      enable row level security;
alter table public.projects      enable row level security;
alter table public.tasks         enable row level security;
alter table public.files         enable row level security;
alter table public.invoices      enable row level security;

-- Organisations
create policy "organizations: read own or staff" on public.organizations
  for select to authenticated using (id = public.my_org() or public.is_staff());
create policy "organizations: staff write" on public.organizations
  for all to authenticated using (public.is_staff()) with check (public.is_staff());

-- Profiles
create policy "profiles: read self, own org or staff" on public.profiles
  for select to authenticated using (id = auth.uid() or org_id = public.my_org() or public.is_staff());
create policy "profiles: staff write" on public.profiles
  for all to authenticated using (public.is_staff()) with check (public.is_staff());

-- Projects
create policy "projects: read own org or staff" on public.projects
  for select to authenticated using (org_id = public.my_org() or public.is_staff());
create policy "projects: staff write" on public.projects
  for all to authenticated using (public.is_staff()) with check (public.is_staff());

-- Tasks
create policy "tasks: read if project visible" on public.tasks
  for select to authenticated using (public.can_see_project(project_id));
create policy "tasks: staff write" on public.tasks
  for all to authenticated using (public.is_staff()) with check (public.is_staff());

-- Files: clients can add files to their own projects, only as themselves
create policy "files: read if project visible" on public.files
  for select to authenticated using (public.can_see_project(project_id));
create policy "files: add to own project" on public.files
  for insert to authenticated with check (uploaded_by = auth.uid() and public.can_see_project(project_id));
create policy "files: staff delete" on public.files
  for delete to authenticated using (public.is_staff());

-- Invoices: clients read their own, only staff or the Stripe webhook (service role) change them
create policy "invoices: read own org or staff" on public.invoices
  for select to authenticated using (org_id = public.my_org() or public.is_staff());
create policy "invoices: staff write" on public.invoices
  for all to authenticated using (public.is_staff()) with check (public.is_staff());

-- New sign-ups get a profile row automatically (role defaults to client, no org until staff assigns one)
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, full_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'full_name', new.email));
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();
