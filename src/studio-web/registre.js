// Registre du Studio Web : personnes admises, projets et membres, dans un fichier hors des projets
// (<donnees>/studio/registre.json, W4), et journal des actes en ajout seul (<donnees>/studio/journal.ndjson).
// Relu à chaque requête : un droit retiré, même par la ligne de commande, vaut dès la requête suivante. Écrit par
// l'écriture commune (src/ecriture.js), sous son verrou entre processus.
import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { join } from 'node:path';
import { lireTexte, transaction } from '../ecriture.js';
import { ecrireEspace, ouvrirEspace } from '../espace.js';
import { appliquerOperations } from '../edition.js';
import { DROITS } from './droits.js';

const FORMAT = 'defar-studio-web/1';

/** Refus dit à la personne : status HTTP, message, code. */
export class Refus extends Error {
  constructor(status, message, code = null) { super(message); this.name = 'Refus'; this.status = status; this.code = code; }
}

const texte = (v, quoi, max = 120) => {
  const t = typeof v === 'string' ? v.trim() : '';
  if (!t) throw new Refus(400, `${quoi} : un texte est attendu`);
  if (t.length > max) throw new Refus(400, `${quoi} : ${max} caractères au plus`);
  if (/[\u0000-\u001f\u007f]/.test(t)) throw new Refus(400, `${quoi} : caractère non admis`);
  return t;
};
const memeIdentifiant = (a, b) => a.toLowerCase() === b.toLowerCase();

/** Nom technique tiré d'un libellé : « Congés annuels » → « conges-annuels ». */
export const nomTechnique = (libelle) => libelle.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .replace(/[^a-z0-9]+/g, '-').replace(/^[^a-z]+/, '').slice(0, 48).replace(/-+$/, '');

