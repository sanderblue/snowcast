# One image for the whole app: the Nest API serves /api/* and the web app's static export.
FROM node:22-slim AS build
RUN npm install -g pnpm@12.14.0
WORKDIR /src
COPY . .
RUN pnpm install --frozen-lockfile
RUN pnpm build && pnpm --filter api deploy --prod /app/api

FROM node:22-slim
ENV NODE_ENV=production PORT=3000
WORKDIR /app
# Same layout as the repo (api/dist next to web/out), so the API finds the web build without configuration.
COPY --from=build /app/api ./api
COPY --from=build /src/apps/web/out ./web/out
USER node
EXPOSE 3000
HEALTHCHECK CMD node -e "fetch('http://127.0.0.1:'+process.env.PORT+'/api/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
CMD ["node", "api/dist/main.js"]
