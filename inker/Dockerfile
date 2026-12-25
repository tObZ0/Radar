FROM node:22-alpine
WORKDIR /app
COPY index.html ./
COPY api ./api
ENV HOST=0.0.0.0 PORT=8080 NODE_ENV=production
USER node
EXPOSE 8080
CMD ["node", "api/hookit.mjs"]
