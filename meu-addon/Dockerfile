# Add-on do seu site num servidor (Render, Fly.io, VPS…).
# Monte a partir da raiz do projeto, porque ele usa um arquivo do erai-addon:
#   docker build -f meu-addon/Dockerfile -t meu-addon .
# Configuração pelas variáveis do serviço (nunca no arquivo):
#   MEU_ADDON_SITE          a página inicial do seu site
#   MEU_ADDON_KEY           chave secreta do endereço (obrigatória, 16+ caracteres)
#   MEU_ADDON_TUDO_DUBLADO  opcional: 1 se o site só tem dublados e não escreve isso
# O endereço do add-on fica https://SEU-SERVIDOR/MEU_ADDON_KEY/manifest.json
FROM node:24-alpine

WORKDIR /app
# sem dependências: só o Node
COPY erai-addon/parse.ts erai-addon/server.ts ./erai-addon/
COPY meu-addon/list.ts meu-addon/main.ts meu-addon/names.ts meu-addon/page.ts meu-addon/server.ts meu-addon/settings.ts meu-addon/site.ts ./meu-addon/
# o config.json e o torrents.json deste computador ficam de fora
COPY meu-addon/config.exemplo.json ./meu-addon/config.json
RUN echo '{"type":"module","private":true}' > package.json \
 && echo '{"torrents":[]}' > meu-addon/torrents.json \
 && mkdir -p /data && chown node /data

ENV MEU_ADDON_HOST=0.0.0.0 \
    MEU_ADDON_CACHE=/data
USER node
EXPOSE 7020
HEALTHCHECK --interval=60s --timeout=5s CMD wget -qO- "http://127.0.0.1:${PORT:-7020}/health" || exit 1
CMD ["node", "meu-addon/main.ts"]
