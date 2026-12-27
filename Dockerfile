FROM apify/actor-node:22 AS builder

COPY package*.json ./

RUN npm --quiet set progress=false \
    && npm install --include=dev --audit=false --fund=false \
    && echo "Node.js version:" \
    && node --version \
    && echo "NPM version:" \
    && npm --version

COPY . ./

RUN npm run build

FROM apify/actor-node:22

COPY package*.json ./

RUN npm --quiet set progress=false \
    && npm install --omit=dev --audit=false --fund=false

COPY --from=builder /usr/src/app/dist ./dist
COPY --from=builder /usr/src/app/.actor ./.actor
COPY --from=builder /usr/src/app/package.json ./
COPY --from=builder /usr/src/app/README.md ./

USER myuser
CMD npm start
