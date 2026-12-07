# Une seule image pour le site (web) et la collecte : dépendances complètes (tsx pour les scripts) + site construit.
FROM node:24-bookworm-slim
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build \
 && mkdir -p /data/geo \
 && chown -R node:node /data /app/.next
ENV NODE_ENV=production
USER node
EXPOSE 3000
# Applique les migrations de la base, puis démarre le site.
CMD ["sh", "-c", "npx tsx scripts/migrer.ts && exec npx next start -p 3000 -H 0.0.0.0"]
