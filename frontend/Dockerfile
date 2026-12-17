# --- build stage -----------------------------------------------------------
FROM node:lts-alpine AS build
WORKDIR /app

COPY package*.json ./
RUN npm ci

COPY . .

# Baked into the built JS bundle at build time (Vite env vars are static).
# Leave empty (the default set in docker-compose.yml) to call the Django API
# through nginx's same-origin /api/ proxy defined below.
ARG VITE_API_BASE_URL=""
ARG VITE_SPARQL_ENDPOINT_URL="https://sparql.southgreen.fr/sparql/"
ARG VITE_FACETED_URL="https://sparql.southgreen.fr/fct/"
ARG VITE_REL_FINDER_URL="http://rf.southgreen.fr/"
ENV VITE_API_BASE_URL=${VITE_API_BASE_URL} \
    VITE_SPARQL_ENDPOINT_URL=${VITE_SPARQL_ENDPOINT_URL} \
    VITE_FACETED_URL=${VITE_FACETED_URL} \
    VITE_REL_FINDER_URL=${VITE_REL_FINDER_URL}

RUN npm run build-only

# --- production stage -------------------------------------------------------
FROM nginx:1.27-alpine

LABEL org.opencontainers.image.source=https://github.com/SouthGreenPlatform/agrold-new-frontend
LABEL org.opencontainers.image.description="Vue version of AgroLD"
LABEL org.opencontainers.image.version=3.0.0
LABEL org.opencontainers.image.authors="Bill Gates Happi Happi, PhD"
LABEL org.opencontainers.image.licenses=MIT

COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html

EXPOSE 3000

CMD ["nginx", "-g", "daemon off;"]
