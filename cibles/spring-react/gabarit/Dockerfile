# Image de l'application {{nom}} avec un démon Docker : construire d'abord avec « mvn package » (le socle
# defar doit être dans le dépôt Maven local), puis « docker build -t {{artifactId}}:{{version}} . ».
{{^war}}# Sans démon Docker, l'image OCI est produite par Jib (« mvn package jib:buildTar », voir pom.xml et README.md) :
# même base, même utilisateur (10001, groupe 0), mêmes ports ; les couches sont rangées autrement (/app/libs…).
{{/war}}{{^war}}
FROM eclipse-temurin:21-jre
RUN mkdir /fichiers && chgrp 0 /fichiers && chmod 770 /fichiers
WORKDIR /app
COPY target/{{artifactId}}.jar application.jar
USER 10001:0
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
