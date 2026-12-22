// Ce que font les dix personnes du banc : les mêmes appels que le client web (clients/web/src/rendu/Tableau.tsx,
// clients/web/src/coquille), dans l'ordre où une personne les provoque. `mesurer(nom, sorte, persona, methode,
// chemin, corps)` fait l'appel et le range sous ce nom. Propre au projet examples/pilote-formulaires.
import { valeursDe } from './remplissage.mjs';

const TITRES = '/data/formulaires/DemandeTitresTransport';
const FAMILLE = '/data/formulaires/SituationFamille';
const ACCES = '/data/formulaires/NiveauAcces';
const requete = (chemin, p) => `${chemin}?${new URLSearchParams(Object.entries(p).filter(([, v]) => v !== undefined).map(([k, v]) => [k, typeof v === 'object' ? JSON.stringify(v) : String(v)]))}`;
const statut = (code) => ({ '==': [{ var: 'statut' }, code] });
const auHasard = (liste) => liste[Math.floor(Math.random() * liste.length)];

/** Colonnes, filtre et tri des tableaux des écrans ; une réponse vide rendrait la mesure sans objet, `lister` la refuse. */
const LISTES = {
  titres: { chemin: TITRES, entite: 'DemandeTitresTransport', fields: 'demandeur.nomComplet,demandeur.structure.libelle,lieuDestination,dateDepart,dateSoumission,statut,agentTraitant.nomComplet' },
  famille: { chemin: FAMILLE, entite: 'SituationFamille', fields: 'demandeur.nomComplet,natureEvenement,dateEvenement,dateSoumission,statut,agentTraitant.nomComplet' },
  acces: { chemin: ACCES, entite: 'NiveauAcces', fields: 'demandeur.nomComplet,niveauDemande,dateDebut,dateSoumission,statut' },
};
const cheminDe = (entity) => `/data/${entity.replace(':', '/')}`;

/** Ouverture de l'application : session, modèle, compteurs de la barre du haut (relus ensuite toutes les 30 s). */
async function ouvrir(m, qui) {
  await Promise.all([m('session', 'lecture', qui, 'GET', '/meta/session'), m('modèle de l\'application', 'lecture', qui, 'GET', '/meta/app')]);
  await compteurs(m, qui);
}
const compteurs = (m, qui) => Promise.all([
  m('compteur des tâches', 'lecture', qui, 'GET', '/tasks/count'), m('compteur des notifications', 'lecture', qui, 'GET', '/notifications/count'),
]);
async function lister(m, qui, nom, { chemin, entite, fields }, regle, { filter, ...p } = {}, admetVide = false) {
  const filtre = { rule: `formulaires:${regle}${entite}` };
  const page = await m(nom, 'lecture', qui, 'GET', requete(chemin, { page: 1, size: 20, fields, sort: '-dateSoumission', filter: filter ? { and: [filtre, filter] } : filtre, ...p }));
  if (!admetVide && !page.items.length) throw new Error(`« ${nom} » de ${qui} est vide : la mesure ne porterait sur rien.`);
  return page;
}
async function ouvrirUneFiche(m, qui, chemin, id) {
  const fiche = await m('fiche', 'lecture', qui, 'GET', `${chemin}/${id}`);
  await m('historique', 'lecture', qui, 'GET', `${chemin}/${id}/_history`);
  return fiche;
}

/** Un agent : son tableau de bord, une fiche, une demande créée puis soumise, ses notifications. */
async function agent(m, qui) {
  await ouvrir(m, qui);
  const miennes = (chemin, regle) => m('mes demandes', 'lecture', qui, 'GET', requete(chemin, { page: 1, size: 20, filter: { rule: regle }, sort: '-dateSoumission' }));
  const [titres] = await Promise.all([miennes(TITRES, 'formulaires:mesDemandeTitresTransport'), miennes(FAMILLE, 'formulaires:mesSituationFamille')]);
  if (titres.items.length) await ouvrirUneFiche(m, qui, TITRES, auHasard(titres.items).id);
  const [chemin, entite] = Math.random() < 0.6 ? [TITRES, 'DemandeTitresTransport'] : [FAMILLE, 'SituationFamille'];
  await m('valeurs par défaut', 'lecture', qui, 'GET', `${chemin}/defaults`);
  const creee = await m('créer une demande', 'ecriture', qui, 'POST', chemin, valeursDe[entite]());
  await m('modifier une demande', 'ecriture', qui, 'PATCH', `${chemin}/${creee.id}`, { motif: 'Motif complété', _version: creee._version });
  await m('soumettre', 'ecriture', qui, 'POST', `${chemin}/${creee.id}/transitions/soumettre`, {});
  await m('page des notifications', 'lecture', qui, 'GET', '/notifications?page=1&size=20');
  await m('chercher un agent', 'lecture', qui, 'GET', requete('/data/rh-socle/Agent', { page: 1, size: 20, q: `fictif ${Math.floor(Math.random() * 3000)}` }));
}

