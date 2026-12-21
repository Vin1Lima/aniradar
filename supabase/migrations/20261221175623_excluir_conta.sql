-- Excluir a própria conta (LGPD, art. 18, VI). Apaga o usuário em auth.users; as linhas de
-- public.user_data e public.owners somem junto pelo "on delete cascade".
--
-- Precisa de security definer porque quem está logado não pode apagar em auth.users. Por isso
-- a função só apaga a conta de quem chama (auth.uid()), não recebe parâmetro nenhum e só pode
-- ser chamada por quem entrou.

create or replace function public.delete_my_account()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  delete from auth.users where id = v_uid;
end;
$$;

revoke execute on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
