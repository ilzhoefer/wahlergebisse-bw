FROM oven/bun:1 AS build
WORKDIR /app

COPY package.json bun.lock ./
RUN bun install --frozen-lockfile

COPY . .
# The version and commit the app shows, see version.ts; .git is not in the build context.
ARG APP_VERSION
ARG GIT_SHA
RUN APP_VERSION=$APP_VERSION GIT_SHA=$GIT_SHA bun run build

# Vite/Rollup doesn't bundle every server dependency into build/ (rumble in particular loads its wasm
# engine from its own package folder) — the runtime image needs a real node_modules,
# installed separately here so it only contains production dependencies, not the build stage's devDeps.
FROM oven/bun:1 AS prod-deps
WORKDIR /app
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile --production

FROM oven/bun:1-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production

COPY --from=build /app/build ./build
COPY --from=build /app/package.json ./package.json
# Applied by the app on startup, see src/hooks.server.ts.
COPY --from=build /app/drizzle ./drizzle
COPY --from=prod-deps /app/node_modules ./node_modules

# The image's unprivileged user instead of root: a compromised app can't modify its own image.
USER bun
EXPOSE 3000
# /healthz checks the database too, so Docker/Dokploy see a hung app or lost DB connection.
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
	CMD bun -e "fetch('http://127.0.0.1:' + (process.env.PORT ?? 3000) + '/healthz').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"
CMD ["bun", "./build/index.js"]
