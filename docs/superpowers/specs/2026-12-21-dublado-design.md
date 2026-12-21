# Preferir dublado em português — desenho

Aprovado pelo dono em 2026-12-21 ("Salvar na conta").

## Intenção

Quem liga a opção quer assistir sem ler legenda. O app passa a escolher, quando existir, a versão
dublada em português e começa no áudio em português. Quando não houver dublagem, toca a melhor
versão legendada, como hoje ("preferencialmente", não "somente").

## Objetivos

- Interruptor "Preferir dublado em português" na página **Conta**, desligado por padrão.
- Salvo na conta (vale no PC, no site e no celular) e também no aparelho quando não há conta.
- Ligado, na escolha da versão (lista **Versões** e "tocar sozinho"): versão dublada, ou com dois
  áudios em que um é português, passa na frente da legendada. Ainda perde para versão sem seeds,
  enorme ou que o aparelho não toca, para não travar.
- Ligado, nos players (mpv no PC, Media3 no Android): começa no áudio em português quando o arquivo
  tem; com áudio em português, a legenda em português não liga sozinha.
- Lista **Versões**: etiqueta "dublado em português" (já existe nas razões) e, com a opção ligada e
  nenhuma versão dublada, a linha "Nenhuma versão dublada encontrada; tocando legendado."
- Desligado: tudo como hoje.

## Não-objetivos

- Buscar em fontes novas (ex.: trocar a configuração do Torrentio). A Erai-raws só tem legendado;
  anime dublado em português aparece pouco nos torrents, e o app vai cair no legendado.
- Esconder versões legendadas.
- Outros idiomas de dublagem.

## Restrições

- O banco hospedado só aceita os tipos `list, resume, addons, feeds, feed_default` em
  `user_data.kind`. Um tipo novo, `prefs`, exige uma migration; ela só vai ao Supabase hospedado com
  o OK do dono, depois de explicar em palavras simples o que muda.
- Contas novas não recebem a preferência do dono (`defaults` fica igual): começa desligada.

## Abordagens

1. **Bônus grande na nota + áudio preferido nos players (escolhida).** A dublagem soma pontos que
   superam resolução e seeds moderados, mas não "sem seeds" nem arquivo enorme. Simples, mantém a
   segurança da escolha atual.
2. Ordenação em dois grupos (dubladas tocáveis primeiro, depois o resto). Mais previsível, mas pode
   escolher uma dublada com 1 seed em vez de uma legendada com 300 e o vídeo não começar.
3. Filtrar só dubladas e cair no legendado se não houver nenhuma. Mesmo problema da 2, mais rígido.

## Decisões do dono

- Opção na conta, sincronizada ("Salvar na conta").

## Deixado para quem constrói

- O tamanho exato do bônus (testes fixam a ordem esperada em casos concretos).
- Como reconhecer "dual áudio com português" nos nomes (ex.: "DUAL", "Dual Áudio", "Dublado",
  "PT-BR 5.1", "[Dub]" com a bandeira 🇧🇷).
- Como cada player desliga a legenda quando o áudio já é português.