/** Un responsable : ses tâches, sa liste à valider, une fiche, un visa (deux fois sur trois), un refus sinon. */
const responsable = (...listes) => async function visa(m, qui) {
  await ouvrir(m, qui);
  const { items } = await m('mes tâches', 'lecture', qui, 'GET', '/tasks?page=1&size=20');
  await lister(m, qui, 'liste à valider', LISTES[auHasard(listes)], 'aValider', {}, true);
  if (!items.length) return;
  const { entity, record } = auHasard(items);
  const chemin = cheminDe(entity);
  const fiche = await ouvrirUneFiche(m, qui, chemin, record.id);
  const permises = fiche._allowed.transitions;
  if (permises.includes('valider') && Math.random() < 0.67) await m('valider', 'ecriture', qui, 'POST', `${chemin}/${record.id}/transitions/valider`, { _version: fiche._version }, [409]);
  else if (permises.includes('refuser')) await m('refuser', 'ecriture', qui, 'POST', `${chemin}/${record.id}/transitions/refuser`, { values: { motifRefus: 'Dates à revoir' }, _version: fiche._version }, [409]);
  await compteurs(m, qui);
};

/** Un service traitant, qui voit presque toutes les demandes : pages, filtres, tris, recherche, puis un dossier traité. */
const traitant = (...listes) => async function traitement(m, qui) {
  await ouvrir(m, qui);
  const liste = auHasard(listes);
  const l = LISTES[liste];
  const premiere = await lister(m, qui, 'liste à traiter', l, 'transmises');
  await lister(m, qui, 'liste à traiter, page 2', l, 'transmises', { page: 2 });
  await lister(m, qui, 'liste à traiter, dernière page', l, 'transmises', { page: Math.max(1, Math.ceil(premiere.total / 20)) });
  await lister(m, qui, 'liste à traiter, triée par nom', l, 'transmises', { sort: 'demandeur.nomComplet' });
  await lister(m, qui, 'liste à traiter, recherche', l, 'transmises', { q: `fictif ${Math.floor(Math.random() * 3000)}` }, true);
  await m('nombre par statut', 'lecture', qui, 'GET', requete(`${l.chemin}/aggregate`, { group: 'statut', measure: 'count' }));
  const { items } = await lister(m, qui, 'liste à traiter, par statut', l, 'transmises', { filter: statut(liste === 'famille' ? 'SOUMISE' : 'VALIDEE') }, true);
  if (!items.length) return;
  const { id } = auHasard(items);
  const fiche = await ouvrirUneFiche(m, qui, l.chemin, id);
  if (!fiche._allowed.transitions.includes('prendre-en-charge')) return;
  const prise = await m('prendre en charge', 'ecriture', qui, 'POST', `${l.chemin}/${id}/transitions/prendre-en-charge`, { _version: fiche._version }, [409]);
  if (prise._version) await m('clore le traitement', 'ecriture', qui, 'POST', `${l.chemin}/${id}/transitions/traiter`, { values: { observations: 'Traité' }, _version: prise._version });
};

/** Les dix personnes : identifiant de connexion et parcours répété. */
export const PERSONNES = [
  ['P-N1', agent], ['P-N2', agent], ['P-S1', agent], ['P-S3', agent],
  ['P-LOG', responsable('titres', 'acces')], ['P-SUD', responsable('titres')], ['P-BUDG', responsable('titres')], ['P-SEC', responsable('acces')],
  ['P-PERS', traitant('titres', 'famille')], ['P-SEC-2', traitant('acces')],
];

export { preparer } from './remplissage.mjs';
