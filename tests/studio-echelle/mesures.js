// Mesures du projet d'épreuve, en une table plate { <clé>: valeur } que tests/studio-echelle/cibles.js compare
// aux cibles. Une mesure que le studio ne permet pas encore (route ou geste à venir) vaut null : elle ne
// bloque pas avant l'étape de sa cible, et bloque si elle manque encore à cette étape.
import {
  FENETRE, PARCOURS, PROPOSITIONS, TELEPHONE, VUES,
  atteindre, debordements, ecransDeLIndex, mesurerApercus, mesurerApi, mesurerApresEcriture, mesurerAssistant, mesurerRedessin,
  mesurerRevueBrouillon, mesurerRevueExportee, mesurerRevueStudio, mesurerSansAssistant, mesurerScenarios, mesurerTas, mesurerVues, ouvrirStudio, preparerPage,
} from './banc.js';
import { mesurerEditionDansNavigateur, mesurerEditionSansNavigateur } from './edition.js';

/** Mesures sans navigateur : API du studio et parcours de l'assistant. */
export async function mesurerSansNavigateur({ projet, dossier, catalogue, demarrerStudio, assistant = true, journal = () => {} }) {
  const v = {};
  const studio = await demarrerStudio(dossier, { catalogue, moteur: 'simule' });
  try {
    journal('API du studio…');
    const api = await mesurerApi(studio);
    Object.assign(v, {
      'api.projet.octets': api.projet.octets, 'api.projet.ms': api.projet.ms, 'api.projet.premierMs': api.projet.premierMs,
      'api.modele.status': api.modele.status, 'api.index.octets': api.index.octets,
      // Fiche la plus lourde (éléments de l'index et entités du catalogue visées) et droits du plus gros module.
      'api.fiche.octets': api.fiche?.octets ?? null, 'api.fiche.element': api.fiche?.element ?? null,
      'api.droitsModule.octets': api.droitsModule?.octets ?? null, 'api.droitsModule.module': api.droitsModule?.module ?? null,
    });
    journal('Aperçus hors cache…');
    const ecrans = ecransDeLIndex(api.corps.index);
    const apercus = await mesurerApercus(studio, ecrans);
    v['apercu.ms'] = apercus.ms;
    v['apercu.msMax'] = apercus.max;
    v['apercu.premierMs'] = apercus.premier;
    journal('Premier appel et premier aperçu après une écriture…');
    const apres = await mesurerApresEcriture(studio, dossier, ecrans);
    Object.assign(v, {
      'api.projet.apresEcriture.ms': apres.projet.ms, 'api.projet.apresEcriture.msMax': apres.projet.max,
      'apercu.apresEcriture.ms': apres.apercu.ms, 'apercu.apresEcriture.msMax': apres.apercu.max,
      'apercu.apresEcritureSeul.ms': apres.seul.ms,
    });
    journal('Scénarios joués depuis le studio…');
    v['scenarios.jouer.ms'] = (await mesurerScenarios(studio)).ms;
    const sans = await mesurerSansAssistant(studio);
    Object.assign(v, { 'scenarios.un.ms': sans.scenario, 'ecrans.preparer.ms': sans.preparer });
  } finally { await studio.fermer(); }
  if (assistant && PARCOURS[projet]) {
    journal('Parcours de l\'assistant…');
    const a = await mesurerAssistant(dossier, PARCOURS[projet], { catalogue });
    Object.assign(v, {
      'assistant.contexte.octets': a.total,
      // Parcours d'avant l'étape 8 (résumé entier, fichiers entiers), en compact et en JSON indenté.
      'assistant.contexteFichiers.octets': a.totalFichiers, 'assistant.contexteFichiersIndente.octets': a.totalFichiersIndente,
      'assistant.outils.octets': a.outils, 'assistant.consigne.octets': a.consigne + a.demande,
      'assistant.resume.octets': a.resume,
      'assistant.resumeModule.octets': a.resumeModule,
    });
    for (const e of a.etapes) v[`assistant.etape.${e.etiquette}.octets`] = e.entree + e.resultat;
  }
  return v;
}

