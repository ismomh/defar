// Famille « fichiers » : dépôt, lecture et rattachement des fichiers joints (docs/execution.md, POST et GET /api/files),
// pour chaque entité qui a un attribut file ou image qu'un persona peut remplir en créant :
//  - un fichier déposé n'est lu que par son déposant tant qu'aucun enregistrement ne le porte ;
//  - un type non admis (accept) ou une taille excessive (maxSize) est refusé au dépôt, et aussi au rattachement d'un
//    fichier déposé sans nommer l'attribut ;
//  - personne ne rattache un fichier qu'il ne lit pas : ce serait se le faire servir par son propre enregistrement ;
//  - rattaché, il est lu par qui lit l'attribut sur l'enregistrement, et par personne d'autre.
// Les spécimens de signature (renderOnly) relèvent de la famille « documents ».
import { cheminDe, dire, droitsSur, niveauMaximal } from './contexte.js';
import { tailleMaximale } from '../../fichiers-admis.js';

const CONTENU = Buffer.from('%PDF-1.4 fichier de contrôle').toString('base64');
/** Au-delà, l'envoi coûterait plus qu'il n'apprend : la limite n'est pas exercée. */
const TAILLE_EXERCEE = 10 * 1024 ** 2;

/** Nom et type d'un fichier que l'attribut admet. */
function admis(m) {
  const a = m.accept?.[0] ?? (m.type === 'image' ? 'image/png' : 'application/pdf');
  if (a.startsWith('.')) return { name: `controle${a}`, contentType: 'application/octet-stream' };
  return { name: 'controle', contentType: a.endsWith('/*') ? a.replace('*', 'png') : a };
}

const erreurSur = (r, nom, code) => r.status === 422 && (r.corps?.errors ?? []).some((x) => x.path === nom && x.code === code);
const erreurs = (r) => `${dire(r)} ${JSON.stringify((r.corps?.errors ?? []).map((x) => `${x.path}:${x.code}`))}`;

export async function controlerFichiers({ modele, personas, entites, appel, noter, reinitialiser, lister }) {
  await reinitialiser();
  const taillesExercees = new Set();
  for (const ref of entites) {
    const deposer = (persona, corps) => appel('POST', '/api/files', { persona: persona.id, corps: { content: CONTENU, ...corps } });
    const lire = (persona, id) => appel('GET', `/api/files/${id}`, { persona: persona.id });
    const creer = async (persona, valeurs) => {
      const r = await appel('POST', cheminDe(ref), { persona: persona.id, corps: valeurs });
      if (r.status >= 200 && r.status < 300) await reinitialiser();
      return r;
    };
    for (const [nom, m] of Object.entries(modele.entities[ref].members)) {
      if (m.kind !== 'attribute' || !['file', 'image'].includes(m.type) || m.renderOnly || m.readOnly || m.computed || m.hidden) continue;
      const auteurs = personas.filter((p) => {
        const droits = droitsSur(modele, p.module, ref);
        return droits.some((d) => d.create) && niveauMaximal(droits, nom) === 'write';
      });
      const [auteur, autre] = auteurs;
      if (!auteur) continue;

      const depot = await deposer(auteur, { ...admis(m), entity: ref, attribute: nom });
      if (!noter(`${auteur.id} dépose un fichier pour ${ref}.${nom}`, depot.status === 201 && depot.corps?.id, `réponse : ${dire(depot)}`)) continue;
      const { id } = depot.corps;
      for (const persona of personas) {
        const attendu = persona === auteur ? 200 : 404;
        const r = await lire(persona, id);
        noter(`${persona.id} ${attendu === 200 ? 'relit' : 'ne lit pas'} le fichier déposé pour ${ref}.${nom} par ${auteur.id} et porté par aucun enregistrement (${attendu})`, r.status === attendu, `réponse : ${dire(r)}`);
      }
      if (autre) {
        const r = await creer(autre, { [nom]: { id } });
        noter(`${autre.id} ne rattache pas à ${ref}.${nom} un fichier de ${auteur.id} qu'il ne lit pas (422, format)`, erreurSur(r, nom, 'format'), `réponse : ${erreurs(r)}`);
      }

      if (m.accept?.length) {
        const interdit = { name: 'controle.interdit', contentType: 'application/x-defar-controle' };
        const r = await deposer(auteur, { ...interdit, entity: ref, attribute: nom });
        noter(`${ref}.${nom} : un fichier d'un type non admis est refusé au dépôt (422, format)`, erreurSur(r, nom, 'format'), `réponse : ${erreurs(r)}`);
        const libre = await deposer(auteur, interdit);
        const s = await creer(auteur, { [nom]: { id: libre.corps?.id } });
        noter(`${ref}.${nom} : un fichier d'un type non admis, déposé sans nommer l'attribut, est refusé au rattachement (422, format)`, libre.status === 201 && erreurSur(s, nom, 'format'), `dépôt : ${dire(libre)}, rattachement : ${erreurs(s)}`);
      }
      const maximum = tailleMaximale(m.maxSize);
      if (maximum <= TAILLE_EXERCEE && !taillesExercees.has(m.maxSize)) {
        taillesExercees.add(m.maxSize);
        const content = Buffer.alloc(maximum + 1).toString('base64');
        const r = await deposer(auteur, { ...admis(m), content, entity: ref, attribute: nom });
        noter(`${ref}.${nom} : un fichier de plus de ${m.maxSize} est refusé au dépôt (422, max)`, erreurSur(r, nom, 'max'), `réponse : ${erreurs(r)}`);
      }

      // Rattaché à un enregistrement existant : lu comme l'attribut de sa fiche.
      let porteur = null;
      for (const persona of auteurs) {
        for (const x of (await lister(persona, ref)) ?? []) {
          if (!x._allowed?.update) continue;
          const f = await deposer(persona, { ...admis(m), entity: ref, attribute: nom });
          const r = await appel('PATCH', `${cheminDe(ref)}/${x.id}`, { persona: persona.id, corps: { [nom]: { id: f.corps?.id }, _version: x._version } });
          if (r.status === 200) porteur = { persona, x, id: f.corps.id };
          break;
        }
        if (porteur) break;
      }
      if (porteur) {
        for (const persona of personas.filter((p) => p !== porteur.persona)) {
          const fiche = await appel('GET', `${cheminDe(ref)}/${porteur.x.id}`, { persona: persona.id });
          const attendu = fiche.status === 200 && fiche.corps?.[nom]?.id === porteur.id ? 200 : 404;
          const r = await lire(persona, porteur.id);
          noter(`${persona.id} ${attendu === 200 ? 'lit' : 'ne lit pas'} le fichier de ${ref}.${nom} porté par « ${porteur.x._display ?? porteur.x.id} », comme sa fiche (${attendu})`, r.status === attendu, `fiche : ${dire(fiche)}, fichier : ${dire(r)}`);
        }
      }
      await reinitialiser();
    }
  }
}
