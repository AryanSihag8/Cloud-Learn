FROM node:24-bookworm-slim AS frontend
WORKDIR /build/client
COPY Client/package.json Client/package-lock.json ./
RUN npm ci --legacy-peer-deps --ignore-scripts --no-audit --no-fund
COPY Client/public ./public
COPY Client/src ./src
COPY Client/scripts ./scripts
ARG REACT_APP_YOUTUBE_API_KEY
ARG REACT_APP_VAPID_PUBLIC_KEY
ENV GENERATE_SOURCEMAP=false
RUN NODE_OPTIONS=--max-old-space-size=1024 npm run build

FROM node:24-bookworm-slim AS api
WORKDIR /opt/cloudlearn/Server
COPY Server/package.json Server/package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund && npm cache clean --force
COPY --chown=node:node Server/index.js ./index.js
COPY --chown=node:node Server/config ./config
COPY --chown=node:node Server/controller ./controller
COPY --chown=node:node Server/helper ./helper
COPY --chown=node:node Server/middleware ./middleware
COPY --chown=node:node Server/models ./models
COPY --chown=node:node Server/routes ./routes
COPY --from=frontend --chown=node:node /build/client/build ../Client/build
ENV NODE_ENV=production HOST=0.0.0.0 PORT=4000 NODE_OPTIONS=--max-old-space-size=512
EXPOSE 4000
USER node
CMD ["node", "index.js"]