export function ouvrirRegistre({ donnees, catalogue, limites }) {
  const dossier = join(donnees, 'studio');
  const projets = join(donnees, 'projets');
  const fichier = join(dossier, 'registre.json');
  const journalFichier = join(dossier, 'journal.ndjson');
  for (const d of [dossier, projets]) mkdirSync(d, { recursive: true, mode: 0o700 });

  const analyser = (contenu) => {
    if (contenu === null) return { format: FORMAT, personnes: {}, projets: {} };
    const r = JSON.parse(contenu);
    if (r.format !== FORMAT) throw new Error(`registre du studio : format inconnu (${r.format})`);
    return r;
  };
  const lire = () => analyser(existsSync(fichier) ? readFileSync(fichier, 'utf8') : null);
  /** Lit, change et écrit le registre sous le verrou ; rend ce que rend `f`. */
  const changer = (f) => transaction(dossier, (tx) => {
    const r = analyser(lireTexte(fichier));
    const rendu = f(r);
    tx.ecrire(fichier, `${JSON.stringify(r, null, 2)}\n`);
    return rendu;
  }, { ecrivain: 'studio web' });

  /** Acte au journal : qui, quoi, sur quoi. Jamais le contenu d'une saisie. */
  const journaliser = (acte, { par = null, ...details } = {}) => {
    appendFileSync(journalFichier, `${JSON.stringify({ date: new Date().toISOString(), acte, ...(par ? { par: { id: par.id, nom: par.nom } } : {}), ...details })}\n`, { mode: 0o600 });
  };

  const vue = (id, p) => (p ? { id, identifiant: p.identifiant, nom: p.nom, administrateur: p.administrateur === true } : null);
  const projetOuRefus = (r, id) => {
    const p = Object.hasOwn(r.projets, id) ? r.projets[id] : null;
    if (!p) throw new Refus(404, 'projet introuvable');
    return p;
  };
  const responsables = (p) => Object.values(p.membres).filter((m) => m.droit === 'responsable').length;

  return {
    journalFichier,
    journaliser,
    dossierDuProjet: (id) => join(projets, id),

    // ---- Personnes
    personne: (id) => { const p = lire().personnes[id]; return p?.admis ? vue(id, p) : null; },
    /** Personne admise de cet identifiant, ou null. */
    parIdentifiant(identifiant) { const t = Object.entries(lire().personnes).find(([, p]) => p.admis && memeIdentifiant(p.identifiant, String(identifiant).trim())); return t ? vue(...t) : null; },
    personnes: () => Object.entries(lire().personnes).filter(([, p]) => p.admis).map(([id, p]) => ({ ...vue(id, p), dejaVenue: Boolean(p.sujet) })),
    /** Admet une personne par l'identifiant que donnera le fournisseur d'identité ; une personne écartée revient. */
    admettre({ identifiant, nom = null, administrateur = false }, par = null) {
      const ident = texte(identifiant, 'identifiant', 200);
      const id = changer((r) => {
        const connue = Object.entries(r.personnes).find(([, p]) => memeIdentifiant(p.identifiant, ident));
        if (connue) {
          if (connue[1].admis) throw new Refus(409, 'cette personne est déjà admise', 'deja-admise');
          // Une personne qui revient sera reconnue à neuf : le compte d'avant peut avoir changé de main.
          Object.assign(connue[1], { admis: true, administrateur, sujet: null, ...(nom ? { nom: texte(nom, 'nom') } : {}) });
          return connue[0];
        }
        const nouveau = `u${randomBytes(6).toString('hex')}`;
        r.personnes[nouveau] = { identifiant: ident, nom: nom ? texte(nom, 'nom') : ident, admis: true, administrateur, sujet: null };
        return nouveau;
      });
      journaliser('personne-admise', { par, personne: id });
      return this.personne(id);
    },
    /** Écarte une personne du studio et de ses projets ; refusé si un projet resterait sans responsable. */
    ecarter(id, par = null) {
      changer((r) => {
        const p = r.personnes[id];
        if (!p?.admis) throw new Refus(404, 'personne introuvable');
        if (p.administrateur && Object.values(r.personnes).filter((x) => x.admis && x.administrateur).length === 1) throw new Refus(409, 'le studio garde au moins un administrateur', 'dernier-administrateur');
        const seuls = Object.values(r.projets).filter((x) => x.membres[id]?.droit === 'responsable' && responsables(x) === 1).length;
        if (seuls) throw new Refus(409, `cette personne est la seule responsable de ${seuls} projet${seuls > 1 ? 's' : ''} : un autre responsable est nécessaire d'abord`, 'dernier-responsable');
        for (const x of Object.values(r.projets)) delete x.membres[id];
        Object.assign(p, { admis: false, administrateur: false, sujet: null });
      });
      journaliser('personne-ecartee', { par, personne: id });
    },
    /**
     * Personne d'une connexion : reconnue par son émetteur et son sujet, stables ; à sa première venue seulement, par
     * l'identifiant annoncé à l'admission. null : compte non admis.
     */
    reconnaitre({ emetteur, sujet, identifiant, nom }) {
      const memeSujet = (p) => p.sujet?.emetteur === emetteur && p.sujet?.sub === sujet;
      const id = changer((r) => {
        const entrees = Object.entries(r.personnes).filter(([, p]) => p.admis);
        const trouvee = entrees.find(([, p]) => memeSujet(p))
          ?? (identifiant ? entrees.find(([, p]) => !p.sujet && memeIdentifiant(p.identifiant, identifiant)) : null);
        if (!trouvee) return null;
        trouvee[1].sujet = { emetteur, sub: sujet };
        if (nom) trouvee[1].nom = nom.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 120) || trouvee[1].nom;
        return trouvee[0];
      });
      return id ? this.personne(id) : null;
    },

    // ---- Projets et membres
    /** Droit d'une personne sur un projet, ou null (non-membre, ou projet inconnu : la même réponse). */
    droit(projet, personne) {
      const p = lire().projets;
      return (Object.hasOwn(p, projet) && Object.hasOwn(p[projet].membres, personne) ? p[projet].membres[personne].droit : null);
    },
    projetsDe: (personne) => Object.entries(lire().projets).filter(([, p]) => p.membres[personne]).map(([id, p]) => ({ id, libelle: p.libelle, droit: p.membres[personne].droit }))
      .sort((a, b) => a.libelle.localeCompare(b.libelle, 'fr')),
    /** Nom du projet et son point de départ (« vide », un modèle de départ, ou null). */
    projet(id) { const p = projetOuRefus(lire(), id); return { id, libelle: p.libelle, depart: p.depart ?? null }; },
    /** Réglages du projet. `autrePersonne` : qui a modifié le brouillon ne le publie pas. */
    reglages: (id) => ({ autrePersonne: projetOuRefus(lire(), id).autrePersonne === true }),
    definirReglages(id, { autrePersonne }, par = null) {
      if (typeof autrePersonne !== 'boolean') throw new Refus(400, 'autrePersonne : vrai ou faux est attendu');
      const change = changer((r) => {
        const p = projetOuRefus(r, id);
        const avant = p.autrePersonne === true;
        if (autrePersonne) p.autrePersonne = true; else delete p.autrePersonne;
        return avant !== autrePersonne;
      });
      if (change) journaliser('regle-de-publication', { par, projet: id, autrePersonne });
    },
    /** Demande de publication en attente : { par, phrase, date }, ou null. */
    demande: (id) => projetOuRefus(lire(), id).demande ?? null,
    poserDemande(id, demande) {
      if (!demande && !this.demande(id)) return;
      changer((r) => { const p = projetOuRefus(r, id); if (demande) p.demande = demande; else delete p.demande; });
    },
    membres(projet) {
      const r = lire();
      return Object.entries(projetOuRefus(r, projet).membres).map(([id, m]) => ({ ...vue(id, r.personnes[id]), droit: m.droit, assistant: m.assistant === true })).map(({ administrateur, ...m }) => m);
    },
    /**
     * Crée un projet. `remplir(dossier)` y met son contenu ; à défaut, une application vide de ce libellé. Le dossier
     * est préparé à côté puis mis en place d'un geste : un projet n'existe qu'entier.
     */
    async creerProjet({ libelle, depart = null }, par, remplir = null) {
      const label = texte(libelle, 'nom du projet', 80);
      const base = nomTechnique(label);
      if (!base) throw new Refus(400, 'nom du projet : au moins une lettre est attendue');
      if (this.projetsDe(par.id).filter((p) => p.droit === 'responsable').length >= limites.projetsParPersonne) throw new Refus(409, `vous êtes déjà responsable de ${limites.projetsParPersonne} projets, le maximum`, 'trop-de-projets');
      const attente = join(projets, `.attente-${randomBytes(8).toString('hex')}`);
      mkdirSync(attente, { mode: 0o700 });
      try {
        if (remplir) await remplir(attente);
        else {
          // Un projet vide a son premier module et un premier rôle : sans eux, il s'ouvrirait sur des erreurs à corriger.
          const { espace } = appliquerOperations(ouvrirEspace(attente, { catalogue }), [{ op: 'creerApplication', nom: base, label }, ...(depart === 'vide' ? [{ op: 'ajouterModule', module: base, label }, { op: 'ajouterRole', module: base, role: 'utilisateur', label: 'Utilisateur' }] : [])]);
          ecrireEspace(espace, { ecrivain: 'studio web' });
        }
        const id = changer((r) => {
          let libre = base;
          for (let i = 2; Object.hasOwn(r.projets, libre) || existsSync(join(projets, libre)); i += 1) libre = `${base}-${i}`;
          renameSync(attente, join(projets, libre));
          r.projets[libre] = { libelle: label, cree: new Date().toISOString(), ...(depart ? { depart } : {}), membres: { [par.id]: { droit: 'responsable' } } };
          return libre;
        });
        journaliser('projet-cree', { par, projet: id });
        return { id, libelle: label, droit: 'responsable' };
      } finally { rmSync(attente, { recursive: true, force: true }); }
    },
    /** Vrai si la personne peut lancer l'assistant sur ce projet : une autorisation à part de son droit. */
    assistantPermis(projet, personne) { const p = lire().projets; return Object.hasOwn(p, projet) && p[projet].membres[personne]?.assistant === true; },
    /** Donne ou change le droit d'une personne admise, désignée par son identifiant ou par `personne` (id), et l'autorisation de l'assistant si elle est dite. */
    definirMembre(projet, { identifiant, personne, droit, assistant }, par = null) {
      if (droit !== undefined ? !DROITS.includes(droit) : assistant === undefined) throw new Refus(400, `droit inconnu (${DROITS.join(', ')})`);
      if (assistant !== undefined && typeof assistant !== 'boolean') throw new Refus(400, 'assistant : vrai ou faux est attendu');
      const ident = personne === undefined ? texte(identifiant, 'identifiant', 200) : null;
      const id = changer((r) => {
        const p = projetOuRefus(r, projet);
        const qui = Object.entries(r.personnes).find(([k, x]) => x.admis && (ident === null ? k === personne : memeIdentifiant(x.identifiant, ident)))?.[0];
        if (!qui) throw new Refus(422, 'cette personne n\'est pas admise dans le studio : demandez à l\'administrateur', 'personne-non-admise');
        if (droit === undefined && !Object.hasOwn(p.membres, qui)) throw new Refus(409, 'cette personne ne fait plus partie du projet', 'membre-absent');
        if (droit !== undefined && p.membres[qui]?.droit === 'responsable' && droit !== 'responsable' && responsables(p) === 1) throw new Refus(409, 'le projet garde au moins un responsable', 'dernier-responsable');
        p.membres[qui] = { ...p.membres[qui], ...(droit !== undefined ? { droit } : {}), ...(assistant !== undefined ? { assistant } : {}) };
        return qui;
      });
      journaliser('membre-defini', { par, projet, personne: id, ...(droit !== undefined ? { droit } : {}), ...(assistant !== undefined ? { assistant } : {}) });
    },
    retirerMembre(projet, id, par = null) {
      changer((r) => {
        const p = projetOuRefus(r, projet);
        if (!Object.hasOwn(p.membres, id)) throw new Refus(404, 'membre introuvable');
        if (p.membres[id].droit === 'responsable' && responsables(p) === 1) throw new Refus(409, 'le projet garde au moins un responsable', 'dernier-responsable');
        delete p.membres[id];
      });
      journaliser('membre-retire', { par, projet, personne: id });
    },
  };
}
