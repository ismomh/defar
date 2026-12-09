// Mesures du projet d'épreuve, en une table plate { <clé>: valeur } que tests/studio-echelle/cibles.js compare
// aux cibles. Une mesure que le studio ne permet pas encore (route ou geste à venir) vaut null : elle ne
// bloque pas avant l'étape de sa cible, et bloque si elle manque encore à cette étape.
import {
  FENETRE, PARCOURS, PROPOSITIONS, TELEPHONE, VUES,
  atteindre, debordements, mesurerApercus, mesurerApi, mesurerAssistant, mesurerRedessin, mesurerRevueExportee,
  mesurerRevueStudio, mesurerVues, ouvrirStudio, preparerPage,
} from './banc.js';

/** Mesures sans navigateur : API du studio et parcours de l'assistant. */
export async function mesurerSansNavigateur({ projet, dossier, catalogue, demarrerStudio, assistant = true, journal = () => {} }) {
  const v = {};
  const studio = await demarrerStudio(dossier, { catalogue, moteur: 'simule' });
  try {
    journal('API du studio…');
    const api = await mesurerApi(studio);
    Object.assign(v, {
      'api.projet.octets': api.projet.octets, 'api.projet.ms': api.projet.ms, 'api.projet.premierMs': api.projet.premierMs,
      'api.modele.octets': api.modele.octets, 'api.index.octets': api.index.octets,
      // Routes de l'étape 2 (fiche d'un élément, droits d'un module) : pas encore servies.
      'api.fiche.octets': null, 'api.droitsModule.octets': null,
    });
    journal('Aperçus hors cache…');
    const apercus = await mesurerApercus(studio, api.corps.modele);
    v['apercu.ms'] = apercus.ms;
    v['apercu.msMax'] = apercus.max;
  } finally { await studio.fermer(); }
  if (assistant && PARCOURS[projet]) {
    journal('Parcours de l\'assistant…');
    const a = await mesurerAssistant(dossier, PARCOURS[projet], { catalogue });
    Object.assign(v, {
      'assistant.contexte.octets': a.total, 'assistant.contexteCompact.octets': a.totalCompact,
      'assistant.outils.octets': a.outils, 'assistant.consigne.octets': a.consigne + a.demande,
      'assistant.resume.octets': a.resume,
      // projet_resume filtré par module (étape 8) : pas encore offert.
      'assistant.resumeModule.octets': null,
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
    journal('Atteindre la 45e entité et le 68e écran…');
    const a = await atteindre(page);
    for (const sorte of ['entite', 'ecran']) {
      for (const k of ['clics', 'defilement', 'recherche']) v[`atteindre.${sorte}.${k}`] = a[sorte][k];
      v[`atteindre.${sorte}.nombre`] = a[sorte].nombre;
    }
    v['atteindre.ecran.titre'] = a.ecran.titre;
    if (revue && PROPOSITIONS[projet]?.renommage) {
      journal('Revue du renommage dans le studio…');
      const r = await mesurerRevueStudio(page, studio, PROPOSITIONS[projet].renommage);
      Object.assign(v, { 'revue.studio.noeuds': r.noeuds, 'revue.studio.hauteur': r.hauteur, 'revue.studio.ecransRendus': r.ecransRendus });
    }
    journal('Redessin poussé…');
    const fichierDomaine = projet === 'guichet-epreuve' ? 'modules/acces/domain.json' : null;
    if (fichierDomaine) {
      const d = await mesurerRedessin(page, dossier, { fichier: fichierDomaine });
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
    } finally { await studio2.fermer(); }
  }
  return v;
}

/** Toutes les mesures (sans navigateur, puis dans Chromium si `chromium` est donné). */
export async function mesurerEpreuve(options) {
  const v = await mesurerSansNavigateur(options);
  if (options.chromium) Object.assign(v, await mesurerDansNavigateur(options));
  return v;
}
