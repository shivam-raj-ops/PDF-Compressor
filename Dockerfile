FROM node:22-slim

# Install free open-source PDF optimization binaries (Ghostscript + QPDF)
RUN apt-get update && apt-get install -y --no-install-recommends \
    ghostscript \
    qpdf \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Copy root & package manifests
COPY package*.json ./
COPY server/package*.json ./server/
COPY client/package*.json ./client/

RUN npm install --prefix server && npm install --prefix client

COPY server ./server
COPY client ./client

RUN npm run build --prefix client && npm run build --prefix server

ENV NODE_ENV=production
ENV PORT=5000
EXPOSE 5000

CMD ["npm", "run", "start", "--prefix", "server"]
