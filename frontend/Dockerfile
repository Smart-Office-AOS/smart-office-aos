# Üretim imajı (H9-1, #165): derlenmiş arayüz nginx ile sunulur; /api istekleri aynı
# adresten backend'e aktarılır (frontend/nginx.conf). Kullanım: docker-compose.prod.yml.
FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
# Vite VITE_* değişkenlerini derlemeye gömer. Üretimde sahte (mock) mod kapalıdır ve kiosk
# anahtarı imaja yazılmaz; kiosk ilk açılışta anahtarı sorar.
ENV VITE_USE_MOCK=false \
    VITE_KIOSK_KEY=
RUN npm run build

FROM nginx:1.29-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80
