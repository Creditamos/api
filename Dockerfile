# API Creditamos (NestJS + Bun)
#
# Contexto de build: ./backend/api (definido no docker-compose).
# A dependência privada @creditamos/atlas (git+ssh) não pode ser clonada dentro
# do build do Docker, então o node_modules resolvido no host é copiado como está.
# Pré-requisito: `bun install` em backend/api antes de gerar a imagem.

FROM oven/bun:1.4-alpine AS build
WORKDIR /app
COPY . .
# O transform de decorators nativo do Bun quebra NestJS (defineMetadata crash).
# Compilamos com tsc (mesma versão do package.json); o bunx baixa o binário
# nativo da plataforma do container (sem mexer no lockfile / atlás git+ssh).
RUN bunx tsc@7.0.2 -p tsconfig.json

FROM oven/bun:1.4-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app/dist ./dist
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/package.json ./package.json
COPY --from=build /app/atlas.config.ts ./atlas.config.ts
COPY --from=build /app/tsconfig.json ./tsconfig.json
COPY --from=build /app/migrations ./migrations
COPY --from=build /app/database ./database
# seeders importam entidades e config a partir de src/
COPY --from=build /app/src ./src
EXPOSE 3001
CMD ["sh", "-c", "bun run migrate && bun run start:prod"]
