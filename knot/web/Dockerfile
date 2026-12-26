FROM node:22-alpine AS build
WORKDIR /site
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts
COPY . .
# Set these once the contracts are deployed. While they are empty, the site says so.
ARG VITE_CHAIN_ID=57073
ARG VITE_RPC_URL=
ARG VITE_FACTORY=
ARG VITE_ROUTER=
ARG VITE_LENS=
RUN npm run build

FROM nginx:1.29-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /site/dist /usr/share/nginx/html
