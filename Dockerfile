# API Creditamos (NestJS + Bun)
#
# Contexto de build: raiz do monorepo (dockerfile backend/api/Dockerfile).
# Copiamos as dependências do workspace para que o `bun install` possa rodar
# de forma independente dentro do Docker.

FROM oven/bun:1.4-alpine AS build
WORKDIR /app

# Copia pacotes necessários para o workspace
COPY backend/packages ./backend/packages
COPY frontend/packages/config/typescript ./frontend/packages/config/typescript

# Copia os manifestos da API e a pasta biome do workspace
COPY backend/api/package.json backend/api/bun.lock ./backend/api/
COPY backend/api/biome ./backend/api/biome

WORKDIR /app/backend/api
RUN bun install --frozen-lockfile

# Copia o restante da API
COPY backend/api ./
RUN bun run build

FROM oven/bun:1.4-alpine AS runtime
WORKDIR /app/backend/api
ENV NODE_ENV=production

COPY --from=build /app/frontend/packages /app/frontend/packages
COPY --from=build /app/backend/packages /app/backend/packages
COPY --from=build /app/backend/api/dist ./dist
COPY --from=build /app/backend/api/node_modules ./node_modules
COPY --from=build /app/backend/api/package.json ./package.json
COPY --from=build /app/backend/api/atlas.config.ts ./atlas.config.ts
COPY --from=build /app/backend/api/tsconfig.json ./tsconfig.json
COPY --from=build /app/backend/api/migrations ./migrations
COPY --from=build /app/backend/api/seeders ./seeders
COPY --from=build /app/backend/api/src ./src

EXPOSE 3001
CMD ["sh", "-c", "bun run migrate && bun run start:prod"]
