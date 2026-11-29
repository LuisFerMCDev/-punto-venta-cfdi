# Imagen para tomar capturas de la app con Chromium (sin instalar nada en el sistema)
FROM node:20-alpine
RUN apk add --no-cache chromium ttf-freefont font-noto
WORKDIR /s
RUN npm init -y >/dev/null && npm install puppeteer-core@23.6.0 --silent
ENV CHROME=/usr/bin/chromium-browser
