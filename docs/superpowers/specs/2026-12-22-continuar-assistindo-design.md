# "Continuar assistindo" com os últimos episódios assistidos

**Por quê:** na tela inicial, a linha "Continuar assistindo" só mostra o que a pessoa marcou à mão como
"Assistindo" na Minha lista. O dono quer ver ali os últimos episódios das séries e dos animes que
assistiu de fato, para voltar a eles com um toque.

**Aprovado pelo dono (22/12/2026):**

- **Entram** os animes e as séries que começam a tocar no player, cada um com o último episódio
  tocado. A ordem é do mais recente para o mais antigo.
- **Ficam de fora** os filmes, inclusive os filmes de anime.
- **Próximo episódio:** quando ele toca, seja pelo player, seja pela lista de episódios, o cartão
  passa a mostrar esse episódio.
- **Cartão:**
  - capa e nome;
  - a linha "Ep 5" (anime) ou "T2 · Ep 5" (série);
  - se o episódio parou no meio, "Ep 5 · faltam 12 min";
  - o toque abre a página do anime ou da série;
  - um "×" tira o título da linha. Ele volta quando outro episódio dele tocar.
- **Os itens "Assistindo" da Minha lista** continuam na mesma linha, depois dos episódios recentes, com
  o "+1". Um título que está nos dois lugares aparece uma vez só, com o último episódio e com o "+1".
- **Limite:** no máximo 20 títulos vindos do que foi assistido.
- **Conta:** o histórico vai para a conta, como a posição dos vídeos, e aparece no PC, no site e no
  celular. No Supabase, a tabela `user_data` passa a aceitar o tipo `watched`. É só uma ampliação do
  check, como em `prefs`, sem apagar nada. A mudança é aplicada no projeto hospedado só com um OK
  separado do dono.

## Abordagens

- **Escolhida:** um registro próprio, `aniradar:watched:v1`, com um item por título. Cada item tem o
  último episódio, o carimbo `at` e a marca `hidden` do "×". As versões se juntam pelo carimbo mais
  novo, como em `resume`. O "×" é uma marca, e não uma remoção, para não voltar quando a conta se
  juntar com outro aparelho.
- **Descartada: pôr o título na Minha lista como "Assistindo" ao tocar.** Mudaria a lista da pessoa sem
  ela pedir.
- **Descartada: tirar os dados de `resume`.** Lá só ficam o nome do vídeo e a posição, sem capa nem
  link, e o item some quando o vídeo termina.

## Fica para quem constrói

O formato interno do registro, o nome das funções e o desenho do "×", desde que seguindo os cartões de
hoje.
