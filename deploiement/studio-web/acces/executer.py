#!/usr/bin/env python3
"""Exécute une commande sur le serveur par son adresse d'accès (acces.py) et rend sa sortie et son code.

  DEFAR_ACCES=https://<nom de l'accès> python3 executer.py '<commande>'
  … | DEFAR_ACCES=… python3 executer.py -        la commande est lue sur l'entrée

Dans une session Claude, aucune clé n'est à fournir : le réseau l'ajoute à la requête. Ailleurs, DEFAR_ACCES_CLE.
Interrompre ce programme n'arrête pas la commande du serveur.
"""
import json
import os
import sys
import time
import urllib.error
import urllib.request
import uuid

adresse = os.environ.get("DEFAR_ACCES", "").rstrip("/")
if not adresse or len(sys.argv) != 2:
    sys.exit(__doc__)
commande = sys.stdin.read() if sys.argv[1] == "-" else sys.argv[1]
identifiant = uuid.uuid4().hex


def appeler(chemin, corps=None):
    entetes = {"User-Agent": "defar-acces", "Content-Type": "application/json"}
    if os.environ.get("DEFAR_ACCES_CLE"):
        entetes["Authorization"] = "Bearer " + os.environ["DEFAR_ACCES_CLE"]
    donnees = json.dumps(corps).encode() if corps is not None else None
    for essai in range(6):   # rejouable sans danger : le serveur n'exécute un même id qu'une fois
        try:
            requete = urllib.request.Request(adresse + chemin, donnees, entetes)
            with urllib.request.urlopen(requete, timeout=90) as reponse:
                return json.load(reponse)
        except urllib.error.HTTPError as erreur:
            if erreur.code < 500 or essai == 5:
                sys.exit(f"[accès] HTTP {erreur.code} : {erreur.read(500).decode('utf-8', 'replace')}")
        except (OSError, ValueError) as erreur:
            if essai == 5:
                sys.exit(f"[accès] serveur injoignable : {erreur}")
        time.sleep(2 ** essai)


reponse = appeler("/commandes", {"id": identifiant, "commande": commande, "attendre": 20})
print(f"[accès] commande {identifiant}", file=sys.stderr)
while True:
    sys.stdout.write(reponse["sortie"])
    sys.stdout.flush()
    if reponse["terminee"]:
        break
    reponse = appeler(f"/commandes/{identifiant}?depuis={reponse['suite']}&attendre=25")
if reponse["code"] is None:
    sys.exit("[accès] commande interrompue sur le serveur, sans code de sortie")
sys.exit(reponse["code"])
