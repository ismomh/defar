# Image de l'application {{nom}} : construire d'abord avec « mvn package » (le socle defar doit être
# dans le dépôt Maven local), puis « docker build -t {{artifactId}}:{{version}} . ».
{{^war}}
FROM eclipse-temurin:21-jre
RUN groupadd --system defar && useradd --system --gid defar --home-dir /app defar \
    && mkdir /fichiers && chown defar:defar /fichiers
WORKDIR /app
COPY target/{{artifactId}}.jar application.jar
USER defar
EXPOSE 8080 8081
ENTRYPOINT ["java", "-XX:MaxRAMPercentage=75", "-jar", "/app/application.jar"]
{{/war}}
{{#war}}
FROM tomcat:11-jre21
RUN rm -rf /usr/local/tomcat/webapps/* && groupadd --system defar && useradd --system --gid defar defar \
    && mkdir /fichiers && chown -R defar:defar /usr/local/tomcat /fichiers
COPY --chown=defar:defar target/{{artifactId}}.war /usr/local/tomcat/webapps/ROOT.war
USER defar
# Tomcat écoute sur 8080 ; le port de gestion (8081) est ouvert par l'application elle-même.
EXPOSE 8080 8081
{{/war}}
