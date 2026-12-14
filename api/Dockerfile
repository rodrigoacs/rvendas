FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY migrations ./migrations
COPY scripts ./scripts
COPY src ./src
USER node
EXPOSE 3000
# Aplica as migrations pendentes antes de subir.
CMD ["sh", "-c", "node scripts/migrate.js && node src/server.js"]
