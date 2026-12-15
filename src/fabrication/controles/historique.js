// Famille « historique » (docs/conception-documents.md, section 10 ; docs/execution.md, « Historique ») : le
// journal des actes du cycle de vie, joué en boîte noire sur chaque entité qui a un workflow.
//  - après chaque transition jouable par un persona (annoncée dans _allowed.transitions, valeurs exigées
//    remplissables), une entrée à son nom : la transition, ou sa décision d'étape pour une transition de circuit ;
//    son nom est celui de l'enregistrement de l'utilisateur au moment de l'acte, et le reste quand il change
//    après (nom figé) ; les valeurs exigées sont copiées (motif) ;
//  - la route …/{id}/_history répond comme la fiche, pour chaque persona : refusée (404, 403) à qui ne lit
//    pas l'enregistrement, portée comprise ;
//  - les valeurs servies ne citent que des membres que la fiche du même persona montre (un membre à none en est
//    absent), et une valeur qui désigne un enregistrement lié est un lien { id, _display }, sans les membres de
//    la cible ;
//  - l'ancien approbateur lit : qui a décidé une étape lit encore l'enregistrement et son historique.
// Le journal d'un enregistrement s'observe sans droits par POST /api/essai/observer (history: true). Les
// attendus se déduisent du modèle et du jeu d'essai, jamais du moteur de référence.
import { cheminDe, dire, droitsSur, niveauMaximal } from './contexte.js';

const MOTIF = 'Motif du contrôle de l\'historique';
const PAR_ETAT = 2;

const A_UN = new Set(['manyToOne', 'oneToOne']);

/**
 * Valeurs exigées par une transition, remplies par le contrôle : un texte, une date, ou pour une relation le
 * premier enregistrement de la cible que voit le persona ; null si l'une ne se remplit pas sans connaître les données.
 */
export async function valeursExigees(modele, e, t, persona, lister) {
  const valeurs = {};
  for (const nom of t.requires ?? []) {
    const m = e.members[nom];
    if (m?.kind === 'attribute' && ['text', 'string'].includes(m.type)) valeurs[nom] = MOTIF;
    else if (m?.kind === 'attribute' && m.type === 'date') valeurs[nom] = '2027-06-15';
    else if (m?.kind === 'relation' && !m.composition && modele.entities[m.target]) {
      const cible = ((await lister(persona, m.target)) ?? [])[0];
      if (!cible) return null;
      valeurs[nom] = A_UN.has(m.relation) ? cible.id : [cible.id];
    } else return null;
  }
  return valeurs;
}

/** Une valeur observée à l'essai ramenée à ce qui a été envoyé : un lien { id, key, _display } à son identifiant. */
const envoyee = (v) => (Array.isArray(v) ? v.map(envoyee) : v && typeof v === 'object' && 'id' in v ? v.id : v);

const resumer = (entrees) => entrees.map((x) => [x.kind, x.transition ?? x.stepLabel ?? x.circuit, x.outcome, x.by?.login].filter((v) => v !== undefined && v !== null).join(' ')).join(' ; ') || 'aucune';

