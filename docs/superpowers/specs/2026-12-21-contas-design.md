# Contas com login no ViStream

## Por quê

O ViStream guarda tudo no próprio computador (ou no navegador, no site). O dono quer que outras
pessoas usem o app com conta própria (e-mail e senha) e que toda conta nova já nasça com os
add-ons e os feeds que ele usa, para ninguém precisar configurar nada. Cada pessoa vê a própria
lista e o próprio progresso em qualquer computador.

## Objetivos

- Qualquer pessoa cria uma conta pelo app (nome, e-mail, senha) e entra com ela no app de
  desktop e no site.
- Por conta, e sincronizado entre computadores: minha lista, onde cada vídeo parou, add-ons, feeds
  RSS e o feed padrão.
- Conta nova recebe uma **cópia** dos add-ons e feeds padrão no cadastro. Depois cada um muda os
  seus à vontade.
- O padrão é o do dono: sempre que o dono muda os add-ons ou os feeds dele, o padrão acompanha.
  Contas já criadas não mudam sozinhas; ganham o botão "Usar os add-ons padrão".
- O que já está guardado num computador (ou no site) antes das contas não se perde: quem entra
  pode levar para a própria conta, juntando com o que a conta já tem.

## Fora do escopo

- Login com Google, Discord etc.; foto de perfil; vários perfis dentro de uma conta; controle dos
  pais.
- Painel para o dono administrar as contas (o painel do Supabase já faz isso).
- Sincronização em tempo real entre dois computadores abertos ao mesmo tempo.

## O que seria um fracasso mesmo funcionando

- Uma conta conseguir ler ou mudar os dados de outra.
- A chave de serviço do Supabase (ou a senha do dono) dentro do app.
- Chave de serviço pago (Real-Debrid, AllDebrid, Premiumize, TorBox etc.) indo junto no padrão
  para desconhecidos. Hoje os add-ons do dono não têm chave, mas o padrão tira qualquer chave
  dessas que aparecer.
- Feed RSS pessoal (com token ou passkey no endereço) indo para o padrão.
- A lista de uma pessoa aparecer para outra que entre no mesmo computador depois dela.

## Abordagens consideradas

1. **Supabase, cópia no cadastro (escolhida pelo dono).** O Supabase cuida do login e guarda os
   dados de cada conta; o banco copia o padrão para a conta nova. Cada um pode ajustar os seus.
2. **Supabase, add-ons sempre os do dono.** Toda conta lê os add-ons do dono ao vivo, sem poder
   mudar. Mais simples, mas ninguém consegue outro add-on. Recusada pelo dono.
3. **Servidor próprio (Node + banco).** Muito mais trabalho que o Supabase, e ainda precisaria de
   hospedagem. Descartada.

O dono já tem uma conta no Supabase.

## Como funciona

### O que o dono faz no Supabase (uma vez)

O projeto tem o servidor MCP do Supabase configurado (`.mcp.json`). Com ele autenticado, quem
construir cria as tabelas, as regras e a função, e pega a URL e a chave pública direto; sem ele, o
dono faz os passos abaixo.

