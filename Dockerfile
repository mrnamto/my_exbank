# Ứng dụng web (API + giao diện). Dịch vụ biên dịch PDF dựng riêng từ compiler/Dockerfile.
FROM node:22-bookworm-slim AS web
WORKDIR /src
COPY web/package*.json web/
RUN npm --prefix web ci || npm --prefix web install
COPY web web
COPY server/src/tex server/src/tex
RUN npm --prefix web run build

FROM node:22-bookworm-slim
ENV NODE_ENV=production PORT=8080 VAR_DIR=/app/var COMPILER_URL=http://compiler:8090
WORKDIR /app
COPY server/package*.json server/
RUN npm --prefix server ci --omit=dev || npm --prefix server install --omit=dev
COPY server server
COPY data data
COPY tex tex
COPY tools tools
COPY --from=web /src/web/dist web/dist
RUN mkdir -p /app/var && chown node /app/var
USER node
VOLUME /app/var
EXPOSE 8080
CMD ["node", "--disable-warning=ExperimentalWarning", "server/src/index.mjs"]
