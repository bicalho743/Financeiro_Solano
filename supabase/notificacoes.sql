-- Notificações do celular (Itaú, BB, Samsung Wallet) que viram lançamentos no Financeiro.
-- Rodar uma vez no Supabase › SQL Editor. Pode rodar de novo sem problema.
-- Quem grava é só a função "notificacao" (com a senha NOTIF_SECRET). O app lê as suas, transforma em
-- lançamentos e apaga da fila.

create table if not exists public.notificacoes (
  id          bigserial   primary key,
  user_id     uuid        not null,
  recebida_em timestamptz not null default now(),
  app         text        not null default '',
  titulo      text        not null default '',
  texto       text        not null default ''
);
create index if not exists notificacoes_user on public.notificacoes (user_id, id);

alter table public.notificacoes enable row level security;
drop policy if exists "le as proprias notificacoes" on public.notificacoes;
create policy "le as proprias notificacoes" on public.notificacoes
  for select using (auth.uid() = user_id);
drop policy if exists "apaga as proprias notificacoes" on public.notificacoes;
create policy "apaga as proprias notificacoes" on public.notificacoes
  for delete using (auth.uid() = user_id);
-- sem política de insert/update: pelo app ninguém grava (só a função, com a chave de serviço)