- Passa ao app a URL do projeto e a chave pública (`anon`). Elas ficam em `.env`
  (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`) e entram no build. Nunca a chave de serviço.
- Roda um script SQL do projeto (`supabase/schema.sql`) no editor SQL do Supabase.
- Cria a própria conta pelo app e se marca como dono com uma linha SQL indicada no README.
- Ajusta o modelo do e-mail de recuperação de senha para mostrar o código (`{{ .Token }}`).

### Banco

- `user_data (user_id, kind, data jsonb, updated_at)`, chave `(user_id, kind)`. `kind` é um de:
  `list`, `resume`, `addons`, `feeds`, `feed_default`. Regras de acesso (RLS): cada conta só lê e
  grava as próprias linhas.
- `defaults (kind, data jsonb, updated_at)` com `addons`, `feeds` e `feed_default`. Toda conta
  logada lê; só o dono grava.
- `owners (user_id)`: quem é dono. Só se muda pelo SQL.
- Gatilho no cadastro (`auth.users` insert): copia `defaults` para `user_data` da conta nova.

### Entrar e criar conta

- Login obrigatório no app de desktop e no site. Antes de qualquer página aparece a tela do
  ViStream com **Entrar** e **Criar conta** (nome, e-mail, senha).
- Se o Supabase exigir confirmação de e-mail, a tela diz para confirmar e voltar. O app funciona
  com ela ligada ou desligada (é ajuste do dono no Supabase; o e-mail embutido do Supabase manda
  poucos e-mails por hora).
- **Esqueci a senha:** o app pede o e-mail, o Supabase manda um código, a pessoa digita o código e
  a senha nova, tudo dentro do app (link por e-mail não volta para o app de desktop).
- A sessão fica guardada: quem já entrou não precisa digitar de novo.
- No menu do topo: nome da conta e **Sair**.

### Sincronização

- O app continua lendo e gravando como hoje, no armazenamento local, que vira uma cópia da conta.
- Ao entrar: baixa as linhas da conta e põe no armazenamento local.
- Ao mudar algo (salvar lista, add-ons, feeds, feed padrão, posição): marca aquele tipo como
  pendente e manda a linha para o Supabase, juntando mudanças seguidas (2 s; a posição do vídeo,
  que muda a cada 5 s, a cada 15 s e ao fechar o player).
- **Quem ganha num conflito** (decisão do construtor): cada linha leva a hora da edição. O
  servidor só aceita a gravação se ela for mais nova que a guardada (função SQL que grava com
  condição), então um computador que ficou horas sem internet não apaga o que outro mudou depois.
  A hora vem do relógio do computador; diferença de relógio entre máquinas é aceita.
- Download (ao entrar e ao voltar o foco para a janela) nunca passa por cima de um tipo que ainda
  está pendente neste computador.
- Sem internet: o app usa a cópia local e manda as pendências quando voltar.
- Ao sair: manda as pendências e depois apaga do armazenamento local a lista, posições, add-ons e
  feeds, para a próxima pessoa no computador não ver nada.
- Conta do dono: toda vez que os add-ons, os feeds ou o feed padrão dele sincronizam, o app grava
  também em `defaults`, limpo: add-ons sem chaves de serviço pago (add-on cuja configuração não
  dá para ler fica de fora) e sem a Erai-raws; feeds com token, passkey ou chave no endereço ficam
  de fora (e o feed padrão também, se for um deles).
- A janela do player usa o mesmo armazenamento e a mesma sessão da janela principal.

### Dados que já estão neste computador

Decisão do construtor, a partir da revisão:

- Os dados de antes das contas não pertencem a ninguém. Cada lugar tem os seus (app de desktop,
  site, `npm run dev`).
- Em cada lugar, ao entrar, se ainda há dados sem dono o app pergunta: "Levar a lista e o
  progresso deste computador para esta conta?", com **Levar para esta conta** e **Agora não**.
- **Levar** junta, sem apagar nada da conta: na lista, cada título fica com a versão editada por
  último (`updatedAt`); nas posições, cada vídeo fica com a mais recente; os add-ons e os feeds
  locais entram nos da conta, sem duplicar. Depois os dados deixam de ser "sem dono" ali.
- **Agora não** deixa tudo como está, e o app pergunta de novo no próximo login (de qualquer
  conta). Assim, no computador de outra pessoa, ninguém leva os dados do dono por engano sem
  ver a pergunta, e nada some.
- Enquanto há dados sem dono, eles ficam guardados à parte e não aparecem na conta de quem
  entrou.

### Add-ons padrão em contas antigas

- Na página Torrents, em "Add-ons do Stremio", o botão **Usar os add-ons padrão** junta os
  add-ons do padrão aos da conta (sem duplicar nem tirar os que a pessoa já tem).
- A Erai-raws continua como fonte embutida e não entra no padrão.

## Deixado para quem construir

- Organização do código (cliente do Supabase, camada de sincronização, tela de entrada).
- Onde fica o nome da conta (metadados do usuário no Supabase).
- Preencher `defaults` na primeira sincronização depois que o dono é marcado.
- Abrir o app sem internet com a sessão guardada.
- Visual da tela de entrada, seguindo o estilo atual do ViStream.
- Mensagens de erro do login em português.
- Testes: as regras de sincronização, a cópia do padrão, a limpeza ao sair e a pergunta da
  migração precisam de testes automáticos; o banco é testado com o Supabase de verdade quando o
  dono passar a URL e a chave.
