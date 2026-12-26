// Fabrication et téléchargement d'une application (docs/conception-telechargement.md, DA-38) : la passerelle confie une
// version publiée à la fabrique (fabrique.js), suit son travail, et garde ce qu'elle rend. Échanges : file-fabrique.js.
//
// Ce que le studio sait d'un projet est dans <donnees>/studio/fabrications/<projet>.json, sauvegardé avec lui :
//   { demande, resultat, enService } ; le fichier à télécharger, lui, reste dans le dossier partagé. Perdu, il se refabrique,
// sauf celui d'une version en service, que l'exploitant garde. Une fabrication remplace la précédente, jamais celle en service.
import { randomBytes } from 'node:crypto';
import { cpSync, existsSync, lstatSync, mkdirSync, readdirSync, renameSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { copierSansCaches, transaction } from '../ecriture.js';
import { migrationsDe, versionEnService, versionsArchivees } from '../mise-a-jour/versions.js';
import { verifications } from '../studio/bon.js';
import { PHRASES_DE_LIVRAISON } from './droits.js';
import { DOSSIERS, dossierDe, ecrireJson, ID, lireJson, NOM_DU_FICHIER, SILENCE } from './file-fabrique.js';
import { Refus } from './registre.js';

const VIDE = { demande: null, resultat: null, enService: null };
const VERSION = /^\d{1,6}\.\d{1,6}\.\d{1,6}$/;
const ECHECS_GARDES = 10;
const personneDe = ({ id, nom }) => ({ id, nom });
const deLivraison = new Set(Object.values(PHRASES_DE_LIVRAISON));

/** Les six vérifications du bon, puis la réunion du paquet, en mots de l'analyste. */
export function etapesDe(lignes) {
  const etapes = verifications(lignes).map(({ court, etat, bilan }) => ({ court, etat, bilan: etat === 'attente' ? '' : bilan }));
  const paquet = lignes.find((l) => l.rang === 6);
  return [...etapes, { court: 'Paquet', etat: paquet ? 'en-cours' : 'attente', bilan: paquet ? 'En cours' : '' }];
}

/** `appeler` : API du processus d'un projet ; `ecrire(projet, personne, f)` : écriture d'un responsable, à son tour ; `prevenir(projet)` : pages ouvertes. */
export function creerFabrications({ donnees, dossier: racine, dossierDuProjet, registre, revisions, processus, appeler, ecrire, prevenir }) {
  const fiches = join(donnees, 'studio', 'fabrications');
  mkdirSync(fiches, { recursive: true, mode: 0o700 });
  for (const d of DOSSIERS) mkdirSync(join(racine, d), { recursive: true });
  const attendues = new Map(); // projet → vrai pendant que son résultat est recueilli
  const lire = (projet) => ({ ...VIDE, ...lireJson(join(fiches, `${projet}.json`)) });
  const garder = (projet, change) => transaction(join(donnees, 'studio'), (tx) => {
    const fiche = { ...lire(projet), ...change };
    tx.ecrireJson(join(fiches, `${projet}.json`), fiche);
    return fiche;
  }, { ecrivain: 'studio web' });
  const effacer = (sorte, id) => rmSync(dossierDe(racine, sorte, id), { recursive: true, force: true });
  const enMarche = () => Date.now() - Date.parse(lireJson(join(racine, 'battement.json'))?.le) < SILENCE;

  /** Fichier d'une fabrication réussie, s'il est toujours là. */
  function fichierDe(r) {
    if (r?.etat !== 'prete' || !ID.test(r.id) || !NOM_DU_FICHIER.test(r.nom)) return null;
    const chemin = join(dossierDe(racine, 'resultats', r.id), r.nom);
    try { const s = lstatSync(chemin); return s.isFile() && s.size === r.taille ? { chemin, nom: r.nom, taille: r.taille } : null; } catch { return null; }
  }

  /** Dernière version publiée par une personne, sans celles que fait la livraison. */
  async function publiee(projet) {
    const v = (await revisions.lister(projet)).find((x) => !deLivraison.has(x.phrase));
    return v ? { numero: v.numero, date: v.date, phrase: v.phrase, par: v.par } : null;
  }

  // ---- Suivi : ce que la fabrique a rendu

  async function recueillir(projet, demande) {
    const dossier = dossierDe(racine, 'resultats', demande.id);
    const recu = lireJson(join(dossier, 'resultat.json'));
    const bon = lireJson(join(dossier, 'bon.json'));
    let decrit = null;
    if (bon) {
      try {
        const cible = await processus.ouvrir(projet);
        decrit = await revisions.avecContenu(projet, demande.revision, (source) => processus.demander(cible.projet, 'recevoirBon', { bon, id: demande.id, lance: demande.le, source }));
      } catch (e) { console.error(`bon de livraison non rangé : ${e.message}`); }
    }
    const reussi = recu?.etat === 'prete' && fichierDe({ ...recu, id: demande.id });
    const etapes = bon ? etapesDe(bon.rangs) : etapesDe([]);
    etapes[6] = reussi ? { ...etapes[6], etat: 'reussi', bilan: `${Math.max(1, Math.round(recu.taille / 1e6))} Mo` } : { ...etapes[6], etat: bon && /^conforme/.test(bon.verdict) ? 'echoue' : 'non-fait', bilan: '' };
    const echecs = decrit?.echecs;
    garder(projet, {
      demande: null,
      resultat: {
        ...demande, fini: new Date().toISOString(), etat: reussi ? 'prete' : 'echec', etapes,
        ...(reussi ? { nom: recu.nom, taille: recu.taille, empreinte: recu.empreinte, verdict: bon.verdict, reserves: bon.reserves.length } : {
          message: recu?.message ?? null, ...(echecs ? { echecs: { rang: echecs.rang, total: echecs.lignes.length, lignes: echecs.lignes.slice(0, ECHECS_GARDES) } } : {}),
        }),
      },
    });
    if (!reussi) effacer('resultats', demande.id);
    prevenir(projet);
  }

  async function veiller() {
    for (const [projet, occupe] of attendues) {
      const { demande } = lire(projet);
      if (!demande) { attendues.delete(projet); continue; }
      if (occupe || !existsSync(join(dossierDe(racine, 'resultats', demande.id), 'resultat.json'))) continue;
      attendues.set(projet, true);
      try { await recueillir(projet, demande); } catch (e) { console.error(e); } finally { attendues.set(projet, false); }
    }
  }

  // Au lancement : les demandes en cours sont suivies de nouveau ; ce qu'aucun projet ne connaît est effacé.
  const connues = new Set();
  for (const f of readdirSync(fiches)) {
    const projet = f.replace(/\.json$/, '');
    const { demande, resultat, enService } = lire(projet);
    if (demande) attendues.set(projet, false);
    for (const x of [demande, resultat, enService]) if (x) connues.add(x.id);
  }
  for (const sorte of ['demandes', 'resultats']) for (const id of readdirSync(join(racine, sorte))) if (!connues.has(id)) effacer(sorte, id);
  const horloge = setInterval(() => { veiller(); }, 1000);
  horloge.unref();

  /** Prépare l'archive de la version, si elle ne l'est pas déjà telle quelle ; rend le refus du studio, ou null. */
  async function preparer(projet, personne, version, cible) {
    const { status, corps: m } = await appeler(cible, 'GET', '/api/mise-a-jour?etat=projet');
    if (status >= 300) return { status, corps: m };
    if (m.preparee?.aJour && m.preparee.version === version) return null;
    let r = null;
    await revisions.publier(projet, { par: personne, phrase: PHRASES_DE_LIVRAISON.preparer }, async () => { r = await appeler(cible, 'POST', '/api/mise-a-jour/preparer', { version }, personne); });
    return r.status >= 300 ? r : null;
  }

  return {
    /** Ce que montre la page : la fabrique, la demande en cours, la dernière version fabriquée et celle en service. */
    async voir(projet) {
      const { demande, resultat, enService } = lire(projet);
      const suivi = demande && lireJson(join(racine, 'suivi', `${demande.id}.json`));
      const avecFichier = (r) => r && { ...r, present: Boolean(fichierDe(r)) };
      return {
        enMarche: enMarche(), publiee: await publiee(projet),
        demande: demande && { ...demande, etat: suivi ? 'en-cours' : 'en-attente', etapes: etapesDe(suivi?.lignes ?? []) },
        resultat: avecFichier(resultat), enService: avecFichier(enService),
      };
    },

    /** Demande la fabrication de la version publiée du projet, sous ce numéro. */
    async demander(projet, personne, version) {
      if (typeof version !== 'string' || !VERSION.test(version)) throw new Refus(400, 'un numéro de version s\'écrit avec trois nombres, par exemple 0.2.0', 'version-invalide');
      if (!enMarche()) throw new Refus(503, 'la fabrique du studio ne répond pas : prévenez l\'administrateur du studio', 'fabrique-arretee');
      return ecrire(projet, personne, async () => {
        if (lire(projet).demande) throw new Refus(409, 'une fabrication est déjà demandée pour ce projet', 'fabrication-en-cours');
        const contenu = await publiee(projet);
        if (!contenu) throw new Refus(409, 'ce projet n\'a pas encore de version : publiez-le d\'abord', 'jamais-publie');
        const cible = await processus.ouvrir(projet);
        const liberer = processus.occuper(cible.projet);
        try {
          const refus = await preparer(projet, personne, version, cible);
          if (refus) return refus;
          const depart = versionEnService(versionsArchivees(dossierDuProjet(projet)));
          const migrations = depart && migrationsDe(dossierDuProjet(projet), depart.version);
          if (depart && !migrations) throw new Refus(409, `la version ${depart.version} a été mise en service hors du studio : l'historique de sa base manque ici, et une mise à jour ne peut pas être fabriquée`, 'historique-absent');
          const id = `${new Date().toISOString().replace(/\D/g, '')}-${randomBytes(3).toString('hex')}`;
          const [{ id: revision }] = await revisions.lister(projet, { limite: 1 });
          const provisoire = join(racine, 'demandes', `.${id}`);
          await revisions.avecContenu(projet, revision, (source) => copierSansCaches(source, join(provisoire, 'projet')));
          if (migrations) cpSync(migrations, join(provisoire, 'migrations'), { recursive: true });
          ecrireJson(join(provisoire, 'demande.json'), { version });
          const { resultat } = lire(projet);
          garder(projet, { demande: { id, version, revision, par: personneDe(personne), le: new Date().toISOString(), contenu }, resultat: null });
          renameSync(provisoire, dossierDe(racine, 'demandes', id));
          if (resultat) effacer('resultats', resultat.id);
          attendues.set(projet, false);
          registre.journaliser('fabrication', { par: personne, projet, version });
          prevenir(projet);
          return null;
        } finally { liberer(); }
      });
    },

    /** Retire la demande ; la fabrique arrête son travail. */
    arreter(projet, personne) {
      const { demande } = lire(projet);
      if (!demande || attendues.get(projet)) throw new Refus(409, 'aucune fabrication n\'est en cours', 'sans-fabrication');
      garder(projet, { demande: null });
      effacer('demandes', demande.id);
      effacer('resultats', demande.id);
      registre.journaliser('fabrication-arretee', { par: personne, projet, version: demande.version });
      prevenir(projet);
    },

    /** Fichier d'une version fabriquée : { chemin, nom, taille }. */
    fichier(projet, version, personne) {
      const { resultat, enService } = lire(projet);
      const r = [resultat, enService].find((x) => x?.version === version && fichierDe(x));
      if (!r) throw new Refus(404, 'cette version n\'est plus à télécharger ici', 'fichier-absent');
      registre.journaliser('telechargement', { par: personne, projet, version });
      return fichierDe(r);
    },

    /** Déclare installée la version fabriquée : son contenu ne change plus, et la suivante en part. */
    async mettreEnService(projet, personne, version) {
      return ecrire(projet, personne, async () => {
        const { resultat, enService } = lire(projet);
        if (resultat?.version !== version || !fichierDe(resultat)) throw new Refus(409, 'cette version n\'est pas la dernière fabriquée : rechargez la page', 'version-inconnue');
        const cible = await processus.ouvrir(projet);
        const liberer = processus.occuper(cible.projet);
        try {
          await revisions.publier(projet, { par: personne, phrase: PHRASES_DE_LIVRAISON.service }, async () => {
            try { await processus.demander(cible.projet, 'mettreEnService', { version, migrations: join(dossierDe(racine, 'resultats', resultat.id), 'migrations'), acteur: personne }); } catch (e) {
              if (e.code !== 'version-deja-en-service') throw e; // déjà déclarée, avant une panne : il reste à le noter ici
            }
          });
        } finally { liberer(); }
        garder(projet, { resultat: null, enService: { ...resultat, declaree: { par: personneDe(personne), le: new Date().toISOString() } } });
        if (enService) effacer('resultats', enService.id);
        registre.journaliser('mise-en-service', { par: personne, projet, version });
        prevenir(projet);
        return null;
      });
    },

    fermer() { clearInterval(horloge); },
  };
}
