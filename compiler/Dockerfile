# Dịch vụ biên dịch LaTeX cho exam-matrix-builder.
# Dựng từ thư mục gốc repo:  docker build -f compiler/Dockerfile -t emb-compiler .
FROM node:22-bookworm-slim

ENV DEBIAN_FRONTEND=noninteractive
RUN apt-get update && apt-get install -y --no-install-recommends \
      texlive-latex-base texlive-latex-recommended texlive-latex-extra \
      texlive-pictures texlive-science texlive-lang-other texlive-fonts-recommended \
      texlive-fonts-extra texlive-extra-utils tex-gyre \
      ghostscript poppler-utils \
    && rm -rf /var/lib/apt/lists/* /usr/share/doc/*

WORKDIR /app
COPY compiler/server.mjs ./server.mjs
COPY tex/exlite.sty tex/gotat.sty /opt/tex/

ENV PORT=8090 CONCURRENCY=2 CACHE_DIR=/cache CACHE_MAX_MB=2000 TIMEOUT_SEC=90 TEX_SUPPORT_DIR=/opt/tex
RUN useradd -m tex && mkdir -p /cache && chown tex /cache
USER tex
VOLUME /cache
EXPOSE 8090
HEALTHCHECK --interval=30s --timeout=5s CMD node -e "fetch('http://127.0.0.1:8090/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "server.mjs"]
