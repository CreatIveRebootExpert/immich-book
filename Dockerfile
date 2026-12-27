FROM node:24-bookworm-slim AS base
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*

FROM base AS build
ENV PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1
COPY package.json package-lock.json ./
COPY prisma ./prisma
RUN npm ci --no-audit --no-fund && npx prisma generate
COPY . .
RUN npm run build

FROM base AS cli
# Eigene, kleine Installation nur für Migrationen
WORKDIR /cli
COPY package.json /tmp/package.json
RUN V=$(node -p "require('/tmp/package.json').dependencies['prisma']||require('/tmp/package.json').devDependencies['prisma']") && npm init -y >/dev/null && npm i --no-audit --no-fund "prisma@$V"

FROM base AS run
ENV NODE_ENV=production PORT=3100 HOSTNAME=0.0.0.0 DATA_DIR=/data DATABASE_URL=file:/data/immich-book.db PLAYWRIGHT_BROWSERS_PATH=/ms-playwright
RUN apt-get update && apt-get install -y --no-install-recommends ghostscript tini && rm -rf /var/lib/apt/lists/*
COPY --from=build /app/node_modules/playwright-core /tmp/playwright-core
RUN node /tmp/playwright-core/cli.js install --with-deps --only-shell chromium && rm -rf /tmp/playwright-core /var/lib/apt/lists/*
COPY --from=cli /cli/node_modules /cli/node_modules
COPY --from=build /app/.next/standalone ./
COPY --from=build /app/.next/static ./.next/static
COPY --from=build /app/public ./public
COPY --from=build /app/prisma ./prisma
RUN mkdir -p /data && chown node:node /data
USER node
VOLUME /data
EXPOSE 3100
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s CMD node -e "fetch('http://127.0.0.1:3100/login').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
ENTRYPOINT ["tini", "--"]
CMD ["sh", "-c", "node /cli/node_modules/prisma/build/index.js migrate deploy --schema prisma/schema.prisma && exec node server.js"]
