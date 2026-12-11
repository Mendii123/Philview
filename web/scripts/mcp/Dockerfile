FROM node:20-alpine

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --omit=dev

COPY scripts/mcp/firebase-mcp-server.js ./scripts/mcp/firebase-mcp-server.js

ENV NODE_ENV=production
ENV MCP_HOST=0.0.0.0
ENV MCP_FIREBASE_PORT=3335

EXPOSE 3335

CMD ["node", "scripts/mcp/firebase-mcp-server.js"]
