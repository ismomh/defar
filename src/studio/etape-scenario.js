// Étape d'un scénario en formulaire (docs/conception-ecrans-scenarios.md, section 6), calcul pur : à partir du
// vocabulaire du module, de l'étape d'origine et des valeurs lues, `decrireEtape` rend à la fois les champs à montrer et
// l'étape qu'ils écrivent. La même fonction dessine et relit : un champ montré est un champ écrit. Tout ce que le studio
// ne sait pas encore modifier (constat d'historique, filtre d'une liste, fichier…) reste tel quel dans l'étape.

const egal = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const estObjet = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const vide = (v) => v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length);

export const GESTES = [
  { valeur: 'transition', libelle: 'Déclencher une action' }, { valeur: 'create', libelle: 'Créer un enregistrement' }, { valeur: 'update', libelle: 'Modifier un enregistrement' },
  { valeur: 'delete', libelle: 'Supprimer un enregistrement' }, { valeur: 'read', libelle: 'Ouvrir un enregistrement' }, { valeur: 'list', libelle: 'Consulter une liste' }, { valeur: 'wait', libelle: 'Laisser passer du temps' },
];
const gesteDe = (e) => (e?.create !== undefined ? 'create' : GESTES.map((g) => g.valeur).find((g) => e?.[g] !== undefined) ?? null);
/** Ce qu'on peut attendre de chaque geste : le moteur n'observe pas d'enregistrement après une liste ou un délai. */
const ATTENTES = {
  create: ['values', 'refused', 'awaiting', 'notified', 'can'], transition: ['values', 'refused', 'awaiting', 'notified', 'can'], update: ['values', 'refused', 'awaiting', 'notified', 'can'],
  read: ['values', 'refused', 'awaiting', 'can'], delete: ['refused', 'notified'], list: ['refused', 'count'], wait: ['notified'],
};
const DUREES = [['jours', /^P(\d+)D$/, (n) => `P${n}D`], ['heures', /^PT(\d+)H$/, (n) => `PT${n}H`], ['minutes', /^PT(\d+)M$/, (n) => `PT${n}M`], ['semaines', /^P(\d+)W$/, (n) => `P${n}W`]];

/** Nom technique d'un enregistrement (« Demande Awa » → demande-awa), ou null. */
export function nomTechnique(texte) {
  const n = String(texte ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48).replace(/-+$/, '');
  return !n ? null : /^[a-z]/.test(n) ? n : `n-${n}`;
}
const nomLisible = (n) => String(n).replaceAll('-', ' ');

/** Enregistrements qu'une étape à cette position peut désigner par leur nom : [{ nom, cle (objet), etape? }], le dernier d'abord. */
export function nomsDuScenario(scenario, position, module) {
  const cle = (ref) => (String(ref).includes(':') ? String(ref) : `${module}:${ref}`);
  const noms = (scenario.given ?? []).flatMap((j) => (j.rows ?? []).filter((l) => l?._ref).map((l) => ({ nom: l._ref, cle: cle(j.entity) })));
  (scenario.steps ?? []).slice(0, position).forEach((e, i) => { if (e.create && e.name) noms.push({ nom: e.name, cle: cle(e.create), etape: i }); });
  return noms.reverse();
}

/** Pose, garde ou retire une valeur : un champ laissé vide n'efface pas un « vide » que l'étape écrivait déjà. */
function poser(cible, nom, valeur, ancienne) {
  if (!vide(valeur) || valeur === false) cible[nom] = valeur;
  else if (vide(ancienne) && ancienne !== undefined) cible[nom] = ancienne;
  else delete cible[nom];
}

/** Valeur qu'un champ ne sait pas montrer (fichier d'essai, lignes dans des lignes) : gardée telle quelle. */
const horsForme = (c, v) => Boolean(c.lecture) || (estObjet(v) && c.type !== 'relation') || (Array.isArray(v) && c.type !== 'relations');

