FROM node:22-bookworm-slim AS web-build
WORKDIR /build/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/index.html frontend/vite.config.js ./
COPY frontend/src ./src
COPY frontend/public ./public
RUN npm run build

FROM eclipse-temurin:21-jdk-noble AS app-build
WORKDIR /build/backend
COPY backend/mvnw backend/pom.xml ./
COPY backend/.mvn ./.mvn
RUN sh ./mvnw -B -Pdistribution dependency:go-offline
COPY backend/src/main ./src/main
COPY --from=web-build /build/frontend/dist /build/frontend/dist
RUN sh ./mvnw -B -Pdistribution -DskipTests package

FROM eclipse-temurin:21-jre-noble
RUN apt-get update && apt-get install -y --no-install-recommends espeak-ng fontconfig fonts-dejavu-core util-linux \
    && rm -rf /var/lib/apt/lists/* \
    && groupadd --gid 10001 meyu && useradd --uid 10001 --gid 10001 --create-home meyu \
    && install -d -m 0750 -o meyu -g meyu /var/data
WORKDIR /app
COPY --from=app-build /build/backend/target/little-english-quest-1.0.0.jar /app/meyu.jar
COPY hosting/start-render.sh /app/start-render.sh
# Java takes only a quarter of the memory by default: 128 MB of heap on a 512 MB instance.
ENV SPRING_PROFILES_ACTIVE=production QUEST_DATA_DIR=/var/data QUEST_HEAP_PERCENT=45
EXPOSE 10000
ENTRYPOINT ["sh", "/app/start-render.sh"]
