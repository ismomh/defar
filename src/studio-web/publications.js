// Publication d'un projet (docs/conception-studio-web.md, section 5) : ce que la page « Publier » montre, la demande
// d'un concepteur à un responsable, la règle « une autre personne publie », et la publication elle-même.
import { permet } from './droits.js';
import { Refus } from './registre.js';

const PHRASE_MAX = 120;

/** Phrase d'une version : une ligne, obligatoire. */
export function lirePhrase(v) {
  const t = typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '';
  if (!t) throw new Refus(400, 'dites en une phrase ce que cette version apporte', 'phrase-attendue');
  if (t.length > PHRASE_MAX) throw new Refus(400, `phrase trop longue (${PHRASE_MAX} caractères au plus)`);
  return t.replace(/[\u0000-\u001f\u007f]/g, '');
}

/**
 * Personnes qui ont modifié le brouillon : étapes actives, saisies gardées et retours en arrière. L'étape « Saisies
 * directes » ne nomme que la dernière personne ; son journal les nomme toutes.
 */
export function auteursDuBrouillon({ ouvert, etapes, saisies }) {
  const actives = etapes.filter((e) => e.statut !== 'annulée');
  const gardees = (saisies?.lignes ?? []).filter((l) => l.statut !== 'annulée' && actives.some((e) => e.numero === l.etape));
  return new Set([...actives, ...gardees, ...(ouvert?.retours ?? [])].map((x) => x.acteur?.id).filter(Boolean));
}

/** `appeler` : API du processus d'un projet ; `prevenir(projet)` : ce que les pages ouvertes savent du projet a changé. */
export function creerPublications({ registre, revisions, mains, processus, appeler, prevenir }) {
  /** Résultat des scénarios sur l'état présent du modèle ; joués s'ils ne l'ont pas déjà été. */
  async function scenarios(cible) {
    try {
      let { corps } = await appeler(cible, 'GET', '/api/besoin');
      if (corps.scenarios.length && (!corps.joue || corps.joue.partiel || corps.scenarios.some((s) => s.ok === null))) ({ corps } = await appeler(cible, 'POST', '/api/scenarios/jouer', {}));
      return { total: corps.scenarios.length, echecs: corps.scenarios.filter((s) => s.ok === false).map((s) => s.label ?? s.id), nonJoues: corps.scenarios.filter((s) => s.ok === null).length };
    } catch (e) {
      console.error(`scénarios non joués : ${e.message}`);
      await processus.tuer(cible.projet);
      throw new Refus(504, 'les scénarios ont dépassé le temps permis et ont été arrêtés ; le brouillon est gardé', 'delai-depasse');
    }
  }

  /** Vrai si la règle « une autre personne publie » écarte cette personne. */
  const ecarte = (projet, brouillon, personne) => registre.reglages(projet).autrePersonne && auteursDuBrouillon(brouillon).has(personne.id);

  return {
    /** Ce que montre la page « Publier ». */
    async etat(projet, personne) {
      const cible = await processus.ouvrir(projet);
      const { corps: b } = await appeler(cible, 'GET', '/api/brouillon');
      if (!b.ouvert) return { brouillon: null };
      return {
        brouillon: b.ouvert.id,
        changements: b.changements.map((c) => c.resume),
        erreurs: b.validation.erreurs,
        scenarios: b.validation.erreurs ? null : await scenarios(cible),
        autrePersonne: ecarte(projet, b, personne),
        demande: registre.demande(projet),
      };
    },

    /** Personnes qui ont modifié le brouillon ouvert : leurs identifiants. */
    async auteurs(projet) {
      const { corps } = await appeler(await processus.ouvrir(projet), 'GET', '/api/brouillon');
      return corps.ouvert ? [...auteursDuBrouillon(corps)] : [];
    },

    /** Demande la publication à un responsable, avec la phrase proposée, et rend la main. */
    async demander(projet, personne, phrase) {
      const cible = await processus.ouvrir(projet);
      const { corps: b } = await appeler(cible, 'GET', '/api/brouillon');
      if (!b.ouvert) throw new Refus(409, 'aucun brouillon à publier', 'sans-brouillon');
      if (b.validation.erreurs) throw new Refus(409, 'le modèle a une erreur : corrigez-la avant de demander la publication', 'modele-en-erreur');
      registre.poserDemande(projet, { par: { id: personne.id, nom: personne.nom }, phrase, date: new Date().toISOString() });
      registre.journaliser('publication-demandee', { par: personne, projet });
      mains.rendre(projet, personne.id);
      prevenir(projet);
      return registre.demande(projet);
    },

    /** Annule la demande : une nouvelle saisie ou une prise de la main change ce qui était à relire. */
    annuler(projet) { if (registre.demande(projet)) { registre.poserDemande(projet, null); prevenir(projet); } },

    /** Retire la demande : la personne qui l'a faite, ou un responsable. */
    retirer(projet, personne, droit) {
      const d = registre.demande(projet);
      if (!d) return;
      if (d.par.id !== personne.id && !permet(droit, 'publier')) throw new Refus(403, 'cette demande n\'est pas la vôtre', 'droit-insuffisant');
      registre.journaliser('demande-retiree', { par: personne, projet });
      this.annuler(projet);
    },

    /** Publie : le brouillon est écrit dans le projet, puis une version est faite au nom de la personne, et la main rendue. */
    async publier(projet, personne, phrase, cible) {
      const { corps: b } = await appeler(cible, 'GET', '/api/brouillon');
      if (b.ouvert && ecarte(projet, b, personne)) throw new Refus(403, 'ce projet demande qu\'une personne qui n\'a pas modifié le brouillon le publie, et vous l\'avez modifié : un autre responsable publiera', 'autre-personne-attendue');
      const liberer = processus.occuper(cible.projet);
      try {
        // Un modèle en erreur ne se publie pas : ses scénarios n'ont pas à être joués.
        const echecs = b.ouvert && !b.validation.erreurs ? (await scenarios(cible)).echecs.length : 0;
        let r = null;
        const faite = await revisions.publier(projet, { par: personne, phrase, echecs }, async () => {
          // Interrompu ici, le projet peut être écrit ou non : l'intention reste, et la prochaine écriture tranche.
          try { r = await appeler(cible, 'POST', '/api/brouillon/publier', {}, personne); } catch { throw new Refus(503, 'la publication a été interrompue : rechargez la page pour voir où elle en est', 'projet-indisponible'); }
        });
        if (r.status >= 300) return r;
        registre.poserDemande(projet, null);
        mains.rendre(projet, personne.id);
        prevenir(projet);
        const [version] = faite ? await revisions.lister(projet, { limite: 1 }) : [null];
        registre.journaliser('publication', { par: personne, projet, ...(version ? { numero: version.numero } : {}) });
        return { status: 200, corps: { ...r.corps, version } };
      } finally { liberer(); }
    },
  };
}
