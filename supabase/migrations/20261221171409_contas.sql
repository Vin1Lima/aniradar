-- Contas do ViStream: os dados de cada conta (lista, posições, add-ons, feeds) e o padrão do dono,
-- copiado para toda conta nova. Projeto: docs/superpowers/specs/2026-12-21-contas-design.md

create schema if not exists private;

-- Dados de cada conta, um registro por tipo. updated_at é a hora da edição no computador que gravou.
create table public.user_data (
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in ('list', 'resume', 'addons', 'feeds', 'feed_default')),
  data jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, kind)
);

-- O padrão que as contas novas recebem. Só o dono grava.
create table public.defaults (
  kind text primary key check (kind in ('addons', 'feeds', 'feed_default')),
  data jsonb not null,
  updated_at timestamptz not null default now()
);

-- Quem é dono. Só se muda por SQL, no painel do Supabase.
create table public.owners (
  user_id uuid primary key references auth.users (id) on delete cascade
);

alter table public.user_data enable row level security;
alter table public.defaults enable row level security;
alter table public.owners enable row level security;

-- Cada conta só vê e mexe nos próprios dados.
create policy "cada conta lê os seus dados" on public.user_data
  for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "cada conta cria os seus dados" on public.user_data
  for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy "cada conta muda os seus dados" on public.user_data
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create policy "cada conta apaga os seus dados" on public.user_data
  for delete to authenticated
  using ((select auth.uid()) = user_id);

-- A conta só descobre se ela mesma é dona.
create policy "a conta vê se é dona" on public.owners
  for select to authenticated
  using ((select auth.uid()) = user_id);

-- Toda conta lê o padrão (botão "Usar os add-ons padrão"); só o dono grava.
create policy "contas leem o padrão" on public.defaults
  for select to authenticated
  using (true);
create policy "o dono cria o padrão" on public.defaults
  for insert to authenticated
  with check (exists (select 1 from public.owners o where o.user_id = (select auth.uid())));
create policy "o dono muda o padrão" on public.defaults
  for update to authenticated
  using (exists (select 1 from public.owners o where o.user_id = (select auth.uid())))
  with check (exists (select 1 from public.owners o where o.user_id = (select auth.uid())));

-- Acesso pela API: só contas logadas; visitantes sem conta não chegam às tabelas.
revoke all on public.user_data, public.defaults, public.owners from anon, public;
grant select, insert, update, delete on public.user_data to authenticated;
grant select, insert, update on public.defaults to authenticated;
grant select on public.owners to authenticated;

-- Grava um tipo da conta só se a edição for mais nova que a guardada: um computador que ficou
-- horas sem internet não apaga o que outro mudou depois. Uma hora no futuro (relógio errado) vale
-- no máximo 5 minutos à frente, para não travar os outros computadores. Devolve true se gravou.
create or replace function public.put_user_data(p_kind text, p_data jsonb, p_edited_at timestamptz)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_user uuid := (select auth.uid());
  v_at timestamptz := least(p_edited_at, now() + interval '5 minutes');
begin
  if v_user is null then
    raise exception 'precisa entrar na conta';
  end if;
  insert into public.user_data (user_id, kind, data, updated_at)
  values (v_user, p_kind, p_data, v_at)
  on conflict (user_id, kind) do update
    set data = excluded.data, updated_at = excluded.updated_at
    where public.user_data.updated_at < excluded.updated_at;
  return found;
end;
$$;

revoke execute on function public.put_user_data(text, jsonb, timestamptz) from public, anon;
grant execute on function public.put_user_data(text, jsonb, timestamptz) to authenticated;

-- Conta nova: copia o padrão para os dados dela. Roda como dono do banco porque a conta ainda
-- não está logada nesse momento; fica num esquema que a API não mostra.
create or replace function private.copy_defaults_to_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.user_data (user_id, kind, data, updated_at)
  select new.id, d.kind, d.data, now()
  from public.defaults d
  on conflict (user_id, kind) do nothing;
  return new;
end;
$$;

revoke execute on function private.copy_defaults_to_new_user() from public, anon, authenticated;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.copy_defaults_to_new_user();

-- Depois de criar a sua conta pelo app, o dono se marca assim (no editor SQL do Supabase):
--   insert into public.owners (user_id) select id from auth.users where email = '<seu e-mail>';
