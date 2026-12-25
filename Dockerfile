# The multiplayer server (docs/server.md). DigitalOcean App Platform
# builds this from main (.do/app.yaml). The game's page is not in it: GitHub Pages
# serves that.
FROM node:24-bookworm-slim AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

# The Florida map the world is on, made from its source just as the page's build
# makes it, so that the two are the same.
FROM deps AS map
COPY src src
COPY scripts scripts
RUN node scripts/build-i4.mjs

FROM node:24-bookworm-slim
WORKDIR /app
# A layer of their own, which changes only with the lockfile.
COPY --from=deps /app/node_modules node_modules
COPY --from=map /app/public/maps public/maps
COPY package.json ./
COPY src src
COPY server server
# Only for a world kept in a file. Mount something here, or it goes with the container.
RUN mkdir /data && chown node:node /data
ENV NODE_ENV=production PORT=8080 HOMESHIP_WORLD=/data/world.json
USER node
EXPOSE 8080
# Node itself, not npm, so that it is asked to stop and can save. The limit keeps
# the map's roads and buildings within the half gigabyte of the smallest server.
CMD ["node", "--max-old-space-size=224", "server/main.ts"]
