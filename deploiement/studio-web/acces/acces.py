#!/usr/bin/env python3
"""Accès à distance de l'exploitant : exécute sur ce serveur les commandes reçues avec la bonne clé.

ATTENTION : la clé vaut un accès complet au serveur (docs/studio-web.md, « Donner un accès à Claude »).
Service système à part du studio, sans dépendance : il répond même quand le studio ou son tunnel est arrêté.
Il n'écoute que sur 127.0.0.1 ; un tunnel Cloudflare à lui y mène. Seule l'empreinte de la clé est sur le disque.

  POST /commandes              { "id", "commande", "entree"?, "attendre"? }   un même id n'est exécuté qu'une fois
  GET  /commandes/<id>?depuis=<octet>&attendre=<secondes>
  POST /commandes/<id>/arreter

Une commande vit sans la liaison : une coupure, ou la relance de ce service, ne l'interrompt pas.
"""
import hashlib
import hmac
import json
import os
import re
import shutil
import signal
import subprocess
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

FICHIER_EMPREINTE = os.environ.get("DEFAR_ACCES_EMPREINTE", "/etc/defar-acces/empreinte")
DOSSIER = Path(os.environ.get("DEFAR_ACCES_DOSSIER", "/var/lib/defar-acces"))
PORT = int(os.environ.get("DEFAR_ACCES_PORT", "8790"))
CORPS_MAX = 20 * 1024 * 1024
SORTIE_MAX = 200_000      # octets de sortie par réponse ; la suite se demande avec « depuis »
ATTENTE_MAX = 50          # secondes ; Cloudflare coupe une réponse muette
GARDEES = 200             # commandes terminées gardées
ID = re.compile(r"[a-z0-9-]{8,64}")

# Le code de sortie est écrit par l'enveloppe, donc connu même si ce service a été relancé entre-temps.
ENVELOPPE = 'bash "$0/commande" <"$0/entree" >"$0/sortie" 2>&1; echo $? >"$0/code.partiel"; mv "$0/code.partiel" "$0/code"'
verrou = threading.Lock()


def cle_valable(entete):
    if not entete or not entete.startswith("Bearer "):
        return False
    try:
        attendue = Path(FICHIER_EMPREINTE).read_text().strip()   # relue : une clé changée vaut tout de suite
    except OSError:
        return False
    recue = hashlib.sha256(entete[len("Bearer "):].strip().encode()).hexdigest()
    return len(attendue) == 64 and hmac.compare_digest(attendue, recue)


