// Famille « validation » : contraintes des attributs (une valeur fautive par contrainte, refusée en 422
// avec son code), à la création et à la modification ; membres obligatoires réclamés par une création vide et par une
// transition ; doublons ; contraintes entre attributs et règles exprimées (contraintes.js), violées puis respectées.
import { cheminDe, droitsSur, niveauMaximal, dire } from './contexte.js';
import { auDelaDe, casDesContraintes, porteLErreur, texteHorsForme } from './contraintes.js';

const TEXTES = new Set(['text', 'longText', 'richText', 'email', 'phone', 'url']);
const TEMPS = new Set(['date', 'datetime', 'time']);
const A_UN = new Set(['manyToOne', 'oneToOne']);
const NOMBRES = new Set(['integer', 'decimal', 'amount', 'percent']);

export async function controlerValidation({ modele, personas, entites, appel, noter, reinitialiser, lister }) {
  await reinitialiser();
  const fuseau = modele.app?.locale?.timezone ?? 'UTC';
  const maintenant = Date.parse((await appel('GET', '/api/essai/horloge', {})).corps?.instant ?? '') || Date.now();
  const erreursDe = (r) => (r.status === 422 ? ` — erreurs : ${JSON.stringify((r.corps?.errors ?? []).map((x) => `${x.path}:${x.code}`))}` : '');

  for (const ref of entites) {
    const e = modele.entities[ref];
    // Parmi les personas qui créent, celui qui saisit le plus de membres : il atteint le plus de contraintes.
    const etendue = (p) => Object.keys(e.members).filter((nom) => niveauMaximal(droitsSur(modele, p.module, ref), nom) === 'write').length;
    const [persona] = personas.filter((p) => droitsSur(modele, p.module, ref).some((d) => d.create)).sort((a, b) => etendue(b) - etendue(a));
    if (!persona) continue;
    const droits = droitsSur(modele, persona.module, ref);
    const saisissable = (nom, m) => !m.hidden && !m.readOnly && !m.state && !(m.kind === 'attribute' && m.computed) && niveauMaximal(droits, nom) === 'write';
    const fautes = [];
    for (const [nom, m] of Object.entries(e.members)) {
      if (m.maxItems !== undefined && saisissable(nom, m)) fautes.push([nom, Array.from({ length: m.maxItems + 1 }, () => ({})), 'maxItems', `plus de ${m.maxItems} lignes`]);
      if (!saisissable(nom, m) || m.kind !== 'attribute') continue;
      if (m.pattern) {
        const hors = texteHorsForme(m);
        if (hors !== null) fautes.push([nom, hors, 'pattern', 'un texte qui n\'a pas la forme attendue']);
      }
      if (TEXTES.has(m.type) && m.maxLength) fautes.push([nom, 'x'.repeat(m.maxLength + 1), 'maxLength', `plus de ${m.maxLength} caractères`]);
      if (NOMBRES.has(m.type)) {
        fautes.push([nom, 'douze', 'format', 'un texte à la place d\'un nombre']);
        if (typeof m.min === 'number') fautes.push([nom, m.min - 1, 'min', `en dessous de ${m.min}`]);
        if (typeof m.max === 'number') fautes.push([nom, m.max + 1, 'max', `au-dessus de ${m.max}`]);
        if (m.scale !== undefined) fautes.push([nom, Number(`1.${'0'.repeat(m.scale)}1`), 'format', `plus de ${m.scale} décimale(s)`]);
        // Au-delà de quinze chiffres, un nombre JSON n'est plus exact : la limite n'est pas exercée.
        if (m.precision !== undefined && m.precision <= 14) fautes.push([nom, 10 ** (m.precision - (m.scale ?? 0)), 'format', `plus de ${m.precision} chiffres`]);
        if (m.type === 'integer') fautes.push([nom, 1.5, 'format', 'un nombre à virgule à la place d\'un entier']);
      }
      if (m.type === 'boolean') fautes.push([nom, 'oui', 'format', 'un texte à la place d\'un booléen']);
      if (m.type === 'date') fautes.push([nom, '2027-02-30', 'format', 'une date qui n\'existe pas']);
      if (m.type === 'datetime') fautes.push([nom, 'demain matin', 'format', 'un texte à la place d\'une date et heure']);
      if (m.type === 'time') fautes.push([nom, '25:99', 'format', 'une heure qui n\'existe pas']);
      if (TEMPS.has(m.type)) {
        for (const [borne, sens, code, quoi] of [[m.min, -1, 'min', 'avant'], [m.max, 1, 'max', 'après']]) {
          const valeur = borne === undefined ? null : auDelaDe(m.type, borne, sens, fuseau);
          if (valeur !== null) fautes.push([nom, valeur, code, `${quoi} ${borne}`]);
        }
        // Deux jours avant, pour ne rien devoir au fuseau.
        if (m.notInPast && m.type !== 'time') fautes.push([nom, new Date(maintenant - 2 * 86_400_000).toISOString().slice(0, m.type === 'date' ? 10 : 24), 'notInPast', 'une valeur dans le passé']);
      }
      if (m.type === 'phone') fautes.push([nom, 'pas un numéro', 'format', 'un numéro de téléphone mal formé']);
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

    // Doublons : la valeur d'un enregistrement que le persona voit, seule (unique, clé) ou combinée (contrainte unique).
    const visibles = (await lister(persona, ref)) ?? [];
    const uniques = [
      ...Object.entries(e.members).filter(([, m]) => m.kind === 'attribute' && m.unique).map(([nom]) => [nom]),
      ...(e.constraints ?? []).filter((c) => c.rule === 'unique').map((c) => c.fields),
    ];
    for (const noms of uniques) {
      if (noms.some((n) => !saisissable(n, e.members[n]) || (e.members[n].kind === 'relation' && !A_UN.has(e.members[n].relation)))) continue;
      const x = visibles.find((y) => noms.every((n) => y[n] !== undefined && y[n] !== null && y[n] !== ''));
      if (!x) continue;
      const corps = Object.fromEntries(noms.map((n) => [n, x[n]?.id ?? x[n]]));
      const r = await appel('POST', cheminDe(ref), { persona: persona.id, corps });
      noter(`${ref} : ${noms.length > 1 ? `une combinaison déjà prise (${noms.join(', ')})` : `une valeur de ${noms[0]} déjà prise`} est refusée (422, unique)`, r.status === 422 && porteLErreur(r, { path: noms[0], code: 'unique' }), `réponse : ${dire(r)}${erreursDe(r)}`);
      if (r.status >= 200 && r.status < 300) await reinitialiser();
    }

    // Contraintes entre attributs et règles exprimées : une combinaison qui viole, une qui respecte.
    const etats = Object.fromEntries(modele.workflows.filter((w) => w.entity === ref).map((w) => [w.stateField, w.initial]));
    const cas = casDesContraintes(modele, ref, { saisissable: (nom) => Boolean(e.members[nom]) && saisissable(nom, e.members[nom]), etats, maintenant });
    for (const { quoi, erreur, faute, juste } of cas) {
      const r = await appel('POST', cheminDe(ref), { persona: persona.id, corps: faute });
      noter(`${ref} : ${quoi} ; ${JSON.stringify(faute)} est refusé (422, ${erreur.code})`, r.status === 422 && porteLErreur(r, erreur), `réponse : ${dire(r)}${erreursDe(r)}`);
      if (r.status >= 200 && r.status < 300) await reinitialiser();
      if (!juste) continue;
      const s = await appel('POST', `${cheminDe(ref)}/validate`, { persona: persona.id, corps: juste });
      noter(`${ref} : ${quoi} ; ${JSON.stringify(juste)} n'est pas refusé pour ce motif`, s.status === 200 && !porteLErreur(s, erreur), `réponse : ${dire(s)} ${JSON.stringify(s.corps?.errors ?? [])}`);
    }

    // Modification : les mêmes refus, une faute par code et chaque contrainte entre attributs.
    // Une structure ne se modifie pas toujours par qui y est rattaché (403 avant la validation) : elle est laissée de côté.
    let x = ref === modele.organization?.entity ? null : visibles.find((y) => y._allowed?.update);
    if (x) {
      const parCode = new Map(fautes.map(([nom, valeur, code, quoi]) => [code, { quoi: `${nom}, ${quoi}`, bref: true, erreur: { path: nom, code }, faute: { [nom]: valeur } }]));
      for (const { quoi, bref, erreur, faute } of [...parCode.values(), ...cas.filter((c) => !Object.keys(etats).length || c.erreur.code !== 'requiredIf')]) {
        // Un contrôle ne se rejoue que si une valeur change.
        if (Object.entries(faute).every(([n, v]) => JSON.stringify(x[n] ?? null) === JSON.stringify(v))) continue;
        const r = await appel('PATCH', `${cheminDe(ref)}/${x.id}`, { persona: persona.id, corps: { ...faute, _version: x._version } });
        noter(`${ref}, modification : ${quoi}${bref ? '' : ` ; ${JSON.stringify(faute)}`} est refusé (422, ${erreur.code})`, r.status === 422 && porteLErreur(r, erreur), `réponse : ${dire(r)}${erreursDe(r)}`);
        if (r.status >= 200 && r.status < 300) {
          // Les identifiants changent avec le jeu d'essai rechargé.
          await reinitialiser();
          x = ((await lister(persona, ref)) ?? []).find((y) => y._allowed?.update);
          if (!x) break;
        }
      }
    }
  }

  // Valeurs exigées par une transition : annoncée, elle se refuse sans elles.
  for (const w of modele.workflows) {
    const e = modele.entities[w.entity];
    const jouees = new Set();
    for (const persona of personas) {
      for (const x of (await lister(persona, w.entity)) ?? []) {
        for (const tid of x._allowed?.transitions ?? []) {
          const t = w.transitions.find((y) => y.id === tid);
          const exigees = (t?.requires ?? []).filter((nom) => e.members[nom] && (x[nom] === undefined || x[nom] === null || x[nom] === '' || (Array.isArray(x[nom]) && !x[nom].length)));
          if (!exigees.length || jouees.has(tid)) continue;
          jouees.add(tid);
          const r = await appel('POST', `${cheminDe(w.entity)}/${x.id}/transitions/${tid}`, { persona: persona.id, corps: { _version: x._version } });
          noter(`${w.entity} : « ${tid} » se refuse sans ${exigees.join(', ')} (422, required)`, r.status === 422 && exigees.every((nom) => porteLErreur(r, { path: nom, code: 'required' })), `réponse : ${dire(r)}${erreursDe(r)}`);
          if (r.status >= 200 && r.status < 300) await reinitialiser();
        }
      }
    }
  }
}
