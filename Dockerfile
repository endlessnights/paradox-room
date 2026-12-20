# Paradox Room with group sessions: the museum and the group server in one small image.
# The museum itself is static; the server only passes small events between visitors.
FROM node:22-alpine AS museum
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
# same-origin: the page talks to the server that serves it. Set a URL to point at another group server, or empty for a client-only build.
ARG VITE_GROUP_SERVER=same-origin
ARG VITE_STATS=on
ENV VITE_GROUP_SERVER=$VITE_GROUP_SERVER VITE_STATS=$VITE_STATS
RUN npx vite build

FROM node:22-alpine
WORKDIR /srv
ENV NODE_ENV=production PORT=8787 DATA_DIR=/data STATIC_DIR=/srv/site
COPY server/package.json server/package-lock.json ./server/
RUN cd server && npm ci --omit=dev --no-audit --no-fund
COPY server ./server
COPY shared ./shared
COPY --from=museum /app/dist ./site
RUN mkdir -p /data && chown node:node /data
USER node
VOLUME /data
EXPOSE 8787
HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO- http://127.0.0.1:8787/api/health || exit 1
CMD ["node", "server/index.ts"]