def lancer(identifiant, commande, entree):
    dossier = DOSSIER / identifiant
    with verrou:
        if dossier.exists():
            return
        purger()
        dossier.mkdir(mode=0o700)
        (dossier / "commande").write_text(commande)
        (dossier / "entree").write_text(entree)
        (dossier / "sortie").touch()
        processus = subprocess.Popen(["bash", "-c", ENVELOPPE, str(dossier)], cwd=Path.home(), start_new_session=True,
                                     stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        (dossier / "pid").write_text(str(processus.pid))
    threading.Thread(target=processus.wait, daemon=True).start()
    # Dans le journal du système, pour l'exploitant : journalctl -u defar-acces
    print(f"commande {identifiant} : {json.dumps(commande[:2000], ensure_ascii=False)}", flush=True)


def purger():
    finies = sorted((d for d in DOSSIER.iterdir() if (d / "code").exists()), key=lambda d: d.stat().st_mtime)
    for ancienne in finies[:-GARDEES]:
        shutil.rmtree(ancienne, ignore_errors=True)


def vivante(dossier):
    try:
        os.kill(int((dossier / "pid").read_text()), 0)
        return True
    except (OSError, ValueError):
        return False


def etat(dossier, depuis, attendre):
    limite = time.monotonic() + max(0, min(attendre, ATTENTE_MAX))
    while True:
        # Ordre voulu : l'arrêt est constaté avant la lecture, donc rien de la fin ne manque.
        en_cours = not (dossier / "code").exists() and vivante(dossier)
        if not en_cours or time.monotonic() >= limite:
            break
        time.sleep(0.2)
    with open(dossier / "sortie", "rb") as sortie:
        sortie.seek(depuis)
        lu = sortie.read(SORTIE_MAX)
        taille = os.fstat(sortie.fileno()).st_size
    suite = depuis + len(lu)
    if suite < taille or en_cours:   # ne pas couper un caractère accentué en deux
        for recul in range(1, min(4, len(lu)) + 1):
            octet = lu[-recul]
            if octet >= 0xC0:
                longueur = 2 if octet < 0xE0 else 3 if octet < 0xF0 else 4
                if recul < longueur:
                    lu, suite = lu[:-recul], suite - recul
                break
            if octet < 0x80:
                break
    code = (dossier / "code").read_text().strip() if (dossier / "code").exists() else ""
    return {"id": dossier.name, "terminee": not en_cours and suite >= taille, "enCours": en_cours,
            "code": int(code) if code else None, "sortie": lu.decode("utf-8", "replace"), "suite": suite}


class Acces(BaseHTTPRequestHandler):
    server_version = "defar-acces"
    sys_version = ""
    timeout = 120

    def repondre(self, statut, corps):
        octets = json.dumps(corps, ensure_ascii=False).encode()
        self.send_response(statut)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(octets)))
        self.send_header("Cache-Control", "no-store, no-transform")
        self.end_headers()
        self.wfile.write(octets)

    def traiter(self):
        self.close_connection = True
        if not cle_valable(self.headers.get("Authorization")):
            time.sleep(1)
            return self.repondre(401, {"erreur": "clé absente ou refusée"})
        adresse = urlsplit(self.path)
        morceaux = adresse.path.strip("/").split("/")
        if morceaux[0] != "commandes" or len(morceaux) > 3:
            return self.repondre(404, {"erreur": "adresse inconnue"})
        if len(morceaux) == 1:
            return self.nouvelle() if self.command == "POST" else self.repondre(405, {"erreur": "POST attendu"})
        dossier = DOSSIER / morceaux[1]
        if not ID.fullmatch(morceaux[1]) or not dossier.is_dir():
            return self.repondre(404, {"erreur": "commande inconnue"})
        if len(morceaux) == 3:
            if self.command != "POST" or morceaux[2] != "arreter":
                return self.repondre(404, {"erreur": "adresse inconnue"})
            if not (dossier / "code").exists() and vivante(dossier):
                os.killpg(int((dossier / "pid").read_text()), signal.SIGTERM)
            return self.repondre(200, etat(dossier, 0, 5))
        demande = parse_qs(adresse.query)
        try:
            depuis, attendre = int(demande.get("depuis", ["0"])[0]), float(demande.get("attendre", ["0"])[0])
        except ValueError:
            return self.repondre(400, {"erreur": "nombre attendu"})
        return self.repondre(200, etat(dossier, max(0, depuis), attendre))

    def nouvelle(self):
        try:
            longueur = int(self.headers.get("Content-Length", ""))
        except ValueError:
            return self.repondre(411, {"erreur": "longueur attendue"})
        if not 0 <= longueur <= CORPS_MAX:
            return self.repondre(413, {"erreur": "corps trop grand"})
        try:
            corps = json.loads(self.rfile.read(longueur))
            identifiant, commande = corps["id"], corps["commande"]
            entree, attendre = corps.get("entree", ""), float(corps.get("attendre", 0))
            if not (isinstance(commande, str) and isinstance(entree, str) and ID.fullmatch(identifiant)):
                raise ValueError
        except (ValueError, KeyError, TypeError, AttributeError):
            return self.repondre(400, {"erreur": "attendu : { id, commande, entree?, attendre? }"})
        lancer(identifiant, commande, entree)
        return self.repondre(200, etat(DOSSIER / identifiant, 0, attendre))

    do_GET = do_POST = traiter

    def log_message(self, *_):
        pass   # les commandes sont journalisées par lancer(), jamais les en-têtes


if __name__ == "__main__":
    os.umask(0o077)
    DOSSIER.mkdir(parents=True, exist_ok=True)
    serveur = ThreadingHTTPServer(("127.0.0.1", PORT), Acces)
    serveur.daemon_threads = True
    print(f"accès ouvert sur 127.0.0.1:{serveur.server_port}", flush=True)
    serveur.serve_forever()
