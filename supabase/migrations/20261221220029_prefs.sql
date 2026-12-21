-- Preferências de quem assiste (ex.: preferir dublado em português) passam a ir para a conta.
-- Só amplia o check do tipo; nada é apagado e contas novas não recebem preferências do dono.
-- Projeto: docs/superpowers/specs/2026-12-21-dublado-design.md

alter table public.user_data drop constraint user_data_kind_check;
alter table public.user_data add constraint user_data_kind_check
  check (kind in ('list', 'resume', 'addons', 'feeds', 'feed_default', 'prefs'));
