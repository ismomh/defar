# Image de l'application {{nom}} : « docker build -t {{nom}}:{{version}} . » dans ce dossier. Il se suffit : le socle
# defar est dans paquets/ (nuget.config), les autres paquets viennent de nuget.org.
FROM mcr.microsoft.com/dotnet/sdk:10.0 AS construction
WORKDIR /source
COPY . .
RUN dotnet publish {{assemblage}}.csproj -c Release -o /publication

FROM mcr.microsoft.com/dotnet/aspnet:10.0
RUN mkdir /fichiers && chown app:app /fichiers
WORKDIR /app
COPY --from=construction /publication .
USER app
ENV ASPNETCORE_HTTP_PORTS=8080
EXPOSE 8080
ENTRYPOINT ["dotnet", "{{assemblage}}.dll"]
