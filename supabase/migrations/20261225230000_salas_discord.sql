-- "Assistir no Discord": o endereço da sala muda a cada vez, e a atividade do Discord pergunta aqui qual é o de agora.
-- Uma linha por conta, só enquanto a sala está aberta.

create table public.salas_discord (
  user_id uuid primary key references auth.users (id) on delete cascade,
  -- o código (Application ID) do aplicativo que a pessoa criou no Discord; ele é público
  app_id text not null unique check (app_id ~ '^[0-9]{17,20}$'),
  -- só o começo do endereço: a atividade completa com .trycloudflare.com e não aceita outro lugar
  sala text not null check (sala ~ '^[a-z0-9-]{3,100}$'),
  updated_at timestamptz not null default now()
);

alter table public.salas_discord enable row level security;

create policy "cada conta lê a sua sala" on public.salas_discord
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "cada conta abre a sua sala" on public.salas_discord
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "cada conta muda a sua sala" on public.salas_discord
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "cada conta fecha a sua sala" on public.salas_discord
  for delete to authenticated using ((select auth.uid()) = user_id);

revoke all on public.salas_discord from anon, public;
grant select, insert, update, delete on public.salas_discord to authenticated;

-- Abre ou renova a sala da conta; p_sala vazio fecha. A hora é a do servidor.
create or replace function public.anotar_sala(p_app text, p_sala text)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_user uuid := (select auth.uid());
begin
  if v_user is null then
    raise exception 'precisa entrar na conta';
  end if;
  if p_sala is null then
    delete from public.salas_discord where user_id = v_user;
    return;
  end if;
  insert into public.salas_discord (user_id, app_id, sala, updated_at)
  values (v_user, p_app, p_sala, now())
  on conflict (user_id) do update
    set app_id = excluded.app_id, sala = excluded.sala, updated_at = excluded.updated_at;
end;
$$;

revoke execute on function public.anotar_sala(text, text) from public, anon;
grant execute on function public.anotar_sala(text, text) to authenticated;

-- Quem está na atividade não tem conta. Roda como dono do banco de propósito: assim só responde a quem já
-- sabe o código do aplicativo, e ninguém consegue listar as salas abertas. Sem renovação em 10 minutos (o PC
-- desligou, a internet caiu), a sala não vale: o endereço pode passar a ser de outra pessoa.
create or replace function public.sala_aberta(p_app text)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select s.sala from public.salas_discord s
  where s.app_id = p_app and s.updated_at > now() - interval '10 minutes'
$$;

revoke execute on function public.sala_aberta(text) from public;
grant execute on function public.sala_aberta(text) to anon, authenticated;
