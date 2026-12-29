# 1. Derleme: bütün paketler kurulur, kod derlenir, geliştirme paketleri ayıklanır.
FROM node:22-bookworm-slim AS derleme
WORKDIR /app
COPY package.json package-lock.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN npm ci --include=dev --no-audit --no-fund
COPY . .
RUN npm run build && npm prune --omit=dev --no-audit --no-fund

# 2. Çalışan imaj: yalnızca derlenmiş uygulama. pg_dump sürümü veritabanıyla aynıdır (16), yedek aracı bunu ister.
FROM ubuntu:24.04
RUN apt-get update \
 && apt-get install -y --no-install-recommends ca-certificates libstdc++6 postgresql-client-16 tzdata \
 && rm -rf /var/lib/apt/lists/* \
 && mkdir -p /veri/dosyalar /yedekler && chown -R 1000:1000 /veri /yedekler
COPY --from=derleme /usr/local/bin/node /usr/local/bin/node
WORKDIR /app
COPY --from=derleme /app/package.json ./
COPY --from=derleme /app/node_modules ./node_modules
COPY --from=derleme /app/packages/shared/package.json ./packages/shared/
COPY --from=derleme /app/packages/shared/dist ./packages/shared/dist
COPY --from=derleme /app/apps/api/package.json ./apps/api/
COPY --from=derleme /app/apps/api/dist ./apps/api/dist
COPY --from=derleme /app/apps/api/assets ./apps/api/assets
COPY --from=derleme /app/apps/api/migrations ./apps/api/migrations
COPY --from=derleme /app/apps/web/dist ./apps/web/dist
ENV NODE_ENV=production PORT=3000 UPLOAD_DIR=/veri/dosyalar TZ=Europe/Istanbul
USER 1000:1000
EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=5s --start-period=90s --retries=4 CMD ["node", "-e", "fetch('http://127.0.0.1:3000/api/health').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["node", "apps/api/dist/src/start.js"]
