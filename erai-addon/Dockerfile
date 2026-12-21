# Add-on da Erai-raws num servidor (Render, Fly.io, Koyeb, VPS…).
# Monte a imagem a partir desta pasta:  docker build -t erai-addon erai-addon
# Configuração pelas variáveis do serviço (nunca no arquivo):
#   ERAI_USER, ERAI_PASS  login de membro da Erai-raws
#   ERAI_FEED             link do feed RSS da conta (com o token)
#   ERAI_KEY              chave secreta do endereço (obrigatória, 16+ caracteres)
# O endereço do add-on fica https://SEU-SERVIDOR/ERAI_KEY/manifest.json
FROM node:24-alpine

WORKDIR /app
# sem dependências: só o Node
COPY *.ts ./
COPY seed ./seed
RUN echo '{"type":"module","private":true}' > package.json \
 && rm -f *.test.ts \
 && mkdir -p /data && chown node /data

# a porta vem do serviço em PORT (padrão 7010)
ENV ERAI_HOST=0.0.0.0 \
    ERAI_CACHE=/data
USER node
EXPOSE 7010
HEALTHCHECK --interval=60s --timeout=5s CMD wget -qO- "http://127.0.0.1:${PORT:-7010}/health" || exit 1
CMD ["node", "main.ts"]
