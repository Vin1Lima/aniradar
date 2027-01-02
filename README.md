# ViStream

<p>
  <a href="https://github.com/Vin1Lima/aniradar/releases/download/v0.15.8/ViStream-Setup-0.15.8.exe"><img src="docs/botoes/windows.svg" width="260" height="72" alt="Baixar para Windows"></a>
  &nbsp;
  <a href="https://github.com/Vin1Lima/aniradar/releases/download/v0.15.8/ViStream-0.15.8.apk"><img src="docs/botoes/android.svg" width="260" height="72" alt="Baixar para Android"></a>
  &nbsp;
  <a href="https://github.com/Vin1Lima/aniradar/releases/download/v0.15.8/ViStream-0.15.8.apk"><img src="docs/botoes/googletv.svg" width="260" height="72" alt="Baixar para Google TV e Android TV"></a>
  &nbsp;
  <a href="https://github.com/Vin1Lima/aniradar/releases/download/v0.15.8/ViStream-TV-0.15.8.wgt"><img src="docs/botoes/tv.svg" width="260" height="72" alt="Baixar para Smart TV Samsung"></a>
</p>

Animes, filmes e séries num lugar só, sem anúncios, no computador, no celular e na TV
(Google TV, Android TV e Samsung).

## Como instalar

### Windows

1. Clique no botão **Windows** acima e abra o arquivo baixado. Se o Windows mostrar um aviso azul, clique em
   **Mais informações** e em **Executar assim mesmo**: ele aparece porque o instalador não é assinado.
2. Abra o ViStream e crie a sua conta. O player de vídeo já vem junto.

### Android

1. No celular, toque no botão **Android** acima e abra o arquivo baixado.
2. Se o celular pedir, permita instalar apps dessa origem.
3. Abra o ViStream e entre com a sua conta.

### Google TV e Android TV (Chromecast, Philips e outras)

Serve para o **Chromecast com Google TV**, o que vem com controle remoto, e para TVs com **Google TV** ou **Android TV**.
O arquivo é o mesmo do celular.

1. Na TV, abra a Play Store e instale o **Downloader**, um programa gratuito de terceiros.
2. Abra o Downloader, digite `github.com/Vin1Lima/aniradar` e escolha o botão **Google TV** no alto da página.
3. Quando a TV pedir, permita que o Downloader instale apps desconhecidos, volte e confirme a instalação. O Google pode
   mostrar um aviso de segurança, porque o app não está na Play Store.
4. Abra o ViStream e entre com a sua conta.

**Philips:** veja o sistema dela em **Configurações → Sobre**. As que usam **Titan OS** ou **Saphi** não instalam este
app; nelas, ligue um Chromecast com Google TV.

No player, ← → andam 10 segundos, OK pausa, ↑ mostra os botões de áudio, legenda e próximo episódio, e Voltar sai.

### Smart TV Samsung

Para TVs de **2017 em diante**. O app não está na loja da Samsung, então é preciso mandar o arquivo para a TV pelo
celular ou pelo PC, com os dois na mesma rede. Só é preciso fazer isso uma vez.

