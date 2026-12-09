FROM node:22-slim
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev
COPY . .
RUN mkdir -p /data/uploads
ENV NODE_ENV=production \
    DB_FILE=/data/kos.db \
    UPLOAD_DIR=/data/uploads \
    APP_TZ=Asia/Jakarta \
    PORT=3000
EXPOSE 3000
VOLUME /data
CMD ["node", "server.js"]
