# Image du Studio Web (docs/studio-web.md, « Installer sur un serveur »). Contexte : la racine du dépôt.
#   docker compose --project-directory deploiement/studio-web build
ARG DEFAR_IMAGE_NODE=node:22-bookworm-slim

# Interface des applications, servie par « Essayer ».
FROM ${DEFAR_IMAGE_NODE} AS client
WORKDIR /client
COPY clients/web/package.json clients/web/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY clients/web/ ./
# Les types sont vérifiés par l'intégration continue, avec les tests que cette image n'emporte pas.
RUN npx vite build

# Client du studio (docs/refonte-studio-defar.md, section 7.1), avec les modules qu'il partage avec le serveur.
FROM ${DEFAR_IMAGE_NODE} AS studio
WORKDIR /depot/clients/studio
COPY clients/studio/package.json clients/studio/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY clients/studio/ ./
COPY src/ /depot/src/
RUN npx vite build

FROM ${DEFAR_IMAGE_NODE}
# Git fait les versions des projets (src/studio-web/revisions.js).
RUN command -v git >/dev/null || (apt-get update && apt-get install -y --no-install-recommends git && rm -rf /var/lib/apt/lists/*)
WORKDIR /defar
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund && npm cache clean --force
COPY bin/ bin/
COPY src/ src/
COPY schemas/ schemas/
COPY examples/catalogue/ examples/catalogue/
# Documentation et exemples que lit une IA (outil reference_lire, src/assistant/outils.js).
COPY docs/ docs/
COPY examples/gestion-salles/ examples/gestion-salles/
COPY examples/suivi-achats/ examples/suivi-achats/
COPY examples/epreuve-primitives/ examples/epreuve-primitives/
COPY examples/epreuve-cloisonnement/ examples/epreuve-cloisonnement/
COPY --from=client /client/dist/ clients/web/dist/
COPY --from=studio /depot/clients/studio/dist/ clients/studio/dist/
# Thèmes d'organisation proposés par la page « Application » ; aucun n'est imposé (docs/conception-themes-organisation.md).
COPY deploiement/studio-web/themes.json themes.json
# Composants d'écran, à la version du registre (src/wf-registre.json) : le studio n'appelle aucun CDN.
COPY deploiement/studio-web/wf.mjs /tmp/wf.mjs
RUN node /tmp/wf.mjs wf/lib 0.11.1 \
  5dbc3fdadb8414bcff71a603675d0dd1c9b4b5118a763fd9a63930159d3d8784 \
  b487f511b1c7119f396810a51f4ff626b8dd6d0860276d665e454bac8f3394cc
# Le dépôt peut avoir été mis à jour sous un umask strict : le studio, qui n'est pas root, doit lire tous ces fichiers.
RUN chmod -R a+rX bin src schemas docs examples clients wf themes.json && mkdir /donnees /fabrique && chown node:node /donnees /fabrique && chmod 700 /donnees /fabrique
ENV NODE_ENV=production DEFAR_STUDIO_DONNEES=/donnees DEFAR_STUDIO_HOTE=0.0.0.0 DEFAR_STUDIO_CATALOGUE=/defar/examples/catalogue DEFAR_WF=/defar/wf DEFAR_THEMES=/defar/themes.json
USER node
EXPOSE 8780 8781
HEALTHCHECK --interval=10s --timeout=5s --start-period=20s --retries=6 CMD ["node", "-e", "fetch('http://127.0.0.1:8780/sante').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["node", "bin/studio-web.js"]
