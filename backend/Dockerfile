FROM node:22-slim

WORKDIR /app

COPY package.json package-lock.json* ./
RUN if [ -f package-lock.json ]; then npm ci; else npm install; fi

COPY tsconfig.json ./
COPY src ./src
COPY outputs ./outputs

RUN npm run build

EXPOSE 8000

CMD ["sh", "-ec", "npm run migrate && npm run seed:catalog && node dist/server.js"]
