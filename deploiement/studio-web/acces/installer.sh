#!/bin/bash
# Donne à Claude un accès COMPLET à ce serveur, par une adresse HTTPS et une clé (docs/studio-web.md, « Donner un accès à
# Claude »). À lancer sur le serveur, par son exploitant, dans son propre terminal : la clé n'est montrée qu'une fois.
#   ./installer.sh                 installe ou met à jour ; demande le jeton du tunnel la première fois, puis montre la clé
#   ./installer.sh --nouvelle-cle  remplace la clé : l'ancienne est refusée aussitôt
#   ./installer.sh --couper        ferme l'accès et efface la clé et le jeton
set -euo pipefail
cd "$(dirname "$0")"
[ "$(id -u)" -ne 0 ] || { echo "À lancer avec votre compte habituel, pas avec sudo." >&2; exit 2; }
compte=$(id -un)
reglages=/etc/defar-acces
action=${1:-}
case "$action" in ''|--nouvelle-cle|--couper) ;; *) sed -n '2,6p' "$0"; exit 2 ;; esac

montrer_nouvelle_cle() {
  local cle
  cle=$(openssl rand -hex 32)
  printf '%s' "$cle" | sha256sum | cut -d' ' -f1 | sudo tee "$reglages/empreinte.partiel" >/dev/null
  sudo chown "root:$(id -gn)" "$reglages/empreinte.partiel"
  sudo chmod 640 "$reglages/empreinte.partiel"
  sudo mv "$reglages/empreinte.partiel" "$reglages/empreinte"
  printf '\nVotre clé, montrée une seule fois. À coller dans les réglages de Claude, jamais dans un message :\n\n%s\n\n' "$cle"
}

if [ "$action" = --couper ]; then
  sudo systemctl disable --now defar-acces 2>/dev/null || true
  sudo docker rm -f defar-acces-tunnel >/dev/null 2>&1 || true
  sudo rm -rf "$reglages"
  echo "Accès fermé. Une commande déjà lancée va à son terme. Pensez à supprimer le tunnel chez Cloudflare."
  exit 0
fi

if [ "$action" = --nouvelle-cle ]; then
  sudo test -d "$reglages" || { echo "L'accès n'est pas installé." >&2; exit 1; }
  montrer_nouvelle_cle
  exit 0
fi

command -v python3 >/dev/null || { echo "python3 est nécessaire." >&2; exit 1; }
sudo install -d -m 755 "$reglages" /opt/defar-acces
if ! sudo test -s "$reglages/tunnel.env"; then
  read -rsp "Jeton du tunnel de l'accès (rien ne s'affiche en collant), puis Entrée : " colle; echo
  # Cloudflare donne une commande entière : seul le jeton en est gardé.
  jeton=$(grep -oE 'eyJ[A-Za-z0-9_=+/-]{40,}' <<<"$colle" | head -1) || { echo "Aucun jeton reconnu." >&2; exit 1; }
  nouveau=oui
  sudo install -m 600 /dev/null "$reglages/tunnel.env"
  printf 'TUNNEL_TOKEN=%s\n' "$jeton" | sudo tee "$reglages/tunnel.env" >/dev/null
fi

sudo install -m 755 acces.py /opt/defar-acces/acces.py
# KillMode=process : relancer le service n'arrête pas une commande en cours, dont celle qui le relance.
sudo tee /etc/systemd/system/defar-acces.service >/dev/null <<UNITE
[Unit]
Description=Accès à distance de l'exploitant (defar)
After=network.target

[Service]
User=$compte
ExecStart=/usr/bin/python3 -I /opt/defar-acces/acces.py
StateDirectory=defar-acces
StateDirectoryMode=0700
KillMode=process
Restart=always
RestartSec=3

[Install]
WantedBy=multi-user.target
UNITE
sudo systemctl daemon-reload
sudo systemctl enable defar-acces >/dev/null 2>&1
sudo systemctl restart defar-acces

# Un tunnel à part de celui du studio : relancer ou casser le studio ne coupe pas l'accès.
sudo docker pull -q "${DEFAR_IMAGE_TUNNEL:-cloudflare/cloudflared:latest}" >/dev/null
sudo docker rm -f defar-acces-tunnel >/dev/null 2>&1 || true
sudo docker run -d --name defar-acces-tunnel --network host --restart unless-stopped --env-file "$reglages/tunnel.env" \
  -e TUNNEL_METRICS=127.0.0.1:20242 --read-only --cap-drop ALL --security-opt no-new-privileges:true \
  --log-opt max-size=10m --log-opt max-file=3 \
  "${DEFAR_IMAGE_TUNNEL:-cloudflare/cloudflared:latest}" tunnel --no-autoupdate run >/dev/null
printf 'Liaison avec Cloudflare'
for _ in $(seq 30); do
  if sudo docker exec defar-acces-tunnel cloudflared tunnel --metrics 127.0.0.1:20242 ready >/dev/null 2>&1; then pret=oui; break; fi
  printf .; sleep 2
done
echo
if [ -z "${pret:-}" ]; then
  sudo docker logs --tail 5 defar-acces-tunnel >&2 || true
  # Un jeton qui a déjà servi est gardé : Cloudflare peut être indisponible un moment.
  if [ -n "${nouveau:-}" ]; then sudo rm -f "$reglages/tunnel.env"; echo "Jeton faux ? Relancez cette commande, il sera redemandé." >&2; fi
  echo "Le tunnel ne joint pas Cloudflare." >&2
  exit 1
fi
systemctl is-active --quiet defar-acces || { echo "Le service ne démarre pas : journalctl -u defar-acces" >&2; exit 1; }
sudo -n true 2>/dev/null || echo "À savoir : sudo demande un mot de passe à $compte, Claude n'aura donc que les droits de ce compte."
if sudo test -s "$reglages/empreinte"; then echo "Accès à jour ; la clé ne change pas."; else montrer_nouvelle_cle; fi
