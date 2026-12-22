-- Os animes e séries assistidos (linha "Continuar assistindo") passam a ir para a conta.
-- Só amplia o check do tipo; nada é apagado e contas novas não recebem o histórico do dono.
-- Projeto: docs/superpowers/specs/2026-12-22-continuar-assistindo-design.md

alter table public.user_data drop constraint user_data_kind_check;
alter table public.user_data add constraint user_data_kind_check
  check (kind in ('list', 'resume', 'addons', 'feeds', 'feed_default', 'prefs', 'watched'));
