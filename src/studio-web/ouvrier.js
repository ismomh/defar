// Processus d'un projet ouvert (W1) : le studio d'un projet tel quel (src/studio/serveur.js), sur 127.0.0.1, avec un
// jeton que seule la passerelle connaît. Lancé par processus.js ; s'arrête avec la passerelle. Les calculs sur les
// versions, que le studio local n'a pas, sont demandés par message : ils n'occupent que le processus de leur projet.
import { avecActeur } from '../acteur.js';
import { creerOutilsAgent, executerPourAgent, QUI_PROPOSENT } from '../assistant/outils-agent.js';
import { ouvrirSession } from '../assistant/outils.js';
import { moteurApi } from '../assistant/moteurs/api.js';
import { brouillonOuvert, dossierBrouillon, repartirDUneVersion } from '../assistant/brouillon.js';
import { comparer } from '../comparaison.js';
import { ErreurEdition } from '../edition.js';
import { estImplementation, ouvrirEspace } from '../espace.js';
import { declarerEnService, lireMigrations } from '../mise-a-jour/versions.js';
import { demarrerStudio } from '../studio/serveur.js';

const { dossier, catalogue, wf, assistant } = JSON.parse(process.argv[2]);

// Assistant (W9) : par le relais de la passerelle, seul à connaître la clé. Éteint, le moteur existe pour l'interface
// du studio et ne lance rien.
const moteur = assistant ? { ...moteurApi({ cle: assistant.cle, base: assistant.base, modele: assistant.modele }), libelle: 'Assistant du studio' } : {
  nom: 'absent',
  libelle: 'Assistant non activé',
  async disponibilite() { return { disponible: false, raison: 'l\'assistant n\'est pas activé sur ce studio' }; },
  async lancer() { throw new Error('l\'assistant n\'est pas activé sur ce studio'); },
};

const studio = await demarrerStudio(dossier, { catalogue, wf, moteur, acteurs: true });
const lire = (d) => ouvrirEspace(d, { catalogue, tolerant: true });

const brouillon = () => { if (!brouillonOuvert(dossier)) throw new ErreurEdition('aucun brouillon ouvert'); return dossierBrouillon(dossier); };

/** Session des agents extérieurs, ouverte à leur premier appel : elle lit le brouillon et le registre des propositions. */
let sessionDesAgents = null;

const COMMANDES = {
  /** Appel d'un outil par un agent extérieur (mcp.js), au nom de la personne qui l'a connecté. Les droits sont vus par la passerelle. */
  agent: async ({ outil, entree, ecrire, office, acteur }) => {
    sessionDesAgents ??= ouvrirSession(dossier, { catalogue, enregistrer: true, source: 'agent', tolerant: true, ecrivain: 'agent connecté' });
    await sessionDesAgents.types();
    const { texte, erreur, resultat } = await avecActeur(acteur, () => executerPourAgent(creerOutilsAgent(sessionDesAgents, { ecrire, office, catalogue, agent: acteur }), outil, entree));
    if (QUI_PROPOSENT.includes(outil)) studio.veille.verifier();
    return { texte, erreur, proposition: !erreur && outil === 'proposer' ? resultat.id : null, appliquee: !erreur && resultat.application?.appliquee === true };
  },
  /** Changements d'une version à l'autre, en phrases ; sans `avant`, depuis le brouillon ouvert. `importe` : `apres` vient d'une archive, sans le code du projet, qui reste. */
  comparer: ({ avant, apres, importe = false }) => ({ changements: comparer(lire(importe ? dossier : avant ?? brouillon()), lire(apres)).filter((c) => c.fichier !== 'renames.json' && !(importe && estImplementation(c.fichier))).map(({ resume, nature, bloc }) => ({ resume, nature, bloc })) }),
  /** Fin de l'essai d'une personne. */
  quitterEssai: ({ personne }) => studio.quitterEssai(personne),
  /** Brouillon ouvert avec le contenu d'une version antérieure ou d'une archive. */
  repartir: async ({ source, nom, demande, origine, acteur }) => {
    const r = await avecActeur(acteur, () => studio.session.section(() => repartirDUneVersion(dossier, source, { nom, demande, origine, catalogue, ecrivain: 'studio web' })));
    studio.session.actualiser();
    studio.veille.verifier();
    return { brouillon: { id: r.fiche.id, nom: r.fiche.nom }, changements: r.etape.changements };
  },
  /** Bon de livraison d'une version fabriquée pour la production, avec le projet qu'elle contient. */
  recevoirBon: (donnees) => studio.bons.recevoir(donnees),
  /** La version fabriquée est installée : son archive ne change plus et garde l'historique de ses migrations. */
  mettreEnService: async ({ version, migrations, acteur }) => {
    const fiche = await avecActeur(acteur, () => studio.session.section(() => declarerEnService(dossier, version, { migrations: lireMigrations(migrations) })));
    studio.veille.verifier();
    return { version: fiche.version, depuis: fiche.inServiceAt };
  },
};

const arreter = () => { studio.fermer().finally(() => process.exit(0)); };
process.once('disconnect', arreter);
process.once('SIGTERM', arreter);
process.on('message', async ({ id, commande, donnees }) => {
  try {
    process.send({ id, rendu: await COMMANDES[commande](donnees) });
  } catch (e) {
    // Un refus est dit à la personne ; le reste va au journal du serveur.
    const refus = ['ErreurEdition', 'ErreurEcriture', 'ErreurMiseAJour'].includes(e?.name);
    if (!refus) console.error(e);
    process.send({ id, refus: { message: refus ? e.message : 'erreur inattendue du studio', code: refus ? e.code ?? null : null, status: refus ? 409 : 500 } });
  }
});
process.send({ port: studio.port, jeton: studio.jeton });
