# Üretim imajı (H9-1, #165). Kullanım: docker-compose.prod.yml ve docs/kurulum.md "Üretim kurulumu".
#
# 1. aşama: bağımlılıklar ve Prisma istemcisi. Tam Debian imajı kullanılır; Prisma burada
#    OpenSSL 3'ü görür ve çalışma imajıyla aynı motoru (debian-openssl-3.0.x) üretir.
FROM node:22-bookworm AS deps
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
COPY prisma ./prisma
COPY prisma.config.ts ./
# Geliştirme bağımlılıkları (jest, nodemon) imaja girmez. prisma CLI çalışma bağımlılığıdır:
# göçler aynı imajla uygulanır. DATABASE_URL yalnızca prisma.config.ts'in okuyabilmesi için
# geçici bir değerdir; imaja yazılmaz, generate veritabanına bağlanmaz.
RUN npm ci --omit=dev --no-audit --no-fund \
 && DATABASE_URL=postgresql://build:build@localhost:5432/build npx prisma generate \
 && npm cache clean --force

# 2. aşama: çalışma imajı. Kabuk ve paket yöneticisi yoktur, root olmayan kullanıcıyla çalışır.
FROM gcr.io/distroless/nodejs22-debian12:nonroot
WORKDIR /app
ENV NODE_ENV=production
COPY --from=deps --chown=nonroot:nonroot /app/node_modules ./node_modules
COPY --chown=nonroot:nonroot package.json prisma.config.ts ./
COPY --chown=nonroot:nonroot prisma ./prisma
COPY --chown=nonroot:nonroot src ./src
COPY --chown=nonroot:nonroot scripts ./scripts
USER nonroot
EXPOSE 3000
# Giriş noktası node'dur; komut yalnızca betik yolunu verir.
CMD ["src/index.js"]
