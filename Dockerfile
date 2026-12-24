# The multiplayer server (docs/server.md). GitHub Actions builds this and pushes it
# to DigitalOcean's container registry (.github/workflows/server-image.yml). The
# game's page is not in it: GitHub Pages serves that.
FROM node:24-bookworm-slim AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

FROM node:24-bookworm-slim
WORKDIR /app
# A layer of their own, which changes only with the lockfile.
COPY --from=deps /app/node_modules node_modules
COPY package.json ./
COPY src src
COPY server server
# Only for a world kept in a file. Mount something here, or it goes with the container.
RUN mkdir /data && chown node:node /data
ENV NODE_ENV=production PORT=8080 HOMESHIP_WORLD=/data/world.json
USER node
EXPOSE 8080
# Node itself, not npm, so that it is asked to stop and can save.
CMD ["node", "server/main.ts"]