export async function controlerHistorique({ modele, essai, personas, appel, noter, reinitialiser, lister }) {
  const u = modele.app?.auth?.user ?? null;
  const affichage = u ? modele.entities[u.entity]?.display : null;
  // Le nom d'une personne : l'affichage de son enregistrement dans l'entité des utilisateurs (jeu d'essai), sinon
  // le libellé de l'annuaire (persona).
  const lignesUtilisateurs = u ? (essai.data ?? []).filter((b) => b.entity === u.entity).flatMap((b) => b.rows ?? []) : [];
  const nomDe = (persona) => {
    const login = persona.login ?? persona.id;
    const ligne = typeof affichage === 'string' ? lignesUtilisateurs.find((r) => r[u.login] === login) : null;
    return ligne && typeof ligne[affichage] === 'string' ? ligne[affichage] : persona.label;
  };
  // Persona qui peut renommer une personne : écriture sur l'attribut d'affichage de l'entité des utilisateurs.
  const renommeur = typeof affichage === 'string'
    ? personas.find((p) => droitsSur(modele, p.module, u.entity).some((d) => d.update) && niveauMaximal(droitsSur(modele, p.module, u.entity), affichage) === 'write')
    : null;
  let nomFigeControle = false;

  const journal = async (ref, id) => {
    const r = await appel('POST', '/api/essai/observer', { corps: { entity: ref, id, history: true } });
    return Array.isArray(r.corps?.history) ? r.corps.history : null;
  };

  for (const w of modele.workflows ?? []) {
    const ref = w.entity;
    const e = modele.entities[ref];
    await reinitialiser();

    // Lecture : la route répond comme la fiche, pour chaque persona et quelques enregistrements de chaque état.
    const vus = new Map();
    for (const persona of personas) {
      for (const x of (await lister(persona, ref)) ?? []) vus.set(x.id, x);
    }
    const parEtat = new Map();
    for (const x of vus.values()) {
      const liste = parEtat.get(x[w.stateField]) ?? [];
      if (liste.length < PAR_ETAT) liste.push(x);
      parEtat.set(x[w.stateField], liste);
    }
    for (const x of [...parEtat.values()].flat()) {
      for (const persona of personas) {
        const fiche = await appel('GET', `${cheminDe(ref)}/${x.id}`, { persona: persona.id });
        const r = await appel('GET', `${cheminDe(ref)}/${x.id}/_history`, { persona: persona.id });
        const servi = fiche.status !== 200 || (Array.isArray(r.corps?.items) && r.corps.page === 1);
        noter(`${persona.id} : l'historique de « ${x._display ?? x.id} » (${ref}) est servi comme sa fiche (${fiche.status})`,
          r.status === fiche.status && servi, `fiche : ${dire(fiche)}, historique : ${dire(r)}`);
      }
    }

    // Actes : chaque transition annoncée à un persona, jouée une fois, sur un enregistrement qu'il voit.
    for (const persona of personas) {
      const items = await lister(persona, ref);
      if (!items) continue;
      const jouees = new Set();
      for (const x of items) {
        for (const tid of x._allowed?.transitions ?? []) {
          const t = w.transitions.find((tt) => tt.id === tid);
          if (!t || jouees.has(tid)) continue;
          const valeurs = await valeursExigees(modele, e, t, persona, lister);
          if (valeurs === null) continue;
          jouees.add(tid);
          await acte({ persona, ref, x, t, valeurs });
          await reinitialiser();
        }
      }
    }
  }

  async function acte({ persona, ref, x, t, valeurs }) {
    const e = modele.entities[ref];
    const nom = x._display ?? x.id;
    const login = persona.login ?? persona.id;
    const avant = await journal(ref, x.id);
    if (!avant) {
      noter(`${ref} : le journal de « ${nom} » s'observe à l'essai (history)`, false, 'POST /api/essai/observer ne rend pas history');
      return;
    }
    const corps = { _version: x._version, ...(Object.keys(valeurs).length ? { values: valeurs } : {}) };
    const r = await appel('POST', `${cheminDe(ref)}/${x.id}/transitions/${t.id}`, { persona: persona.id, corps });
    // Une transition annoncée peut encore être refusée (garde sur des valeurs que le contrôle ne connaît pas) :
    // la famille « transitions » juge les annonces ; ici, seul un acte fait a une entrée.
    if (r.status < 200 || r.status >= 300) return;
    const apres = (await journal(ref, x.id)) ?? [];
    const nouvelles = apres.slice(avant.length);
    const aSonNom = (k) => nouvelles.find((n) => n.by?.login === login && (k === 'transition' ? n.kind === 'transition' && n.transition === t.id : n.kind === 'step' && ['approved', 'rejected'].includes(n.outcome)));
    const entree = aSonNom('transition') ?? aSonNom('step');
    const quoi = `après « ${t.id} » par ${persona.id} sur « ${nom} » (${ref})`;
    noter(`${quoi}, une entrée d'historique à son nom`, entree, `entrées nouvelles : ${resumer(nouvelles)}`);
    if (!entree) return;
    const attendu = nomDe(persona);
    noter(`${quoi}, l'entrée porte son nom au moment de l'acte (« ${attendu} »)`, entree.by?.label === attendu, `by : ${JSON.stringify(entree.by ?? null)}`);
    noter(`${quoi}, l'entrée est écrite par le moteur (source « engine ») et datée`, entree.source === 'engine' && typeof entree.at === 'string', `source : ${JSON.stringify(entree.source)}, at : ${JSON.stringify(entree.at)}`);

    // Motif : les valeurs exigées sont copiées dans l'entrée (transition, ou décision d'étape).
    if (Object.keys(valeurs).length) {
      const avecValeurs = nouvelles.find((n) => n.by?.login === login && n.values);
      const copiees = Object.entries(valeurs).every(([k, v]) => JSON.stringify(envoyee(avecValeurs?.values?.[k])) === JSON.stringify(v));
      noter(`${quoi}, les valeurs exigées (${Object.keys(valeurs).join(', ')}) sont copiées dans l'entrée`, copiees, `values : ${JSON.stringify(avecValeurs?.values ?? null)}`);
    }

    // Valeurs lues par chaque persona : seulement des membres que sa fiche montre ; un enregistrement lié en lien.
    for (const lecteur of personas) {
      const h = await appel('GET', `${cheminDe(ref)}/${x.id}/_history`, { persona: lecteur.id, requete: { size: 200 } });
      if (h.status !== 200) continue;
      const fiche = await appel('GET', `${cheminDe(ref)}/${x.id}`, { persona: lecteur.id });
      if (fiche.status !== 200) continue;
      const servies = (h.corps.items ?? []).filter((n) => n.values);
      if (!servies.length) continue;
      const enTrop = [...new Set(servies.flatMap((n) => Object.keys(n.values)).filter((k) => !Object.hasOwn(fiche.corps, k)))];
      noter(`${lecteur.id} : les valeurs de l'historique de « ${nom} » ne citent que des membres que sa fiche montre`, enTrop.length === 0, `en trop : ${enTrop.join(', ')}`);
      const liens = servies.flatMap((n) => Object.entries(n.values)).filter(([k]) => e.members[k]?.kind === 'relation');
      const malFormes = liens.filter(([, v]) => [].concat(v ?? []).some((l) => !l || typeof l !== 'object' || Object.keys(l).some((c) => c !== 'id' && c !== '_display')));
      if (liens.length) noter(`${lecteur.id} : un enregistrement lié dans les valeurs de l'historique de « ${nom} » est servi comme un lien { id, _display }`, malFormes.length === 0, `valeurs : ${JSON.stringify(malFormes.slice(0, 2))}`);
    }

    // L'ancien approbateur lit : qui a décidé une étape lit encore l'enregistrement et son historique, y compris
    // quand sa décision a franchi la transition et clos le circuit (dernier accord, refus) : l'entrée trouvée est
    // alors la transition, et la décision d'étape est cherchée parmi les entrées nouvelles.
    if (nouvelles.some((n) => n.kind === 'step' && n.by?.login === login && ['approved', 'rejected'].includes(n.outcome))) {
      const fiche = await appel('GET', `${cheminDe(ref)}/${x.id}`, { persona: persona.id });
      const h = await appel('GET', `${cheminDe(ref)}/${x.id}/_history`, { persona: persona.id });
      noter(`${persona.id}, qui a décidé une étape de « ${nom} » (${ref}), lit encore sa fiche et son historique`, fiche.status === 200 && h.status === 200, `fiche : ${dire(fiche)}, historique : ${dire(h)}`);
    }

    // Nom figé : la personne change de nom après l'acte ; son entrée garde le nom du moment (une fois par jeu).
    if (!nomFigeControle && renommeur) {
      const utilisateur = ((await lister(renommeur, u.entity)) ?? []).find((y) => y[u.login] === login);
      if (utilisateur) {
        const nouveau = `${attendu} (renommé)`;
        const patch = await appel('PATCH', `${cheminDe(u.entity)}/${utilisateur.id}`, { persona: renommeur.id, corps: { [affichage]: nouveau, _version: utilisateur._version } });
        if (patch.status === 200) {
          nomFigeControle = true;
          const relu = ((await journal(ref, x.id)) ?? []).slice(avant.length).find((n) => n.kind === entree.kind && n.by?.login === login);
          noter(`${quoi}, l'entrée garde le nom du moment de l'acte quand la personne est renommée ensuite`, relu?.by?.label === attendu, `by relu : ${JSON.stringify(relu?.by ?? null)}`);
        }
      }
    }
  }
}