/** Mesures dans Chromium : vues, débordements, atteindre, revue, redessin. */
export async function mesurerDansNavigateur({ projet, dossier, catalogue, wf, demarrerStudio, chromium, revue = true, journal = () => {} }) {
  const v = {};
  const studio = await demarrerStudio(dossier, { catalogue, wf, moteur: 'simule' });
  const nav = await chromium.launch();
  try {
    const page = await nav.newPage({ viewport: FENETRE });
    await preparerPage(page);
    const erreurs = [];
    page.on('pageerror', (e) => erreurs.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error') erreurs.push(m.text()); });
    await ouvrirStudio(page, studio);
    journal('Vues à 1360 px…');
    const vues = await mesurerVues(page);
    for (const [cle, m] of Object.entries(vues)) {
      Object.assign(v, { [`vue.${cle}.ms`]: m.ms, [`vue.${cle}.noeuds`]: m.noeuds, [`vue.${cle}.hauteur`]: m.hauteur, [`vue.${cle}.ecrans`]: m.ecrans, [`vue.${cle}.debordement1360`]: m.debordement });
    }
    v['page.tas.octets'] = await mesurerTas(page);
    journal('Atteindre la 45e entité et le 68e écran…');
    const a = await atteindre(page);
    for (const sorte of ['entite', 'ecran']) {
      for (const k of ['clics', 'defilement', 'recherche']) v[`atteindre.${sorte}.${k}`] = a[sorte][k];
      v[`atteindre.${sorte}.nombre`] = a[sorte].nombre;
    }
    v['atteindre.entite.titre'] = a.entite.titre;
    v['atteindre.ecran.titre'] = a.ecran.titre;
    if (revue && PROPOSITIONS[projet]?.renommage) {
      journal('Revue du renommage dans le studio…');
      const r = await mesurerRevueStudio(page, studio, PROPOSITIONS[projet].renommage);
      Object.assign(v, { 'revue.studio.noeuds': r.noeuds, 'revue.studio.hauteur': r.hauteur, 'revue.studio.ecransRendus': r.ecransRendus });
    }
    journal('Redessin poussé…');
    const fichierDomaine = projet === 'guichet-epreuve' ? 'modules/acces/domain.json' : null;
    if (fichierDomaine) {
      // Résumé du module acces dans « Objets gérés » : la colonne et le résumé montrent le libellé changé.
      const d = await mesurerRedessin(page, dossier, { adresse: '#/modele/objets/acces', fichier: fichierDomaine });
      Object.assign(v, {
        'redessin.ms': d.ms, 'redessin.octets': d.octets,
        'redessin.defilementAvant': d.defilementAvant, 'redessin.defilementApres': d.defilementApres,
        'redessin.detailsOuvertAvant': d.detailsOuvertAvant, 'redessin.detailsOuvertApres': d.detailsOuvertApres,
      });
    }
    journal('Vues à 390 px…');
    await page.setViewportSize(TELEPHONE);
    for (const [cle, px] of Object.entries(await debordements(page, VUES))) v[`vue.${cle}.debordement390`] = px;
    v['page.erreurs'] = erreurs.length;
    v['page.erreursDetail'] = erreurs.slice(0, 5);
  } finally {
    await nav.close();
    await studio.fermer();
  }
  if (revue && PROPOSITIONS[projet]) {
    const studio2 = await demarrerStudio(dossier, { catalogue, moteur: 'simule' });
    try {
      if (PROPOSITIONS[projet].renommage) {
        journal('Revue exportée du renommage…');
        const r = await mesurerRevueExportee(studio2, PROPOSITIONS[projet].renommage);
        Object.assign(v, { 'revue.export.ms': r.ms, 'revue.export.octets': r.octets });
      }
      if (PROPOSITIONS[projet].deuxLignes) {
        journal('Revue exportée de deux lignes…');
        const r = await mesurerRevueExportee(studio2, PROPOSITIONS[projet].deuxLignes);
        Object.assign(v, { 'revue.deuxLignes.ms': r.ms, 'revue.deuxLignes.octets': r.octets });
      }
      // Revue d'un brouillon entier (étape 7, décision 10) : consignée, sans cible propre à la section 4. Les
      // propositions mesurées ci-dessus sont acceptées dans un brouillon, relu puis abandonné.
      journal('Revue d\'un brouillon entier…');
      Object.assign(v, await mesurerRevueBrouillon(studio2, Object.values(PROPOSITIONS[projet])));
    } finally { await studio2.fermer(); }
  }
  return v;
}

/**
 * Toutes les mesures (sans navigateur, puis dans Chromium si `chromium` est donné), celles du chantier 13 comprises
 * (tests/studio-echelle/edition.js, sur une copie neuve du projet : `copier()` la fait ; sans elle, sur `dossier`).
 */
export async function mesurerEpreuve(options) {
  const v = await mesurerSansNavigateur(options);
  if (options.chromium) Object.assign(v, await mesurerDansNavigateur(options));
  if (options.edition !== false) {
    Object.assign(v, await mesurerEditionSansNavigateur({ ...options, dossier: options.copier?.('edition') ?? options.dossier }));
    if (options.chromium) Object.assign(v, await mesurerEditionDansNavigateur({ ...options, dossier: options.copier?.('edition-navigateur') ?? options.dossier }));
  }
  return v;
}
