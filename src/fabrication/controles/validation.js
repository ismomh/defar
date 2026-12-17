// Famille « validation » : contraintes des attributs (une valeur fautive par contrainte, refusée en 422
// avec son code) et membres obligatoires réclamés par une création vide.
import { cheminDe, droitsSur, niveauMaximal, dire } from './contexte.js';

const TEXTES = new Set(['text', 'longText', 'richText', 'email', 'phone', 'url']);
const NOMBRES = new Set(['integer', 'decimal', 'amount', 'percent']);

export async function controlerValidation({ modele, personas, entites, appel, noter, reinitialiser }) {
  await reinitialiser();
  for (const ref of entites) {
    const e = modele.entities[ref];
    const persona = personas.find((p) => droitsSur(modele, p.module, ref).some((d) => d.create));
    if (!persona) continue;
    const droits = droitsSur(modele, persona.module, ref);
    const saisissable = (nom, m) => !m.hidden && !m.readOnly && !m.state && !(m.kind === 'attribute' && m.computed) && niveauMaximal(droits, nom) === 'write';
    const fautes = [];
    for (const [nom, m] of Object.entries(e.members)) {
      if (!saisissable(nom, m) || m.kind !== 'attribute') continue;
      if (TEXTES.has(m.type) && m.maxLength) fautes.push([nom, 'x'.repeat(m.maxLength + 1), 'maxLength', `plus de ${m.maxLength} caractères`]);
      if (NOMBRES.has(m.type)) {
        fautes.push([nom, 'douze', 'format', 'un texte à la place d\'un nombre']);
        if (typeof m.min === 'number') fautes.push([nom, m.min - 1, 'min', `en dessous de ${m.min}`]);
        if (typeof m.max === 'number') fautes.push([nom, m.max + 1, 'max', `au-dessus de ${m.max}`]);
        if (m.type === 'integer') fautes.push([nom, 1.5, 'format', 'un nombre à virgule à la place d\'un entier']);
      }
      if (m.type === 'boolean') fautes.push([nom, 'oui', 'format', 'un texte à la place d\'un booléen']);
      if (m.type === 'date') fautes.push([nom, '2027-02-30', 'format', 'une date qui n\'existe pas']);
      if (m.type === 'datetime') fautes.push([nom, 'demain matin', 'format', 'un texte à la place d\'une date et heure']);
      if (m.type === 'time') fautes.push([nom, '25:99', 'format', 'une heure qui n\'existe pas']);
      if (m.type === 'enum') fautes.push([nom, '__VALEUR_INCONNUE__', 'format', 'une valeur hors de l\'énumération']);
      if (m.type === 'email') fautes.push([nom, 'pas-une-adresse', 'format', 'une adresse électronique mal formée']);
      if (m.type === 'url') fautes.push([nom, 'pas une adresse', 'format', 'une adresse web mal formée']);
    }
    for (const [nom, valeur, code, quoi] of fautes) {
      const r = await appel('POST', cheminDe(ref), { persona: persona.id, corps: { [nom]: valeur } });
      const trouvee = r.status === 422 && (r.corps?.errors ?? []).some((x) => x.path === nom && x.code === code);
      noter(`${ref}.${nom} : ${quoi} est refusé (422, ${code})`, trouvee, `réponse : ${dire(r)}${r.status === 422 ? ` — erreurs : ${JSON.stringify((r.corps.errors ?? []).map((x) => `${x.path}:${x.code}`))}` : ''}`);
      if (r.status >= 200 && r.status < 300) await reinitialiser();
    }
    // Création vide : chaque membre obligatoire, saisissable et sans valeur par défaut est réclamé. La relation
    // directe d'un cloisonnement (dataScope d'un seul segment) prend d'office la structure de l'utilisateur.
    const directe = e.behaviors?.dataScope?.length === 1 ? e.behaviors.dataScope[0] : null;
    const obligatoires = Object.entries(e.members).filter(([nom, m]) => m.required && m.default === undefined && nom !== directe && saisissable(nom, m)).map(([nom]) => nom);
    if (obligatoires.length) {
      const r = await appel('POST', cheminDe(ref), { persona: persona.id, corps: {} });
      const reclames = new Set((r.corps?.errors ?? []).filter((x) => x.code === 'required').map((x) => x.path));
      const oublies = obligatoires.filter((nom) => !reclames.has(nom));
      noter(`${ref} : une création vide réclame tous les membres obligatoires (${obligatoires.join(', ')})`, r.status === 422 && oublies.length === 0, `réponse : ${dire(r)}${oublies.length ? ` — non réclamés : ${oublies.join(', ')}` : ''}`);
      if (r.status >= 200 && r.status < 300) await reinitialiser();
    }
  }
}
