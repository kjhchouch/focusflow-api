FROM node:22-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends openssl && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package.json package-lock.json ./
COPY backend/package.json backend/package.json
RUN npm ci --workspace=backend --include=dev
COPY backend/prisma backend/prisma
COPY backend/src backend/src
COPY backend/tsconfig.json backend/tsconfig.json
RUN npm run build --workspace=backend
ENV NODE_ENV=production
USER node
CMD ["sh","-c","npm run db:deploy --workspace=backend && exec node backend/dist/index.js"]