/**
 * Étape décrite : { groupes: [{ cle, titre?, replie?, plein?, champs }], etape, erreur? }.
 * - `voc` : vocabulaire du module (GET /api/scenarios/vocabulaire) ; `scenario` : le scénario tel qu'il est écrit ;
 * - `position` : rang de l'étape ; `nouvelle` : elle s'insère à cette position ;
 * - `lire(nom, defaut)` : valeur actuelle d'un champ, ou `defaut` s'il n'a pas encore été montré.
 * Un champ : { nom, type, label, valeur, options?, requis?, aide?, placeholder?, recharger?, long? } ; type « relations » : cases.
 */
export function decrireEtape({ voc, module, scenario, position, nouvelle = false }, lire) {
  const origine = nouvelle ? {} : scenario.steps[position];
  const precedente = (scenario.steps ?? [])[position - 1];
  const noms = nomsDuScenario(scenario, position, module);
  const objets = voc.objets.map((o) => ({ valeur: o.ref, libelle: o.label }));
  const parCle = (cle) => voc.objets.find((o) => o.cle === cle) ?? null;
  const parRef = (ref) => voc.objets.find((o) => o.ref === ref || o.cle === ref) ?? null;
  let erreur = null;
  const refuser = (texte) => { erreur ??= texte; };

  // ---- Le geste : qui, quoi, sur quoi
  const gesteOrigine = gesteDe(origine);
  const geste = lire('geste', gesteOrigine ?? (noms.length ? 'transition' : 'create'));
  const enTete = [{ nom: 'geste', type: 'choix', label: 'Geste', valeur: geste, options: GESTES, requis: true, recharger: true }];
  let qui = null;
  if (geste !== 'wait') {
    qui = lire('qui', origine.as ?? precedente?.as ?? voc.personas[0]?.valeur ?? null);
    enTete.unshift({ nom: 'qui', type: 'choix', label: 'Qui agit', valeur: qui, options: voc.personas, requis: true, placeholder: 'Choisir une personne' });
    if (!qui) refuser('Choisissez qui agit.');
  }
  let o = null;
  let cible;
  let base = geste === gesteOrigine ? structuredClone(origine) : { ...(origine.label ? { label: origine.label } : {}) };
  if (geste === 'create' || geste === 'list') {
    const ref = lire('objet', origine.create ?? origine.list ?? objets.find((x) => parRef(x.valeur).transitions.length)?.valeur ?? objets[0]?.valeur ?? null);
    o = parRef(ref);
    enTete.push({ nom: 'objet', type: 'choix', label: geste === 'create' ? 'Objet à créer' : 'Liste de', valeur: ref, options: objets, requis: true, placeholder: 'Choisir un objet', recharger: true });
    if (!ref) refuser('Choisissez un objet.');
    if (base[geste] !== ref) base = { ...(base.label ? { label: base.label } : {}), [geste]: ref };
  } else if (geste !== 'wait') {
    const choix = [
      ...noms.map((n) => ({ valeur: n.nom, libelle: `${nomLisible(n.nom)} (${parCle(n.cle)?.label ?? n.cle}${n.etape === undefined ? '' : `, étape ${n.etape + 1}`})`, objet: n.cle })),
      ...voc.objets.flatMap((x) => x.enregistrements.map((e) => ({ valeur: e.valeur, libelle: `${e.libelle} (${x.label}, jeu d'essai)`, objet: x.cle }))),
    ];
    const ancienne = origine.on ?? origine.update ?? origine.delete ?? origine.read;
    const lue = lire('cible', ancienne ?? noms[0]?.nom ?? null);
    const choisi = choix.find((x) => egal(x.valeur, lue));
    if (lue !== null && !choisi) choix.unshift({ valeur: lue, libelle: typeof lue === 'string' ? nomLisible(lue) : String(lue.key), objet: estObjet(lue) ? (String(lue.entity).includes(':') ? lue.entity : `${module}:${lue.entity}`) : null });
    cible = (choisi ?? choix[0])?.valeur;
    if (lue === null) cible = undefined;
    o = parCle(lue === null ? null : (choisi ?? choix[0]).objet);
    enTete.push({ nom: 'cible', type: 'choix', label: 'Sur quel enregistrement', valeur: lue === null ? null : (choisi ?? choix[0]).valeur, options: choix, requis: true, placeholder: 'Choisir un enregistrement', recharger: true, ...(noms.length ? {} : { aide: 'Un enregistrement créé par une étape précédente se choisit ici par son nom.' }) });
    if (cible === undefined) refuser('Choisissez l\'enregistrement.');
    base[geste === 'transition' ? 'on' : geste] = cible;
  }
  if (qui) base.as = qui;

  const memeObjet = geste === gesteOrigine && (geste === 'create' || geste === 'list' ? egal(base[geste], origine[geste]) : true);
  if (geste === 'transition' || geste === 'create') {
    const t = lire('transition', memeObjet ? origine.transition ?? null : null);
    const options = [...(o?.transitions ?? [])];
    if (t && !options.some((x) => x.valeur === t) && t === origine.transition) options.unshift({ valeur: t, libelle: t });
    const valeur = options.some((x) => x.valeur === t) ? t : null;
    if (geste === 'transition') {
      enTete.push({ nom: 'transition', type: 'choix', label: 'Action', valeur, options, requis: true, placeholder: options.length ? 'Choisir une action' : 'Cet objet n\'a pas de cycle de vie' });
      if (!valeur) refuser('Choisissez l\'action.');
    } else if (options.length) enTete.push({ nom: 'transition', type: 'choix', label: 'Puis, dans le même geste', valeur, options, placeholder: 'Rien de plus' });
    if (valeur) base.transition = valeur; else delete base.transition;
  }
  if (geste === 'create') {
    const pris = new Set([...voc.noms, ...noms.map((n) => n.nom), ...(scenario.steps ?? []).filter((_e, i) => nouvelle || i !== position).map((e) => e.create && e.name).filter(Boolean)]);
    let propose = nomTechnique(o?.label);
    for (let i = 2; propose && pris.has(propose); i += 1) propose = `${nomTechnique(o.label)}-${i}`;
    const texte = lire('nom', memeObjet && !nouvelle ? (origine.name ? nomLisible(origine.name) : null) : propose && nomLisible(propose));
    const nom = nomTechnique(texte);
    enTete.push({ nom: 'nom', type: 'texte', label: 'Son nom dans le scénario', valeur: texte, aide: 'Les étapes suivantes le désignent ainsi. Ex. demande Awa' });
    if (nom && nom !== origine.name && pris.has(nom)) refuser(`« ${nomLisible(nom)} » désigne déjà un autre enregistrement.`);
    if (nom) base.name = nom; else delete base.name;
  }
  if (geste === 'list') {
    const s = lire('recherche', memeObjet ? origine.search ?? null : null);
    enTete.push({ nom: 'recherche', type: 'texte', label: 'Texte cherché', valeur: s });
    if (s) base.search = s; else delete base.search;
  }
  if (geste === 'wait') {
    const d = DUREES.find(([, motif]) => motif.test(origine.wait ?? '')) ?? null;
    const n = lire('duree', d ? Number(d[1].exec(origine.wait)[1]) : null);
    const unite = lire('unite', d?.[0] ?? 'jours');
    const libre = origine.wait && !d && n === null;
    enTete.push({ nom: 'duree', type: 'nombre', label: 'Durée', valeur: n, ...(libre ? { aide: `Vide : la durée écrite est gardée (${origine.wait}).` } : {}) }, { nom: 'unite', type: 'choix', label: 'Unité', valeur: unite, options: DUREES.map(([u]) => ({ valeur: u, libelle: u })), requis: true });
    if (n !== null) { if (!Number.isInteger(n) || n < 1) refuser('La durée est un nombre entier, au moins 1.'); else base.wait = DUREES.find(([u]) => u === unite)[2](n); } else if (!libre) refuser('Donnez la durée.');
  }
  const groupes = [{ cle: 'geste', champs: enTete }];

  // ---- Les valeurs saisies
  const optionsAvecNoms = (c) => (c.cible ? [...noms.filter((n) => n.cle === c.cible).map((n) => ({ valeur: { ref: n.nom }, libelle: `${nomLisible(n.nom)} (créé dans le scénario)` })), ...c.options] : c.options);
  const champDe = (c, nom, valeur, extra = {}) => ({ nom, type: c.type, label: c.label, valeur, ...(c.long ? { long: true } : {}), ...(c.options ? { options: optionsAvecNoms(c) } : {}), ...(c.requis ? { obligatoire: true } : {}), ...extra });
  const gardes = [];
  if (['create', 'update', 'transition'].includes(geste) && o) {
    const avant = memeObjet ? origine.with ?? {} : {};
    const avec = structuredClone(avant);
    const champs = [];
    for (const c of o.champs) {
      const nom = `v_${o.ref}_${c.nom}`;
      // L'état change par une action : il ne se montre que si l'étape essaie déjà de l'écrire.
      if (c.etat && avant[c.nom] === undefined) continue;
      if (c.type === 'lignes') {
        const lignes = avant[c.nom] ?? [];
        const n = Math.max(0, Math.min(20, Number(lire(`${nom}_n`, lignes.length || null) ?? 0) || 0));
        champs.push({ nom: `${nom}_n`, type: 'nombre', label: `${c.label} : nombre de lignes`, valeur: n || null, recharger: true });
        const nouvelles = Array.from({ length: n }, (_x, i) => {
          const ligne = structuredClone(lignes[i] ?? {});
          for (const l of c.champs) {
            if (l.type === 'lignes') continue;
            if (horsForme(l, lignes[i]?.[l.nom])) { if (lignes[i]?.[l.nom] !== undefined) gardes.push(`${c.label}, ligne ${i + 1} : ${l.label}`); continue; }
            const v = lire(`${nom}_${i}_${l.nom}`, lignes[i]?.[l.nom] ?? null);
            champs.push(champDe(l, `${nom}_${i}_${l.nom}`, v, { label: `Ligne ${i + 1} : ${l.label}` }));
            poser(ligne, l.nom, v, lignes[i]?.[l.nom]);
          }
          return ligne;
        });
        poser(avec, c.nom, nouvelles, avant[c.nom]);
        continue;
      }
      if (horsForme(c, avant[c.nom])) { if (avant[c.nom] !== undefined) gardes.push(c.label); continue; }
      const v = lire(nom, avant[c.nom] ?? null);
      champs.push(champDe(c, nom, v));
      poser(avec, c.nom, v, avant[c.nom]);
    }
    if (Object.keys(avec).length) base.with = avec; else if (geste === 'create') base.with = {}; else delete base.with;
    if (geste === 'update' && !base.with) refuser('Changez au moins une valeur.');
    if (champs.length) groupes.push({ cle: 'valeurs', titre: geste === 'create' ? 'Valeurs saisies' : geste === 'update' ? 'Valeurs changées' : 'Valeurs saisies avec l\'action', replie: geste === 'transition', plein: Boolean(Object.keys(avec).length), aide: geste === 'create' ? null : 'Seuls les champs remplis partent avec l\'étape.', champs });
  }

  // ---- Ce qu'on attend
  const xa = geste === gesteOrigine && memeObjet ? origine.expect ?? {} : {};
  const x = structuredClone(xa);
  const admises = ATTENTES[geste] ?? [];
  if (admises.includes('values') && o) {
    // Un membre renvoie au champ de saisie du même nom quand il en partage les choix.
    const membres = o.membres.map((m) => (m.champ ? { ...o.champs.find((c) => c.nom === m.champ), nom: m.nom } : m)).filter((m) => m.label);
    const connues = Object.entries(xa.values ?? {}).filter(([m, v]) => { const d = membres.find((y) => y.nom === m); return d && !horsForme(d, v); });
    const autres = Object.entries(xa.values ?? {}).filter(([m]) => !connues.some(([c]) => c === m));
    gardes.push(...autres.map(([m]) => m));
    const valeurs = Object.fromEntries(autres);
    const champs = [];
    for (let i = 0; i < 40; i += 1) {
      const m = lire(`xm_${i}`, connues[i]?.[0] ?? null);
      champs.push({ nom: `xm_${i}`, type: 'choix', label: i ? 'Autre champ attendu' : 'Champ attendu', valeur: m, options: membres.map((y) => ({ valeur: y.nom, libelle: y.label })), placeholder: 'Aucun', recharger: true });
      const d = membres.find((y) => y.nom === m);
      if (d) {
        const avant = connues[i]?.[0] === m ? connues[i][1] : undefined;
        const v = lire(`xv_${i}_${m}`, avant ?? null);
        champs.push(champDe({ ...d, requis: false }, `xv_${i}_${m}`, v, { label: `${d.label} attendu`, aide: 'Vide : on attend que ce champ soit vide.' }));
        valeurs[m] = vide(v) && v !== false ? (avant !== undefined && vide(avant) ? avant : null) : v;
      } else if (i >= connues.length) break;
    }
    // L'ordre écrit est gardé ; les valeurs ajoutées suivent.
    const ordre = [...Object.keys(xa.values ?? {}).filter((k) => Object.hasOwn(valeurs, k)), ...Object.keys(valeurs).filter((k) => !Object.hasOwn(xa.values ?? {}, k))];
    if (ordre.length) x.values = Object.fromEntries(ordre.map((k) => [k, valeurs[k]])); else delete x.values;
    groupes.push({ cle: 'attendu-valeurs', titre: 'Ce qu\'on lit ensuite', replie: true, plein: Boolean(connues.length || champs.length > 1), champs });
  }
  if (admises.includes('refused')) {
    const r = lire('refus', xa.refused || null);
    // Les raisons de l'objet visé d'abord ; « quelle que soit la raison » reste la dernière.
    const options = [...(o?.refus ?? []), ...voc.raisons];
    if (r && !options.some((y) => y.valeur === r)) options.unshift({ valeur: r, libelle: `autre raison (${r})` });
    groupes.push({ cle: 'attendu-refus', titre: 'Refus', replie: true, plein: Boolean(r), champs: [{ nom: 'refus', type: 'choix', label: 'L\'application doit refuser, parce que…', valeur: r, options, placeholder: 'Non, le geste doit réussir' }] });
    if (r) x.refused = r; else delete x.refused;
  }
  const EXACT = [{ valeur: 'exact', libelle: 'Exactement ces personnes' }, { valeur: 'personne', libelle: 'Personne' }];
  const mode = (liste) => (liste === undefined ? null : liste.length ? 'exact' : 'personne');
  if (admises.includes('awaiting')) {
    const q = lire('decideurs', mode(xa.awaiting));
    const champs = [{ nom: 'decideurs', type: 'choix', label: 'Qui doit décider ensuite', valeur: q, options: EXACT, placeholder: 'Ne pas vérifier', recharger: true }];
    if (q === 'exact') {
      const avant = xa.awaiting ?? [];
      const coches = lire('decideur', avant);
      const liste = Array.isArray(coches) ? coches : [];
      const inconnus = avant.filter((p) => !voc.personas.some((y) => y.valeur === p));
      champs.push({ nom: 'decideur', type: 'relations', label: 'Ces personnes, et personne d\'autre', valeur: liste, options: voc.personas });
      const retenus = [...avant.filter((p) => liste.includes(p) || inconnus.includes(p)), ...liste.filter((p) => !avant.includes(p))];
      if (!retenus.length) refuser('Cochez qui doit décider, ou choisissez « Personne ».');
      x.awaiting = retenus;
    } else if (q === 'personne') x.awaiting = []; else delete x.awaiting;
    groupes.push({ cle: 'attendu-decision', titre: 'Décision attendue', replie: true, plein: Boolean(q), champs });
  }
  if (admises.includes('count')) {
    const n = lire('nombre', xa.count ?? null);
    if (n !== null && (!Number.isInteger(n) || n < 0)) refuser('Le nombre d\'éléments est un entier.');
    if (n === null) delete x.count; else x.count = n;
    groupes.push({ cle: 'attendu-nombre', titre: 'Contenu de la liste', replie: true, plein: n !== null, champs: [{ nom: 'nombre', type: 'nombre', label: 'Nombre d\'éléments que la personne voit', valeur: n }] });
  }
  if (admises.includes('notified')) {
    const q = lire('avis', mode(xa.notified));
    const champs = [{ nom: 'avis', type: 'choix', label: 'Avis envoyés', valeur: q, options: [{ valeur: 'exact', libelle: 'Exactement ceux-ci' }, { valeur: 'personne', libelle: 'Aucun' }], placeholder: 'Ne pas vérifier', recharger: true }];
    if (q === 'exact') {
      const avant = xa.notified ?? [];
      const liste = [];
      for (let i = 0; i < 40; i += 1) {
        const a = lire(`avis_${i}`, avant[i]?.template ?? null);
        const p = lire(`pour_${i}`, avant[i]?.to ?? null);
        const options = !a || voc.avis.some((y) => y.valeur === a) ? voc.avis : [{ valeur: a, libelle: a }, ...voc.avis];
        champs.push({ nom: `avis_${i}`, type: 'choix', label: i ? 'Autre avis' : 'Avis', valeur: a, options, placeholder: 'Aucun', recharger: true });
        if (a) {
          champs.push({ nom: `pour_${i}`, type: 'choix', label: 'Envoyé à', valeur: p, options: voc.personas, placeholder: 'Choisir une personne' });
          if (!p) refuser('Dites à qui chaque avis est envoyé.');
          liste.push({ ...(avant[i] ?? {}), to: p, template: a });
        } else if (i >= avant.length) break;
      }
      if (!liste.length) refuser('Choisissez au moins un avis, ou « Aucun ».');
      x.notified = liste;
    } else if (q === 'personne') x.notified = []; else delete x.notified;
    groupes.push({ cle: 'attendu-avis', titre: 'Avis', replie: true, plein: Boolean(q), champs });
  }
  if (admises.includes('can') && o) {
    const actions = [{ valeur: 'update', libelle: 'Modifier' }, { valeur: 'delete', libelle: 'Supprimer' }, ...o.transitions];
    const champs = actions.map((a) => ({ nom: `peut_${a.valeur}`, type: 'choix', label: a.libelle, options: [{ valeur: 'can', libelle: 'Peut' }, { valeur: 'cannot', libelle: 'Ne peut pas' }], placeholder: 'Ne pas vérifier', valeur: lire(`peut_${a.valeur}`, xa.can?.includes(a.valeur) ? 'can' : xa.cannot?.includes(a.valeur) ? 'cannot' : null) }));
    for (const cle of ['can', 'cannot']) {
      const voulues = champs.filter((c) => c.valeur === cle).map((c) => c.nom.slice(5));
      const gardees = (xa[cle] ?? []).filter((q) => voulues.includes(q) || !actions.some((a) => a.valeur === q));
      const liste = [...gardees, ...voulues.filter((q) => !gardees.includes(q))];
      if (liste.length || (xa[cle] && !xa[cle].length)) x[cle] = liste; else delete x[cle];
    }
    groupes.push({ cle: 'attendu-droits', titre: 'Ce que la personne peut faire ensuite', replie: true, plein: champs.some((c) => c.valeur), champs });
  }
  if (Object.keys(x).length) base.expect = x; else delete base.expect;

  const label = lire('libelle', origine.label ?? null);
  groupes.push({ cle: 'commentaire', titre: 'Commentaire', replie: true, plein: Boolean(label), champs: [{ nom: 'libelle', type: 'texte', label: 'Ce que montre cette étape', valeur: label, aide: 'Facultatif : la phrase de l\'étape se calcule toute seule.' }] });
  if (label) base.label = label; else delete base.label;
  return { groupes, etape: ranger(base), gardes, ...(erreur ? { erreur } : {}) };
}

/** Clés dans l'ordre des scénarios du projet : le libellé, qui, le geste, puis les valeurs et les attentes. */
const ORDRE = ['label', 'as', 'create', 'name', 'update', 'delete', 'transition', 'on', 'read', 'list', 'screen', 'filter', 'search', 'wait', 'with', 'expect'];
const ranger = (e) => Object.fromEntries([...ORDRE.filter((k) => Object.hasOwn(e, k)), ...Object.keys(e).filter((k) => !ORDRE.includes(k))].map((k) => [k, e[k]]));

/** Étape où les constats cochés deviennent des attentes (section 7.2). */
export function avecConstats(etape, constats) {
  if (!constats.length) return etape;
  const s = structuredClone(etape);
  const x = (s.expect ??= {});
  for (const a of constats) {
    for (const [k, v] of Object.entries(a)) {
      if (k === 'values') x.values = { ...(x.values ?? {}), ...v };
      else if (k === 'can' || k === 'cannot') x[k] = [...(x[k] ?? []), ...v];
      else x[k] = v;
    }
  }
  return s;
}
