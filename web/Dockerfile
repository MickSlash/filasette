# Sito Filasette. VITE_SITE_ORIGIN finisce nel codice in fase di build: cambiandolo va ricostruita l'immagine.
FROM node:20-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
ARG VITE_SITE_ORIGIN=http://localhost:3000
ENV VITE_SITE_ORIGIN=$VITE_SITE_ORIGIN
RUN npm run build

FROM node:20-slim
WORKDIR /app
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3000
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY --from=build /app/build ./build
USER node
EXPOSE 3000
CMD ["npm", "start"]
