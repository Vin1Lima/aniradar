# ViStream

<p>
  <a href="https://github.com/Vin1Lima/aniradar/releases/download/v0.11.2/ViStream-Setup-0.11.2.exe"><img src="docs/botoes/windows.svg" width="260" height="72" alt="Baixar para Windows"></a>
  &nbsp;
  <a href="https://github.com/Vin1Lima/aniradar/releases/download/v0.11.2/ViStream-0.11.2.apk"><img src="docs/botoes/android.svg" width="260" height="72" alt="Baixar para Android"></a>
  &nbsp;
  <a href="https://github.com/Vin1Lima/aniradar/releases/download/v0.11.2/ViStream-TV-0.11.2.wgt"><img src="docs/botoes/tv.svg" width="260" height="72" alt="Baixar para Smart TV Samsung"></a>
</p>

Animes, filmes e séries num lugar só, sem anúncios, no computador, no celular e na TV Samsung.

## Como instalar

### Windows

1. Clique no botão **Windows** acima e abra o arquivo baixado. Se o Windows mostrar um aviso azul, clique em
   **Mais informações** e em **Executar assim mesmo**: ele aparece porque o instalador não é assinado.
2. Abra o ViStream e crie a sua conta. O player de vídeo já vem junto.

### Android

1. No celular, toque no botão **Android** acima e abra o arquivo baixado.
2. Se o celular pedir, permita instalar apps dessa origem.
3. Abra o ViStream e entre com a sua conta.

### Smart TV Samsung

Para TVs de **2017 em diante**. O app não está na loja da Samsung, então é preciso mandar o arquivo para a TV pelo
celular ou pelo PC, com os dois na mesma rede. Só é preciso fazer isso uma vez.

**Pelo celular Android**, com o [EasyTizen](https://github.com/volnalabs/EasyTizen), um programa gratuito de terceiros:

1. No celular, toque no botão **Smart TV** acima e instale o EasyTizen. Ele mostra o IP do celular.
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
4. Baixe o arquivo pelo botão **Smart TV** e, na pasta dele, rode os comandos, trocando o nome do certificado e o da TV
   (`sdb devices` mostra o da TV):

   ```bash
   tizen package -t wgt -s MeuCertificado -- ViStream-TV-0.11.2.wgt
   tizen install -n ViStream-TV-0.11.2.wgt -t NOME-DA-TV
   ```

</details>

### Atualizações

O ViStream procura versão nova ao abrir e pergunta se você quer atualizar. No celular, o Android pede para confirmar a
instalação. Na TV, o app avisa se for preciso instalar o arquivo de novo, o que é raro.

## Como funciona

### Primeiros passos

1. **Crie a sua conta.** Com ela, a sua lista, as suas fontes e o ponto em que você parou aparecem em todos os aparelhos.
2. **Escolha de onde vêm os vídeos**, na aba **Torrents**:
   - **Fontes em português**, para animes: toque em **Adicionar** nas que quiser. Duas ou três já bastam. Duas delas
     não funcionam na TV, e o app avisa quais.
   - **Add-ons do Stremio**, para filmes, séries e animes: cole o endereço do add-on.
   - **Feed RSS, link magnet ou arquivo `.torrent`**, se você já tiver um.
3. **Abra um título e toque em ▶ Assistir.** O app procura nas suas fontes, escolhe a melhor versão e começa a tocar. Se
   ela travar antes de começar, ele passa sozinho para a próxima. Em **Versões** você escolhe na mão.

Para dar preferência a áudio em português, ligue **Preferir dublado em português** na página da sua conta.

### O que tem em cada tela

- **Início**: *Continuar assistindo*, os episódios da semana e o que está em alta.
- **Animes**, **Filmes** e **Séries**: o catálogo, com busca e filtros.
- **Minha lista**: o que você está assistindo, planeja assistir, completou, pausou ou largou.
- **Calendário**: quando saem os próximos episódios dos animes que você acompanha.
- **Torrents**: as suas fontes, os seus add-ons e os seus feeds.

### No player

- O vídeo continua de onde parou, mesmo em outro aparelho.
- Dá para trocar o áudio e a legenda.
- No fim do episódio, o próximo começa sozinho depois de uma contagem, que você pode cancelar.
- No PC, dá para **assistir com amigos**: ligue a opção em **Minha conta**, abra a sala pelo botão do player e mande o
  link. Eles assistem pelo navegador, num computador, sem instalar nada.
- No PC, em telas ultrawide ou quando sobram faixas pretas, um botão amplia a imagem.
- No PC: espaço pausa, ← → voltam e avançam 10 segundos, ↑ ↓ mudam o volume, F põe em tela cheia, Z amplia a imagem e
  Shift+N vai para o próximo episódio.

### Bom saber

- **Torrents também enviam.** Enquanto um torrent baixa, o app envia pedaços do vídeo para outras pessoas, como todo
  programa de torrent. Os arquivos são apagados quando você para de assistir.
- **Dados móveis:** fora do Wi-Fi, o celular pergunta antes de baixar um torrent.
- **TVs de 2017 e 2018** não rodam torrents: nelas só tocam vídeos diretos.
- **Os seus dados:** em **Minha conta** você baixa tudo o que está guardado ou exclui a conta.