**Pelo celular Android**, com o [EasyTizen](https://github.com/volnalabs/EasyTizen), um programa gratuito de terceiros:

1. No celular, toque no botão **TV Samsung** acima e instale o EasyTizen. Ele mostra o IP do celular.
2. Na TV, abra **Apps**, digite `12345` no controle, ligue o **Developer mode** e ponha o IP do celular. Depois reinicie
   a TV segurando o botão de ligar.
3. No EasyTizen, conecte na TV, escolha o arquivo `.wgt`, crie o certificado e toque em **Install on TV**. Guarde o
   certificado: ele é necessário se um dia for preciso instalar de novo por cima. TVs de 2023 em diante pedem uma conta
   Samsung.

<details>
<summary><b>Pelo PC</b>, com o Tizen Studio</summary>

1. Na TV, abra **Apps**, digite `12345` no controle, ligue o **Developer mode**, ponha o IP do PC e reinicie a TV.
2. No PC, instale o [Tizen Studio](https://developer.samsung.com/smarttv/develop/getting-started/setting-up-sdk/installing-tv-sdk.html)
   com as extensões de TV e de certificado, e conecte a TV no **Device Manager**.
3. No **Certificate Manager**, crie um certificado **Samsung** (TV) com a sua conta, incluindo o DUID da TV.
4. Baixe o arquivo pelo botão **TV Samsung** e, na pasta dele, rode os comandos, trocando o nome do certificado e o da TV
   (`sdb devices` mostra o da TV):

   ```bash
   tizen package -t wgt -s MeuCertificado -- ViStream-TV-0.15.8.wgt
   tizen install -n ViStream-TV-0.15.8.wgt -t NOME-DA-TV
   ```

</details>

### Atualizações

O ViStream procura versão nova ao abrir e pergunta se você quer atualizar. No celular e na Google TV, o Android pede
para confirmar a instalação. Na TV Samsung, o app avisa se for preciso instalar o arquivo de novo, o que é raro.

## Como funciona

### Primeiros passos

1. **Crie a sua conta.** Com ela, a sua lista, as suas fontes e o ponto em que você parou aparecem em todos os aparelhos.
2. **Decida se quer ligar as fontes de vídeo e os torrents**, em **Ajustes**. Eles vêm desligados, e sem eles o app só
   mostra o catálogo e a sua lista. O ViStream não incentiva a pirataria: ligue só para ver o que você tem o direito de
   assistir.
3. **Escolha de onde vêm os vídeos**, na aba **Extensões**, que aparece com as fontes ligadas:
   - **Extensões**, para animes, filmes e séries: cole o endereço de uma lista `extensoes.json` e instale as que
     quiser. Elas rodam no próprio aparelho, se atualizam sem trocar de versão do app e vão com a sua conta para os
     outros. Nem todas funcionam na TV Samsung, e o app avisa quais.
   - **Add-ons do Stremio**, para filmes, séries e animes: cole o endereço do add-on.
   - **Feed RSS, link magnet ou arquivo `.torrent`**, se você já tiver um.
4. **Abra um título e toque em ▶ Assistir.** O app procura nas suas fontes, escolhe a melhor versão e começa a tocar. Se
   ela travar antes de começar, ele passa sozinho para a próxima. Em **Versões** você escolhe na mão.

Para dar preferência a áudio em português, ligue **Preferir dublado em português** em **Ajustes**.

### O que tem em cada tela

- **Início**: *Continuar assistindo*, os episódios da semana e o que está em alta.
- **Animes**, **Filmes** e **Séries**: o catálogo, com busca e filtros.
- **Minha lista**: o que você está assistindo, planeja assistir, completou, pausou ou largou.
- **Calendário**: quando saem os próximos episódios dos animes que você acompanha.
- **Extensões**: as suas fontes, os seus add-ons e os seus feeds, com os botões de exportar e importar para outra conta. Só aparece com as fontes ligadas.
- **Ajustes**: dublado, legenda, pular aberturas, assistir com amigos e a chave das fontes e torrents.

### No player

- O vídeo continua de onde parou, mesmo em outro aparelho.
- Dá para trocar o áudio e a legenda.
- No fim do episódio, o próximo começa sozinho depois de uma contagem, que você pode cancelar.
- No PC, dá para **assistir com amigos**: ligue a opção em **Ajustes**, abra a sala pelo botão do player e mande o
  link. Eles assistem pelo navegador, no computador ou no celular Android, sem instalar nada. No iPhone ainda não funciona.
- No PC, em telas ultrawide ou quando sobram faixas pretas, um botão amplia a imagem.
- No PC: espaço pausa, ← → voltam e avançam 10 segundos, ↑ ↓ mudam o volume, F põe em tela cheia, Z amplia a imagem e
  Shift+N vai para o próximo episódio.

### Bom saber

- **Torrents também enviam.** Enquanto um torrent baixa, o app envia pedaços do vídeo para outras pessoas, como todo
  programa de torrent. Os arquivos são apagados quando você para de assistir.
- **Dados móveis:** fora do Wi-Fi, o celular pergunta antes de baixar um torrent.
- **TVs Samsung de 2017 e 2018** não rodam torrents: nelas só tocam vídeos diretos.
- **Os seus dados:** em **Minha conta** você baixa tudo o que está guardado ou exclui a conta.
