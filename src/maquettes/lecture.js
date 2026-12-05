// Lecture en français des éléments du modèle cités dans les annotations : expressions JSON Logic simples,
// règles nommées, approbateurs, contraintes du domaine. Rend du texte ; une expression trop riche est
// rendue en JSON compact plutôt que mal traduite.

const OPERATEURS = { '==': '=', '===': '=', '!=': '≠', '!==': '≠', '<': '<', '<=': '≤', '>': '>', '>=': '≥' };

/** Libellé d'un chemin d'attribut (« salle.capacite » → « Salle › Capacité »). */
export function libelleDeChemin(modele, entite, chemin) {
  const parts = [];
  let e = modele.entities[entite];
  for (const seg of String(chemin).split('.')) {
    const m = e?.members?.[seg];
    parts.push(m?.label ?? seg);
    e = m?.kind === 'relation' ? modele.entities[m.target] : null;
  }
  return parts.join(' › ');
}

function membreDuChemin(modele, entite, chemin) {
  let e = modele.entities?.[entite];
  let m = null;
  for (const seg of String(chemin).split('.')) {
    m = e?.members?.[seg];
    e = m?.kind === 'relation' ? modele.entities[m.target] : null;
  }
  return m;
}

/** Expression JSON Logic → texte. */
export function lireExpression(expr, { modele, entite }) {
  const lire = (x) => {
    if (x === null) return 'vide';
    if (typeof x === 'string') return `« ${x} »`;
    if (typeof x !== 'object') return String(x);
    if (Array.isArray(x)) return `[${x.map(lire).join(', ')}]`;
    const [op] = Object.keys(x);
    const a = Array.isArray(x[op]) ? x[op] : [x[op]];
    if (op === 'var') return libelleDeChemin(modele, entite, a[0]);
    if (op === 'rule') {
      const ref = Array.isArray(x.rule) ? x.rule[0] : x.rule;
      return `règle « ${libelleDeRegle(modele, ref)} »`;
    }
    if (OPERATEURS[op] && a.length === 2) {
      // Code d'énumération comparé à un attribut : on montre son libellé.
      const [g, d] = a;
      const code = (v, autre) => {
        if (typeof v !== 'string' || !autre?.var) return lire(v);
        const m = membreDuChemin(modele, entite, Array.isArray(autre.var) ? autre.var[0] : autre.var);
        const libelle = m?.type === 'enum' ? modele.enums?.[m.enum]?.values?.find((x) => x.code === v)?.label : null;
        return libelle ? `« ${libelle} »` : lire(v);
      };
      return `${code(g, d)} ${OPERATEURS[op]} ${code(d, g)}`;
    }
    if (op === 'and') return a.map(lire).join(' et ');
    if (op === 'or') return a.map(lire).join(' ou ');
    if (op === '!') return `non (${lire(a[0])})`;
    if (op === '!!') return lire(a[0]);
    if (op === 'in' && a.length === 2) {
      // Attribut parmi une liste de codes d'énumération : leurs libellés.
      const m = a[0]?.var ? membreDuChemin(modele, entite, Array.isArray(a[0].var) ? a[0].var[0] : a[0].var) : null;
      if (m?.type === 'enum' && Array.isArray(a[1])) {
        const valeurs = modele.enums?.[m.enum]?.values ?? [];
        return `${lire(a[0])} parmi ${a[1].map((c) => `« ${valeurs.find((x) => x.code === c)?.label ?? c} »`).join(', ')}`;
      }
      return `${lire(a[0])} parmi ${lire(a[1])}`;
    }
    if (op === 'currentUser') return 'utilisateur connecté';
    if (op === 'today') return "aujourd'hui";
    if (op === 'now') return 'maintenant';
    if (op === 'hasRole') return `a le rôle ${a.map(lire).join(', ')}`;
    return JSON.stringify(x);
  };
  return lire(expr);
}

/** Libellé d'une règle nommée (référence qualifiée ou non). */
export function libelleDeRegle(modele, ref) {
  const r = modele.rules?.[ref];
  return r?.label ?? String(ref).split(':').pop();
}

/** Description d'une règle : libellé, puis ce qu'elle fait. */
export function decrireRegle(modele, ref) {
  const r = modele.rules?.[ref];
  if (!r) return String(ref);
  const parts = [r.label ?? r.name];
  if (r.kind === 'expr') parts.push(`: ${lireExpression(r.expr, { modele, entite: r.entity })}`);
  else if (r.kind === 'toImplement') parts.push(` (à implémenter) : ${r.description ?? ''}`);
  else if (r.kind === 'call') parts.push(` (règle ${r.rule})`);
  return parts.join('');
}

/** Libellé d'un rôle de module, et les rôles applicatifs qui l'incluent. */
export function libelleDeRoleModule(modele, ref) {
  const r = modele.moduleRoles?.[ref];
  const applicatifs = Object.values(modele.roles ?? {}).filter((a) => a.includes?.includes(ref)).map((a) => a.label ?? a.name);
  const nom = r?.label ?? String(ref).split(':').pop();
  if (applicatifs.length === 1 && applicatifs[0] === nom) return nom;
  return applicatifs.length ? `${nom} (${applicatifs.join(', ')})` : nom;
}

/** Approbateur d'une étape de circuit. */
export function decrireApprobateur(modele, approbateur, entite) {
  if (!approbateur) return '—';
  if (approbateur.role) return `rôle ${libelleDeRoleModule(modele, approbateur.role)}`;
  if (approbateur.rule) return `règle « ${libelleDeRegle(modele, approbateur.rule)} »`;
  if (approbateur.user) return `utilisateur ${approbateur.user}`;
  if (approbateur.expr || approbateur.var) return lireExpression(approbateur.expr ?? approbateur, { modele, entite });
  return JSON.stringify(approbateur);
}

/** Contrainte du domaine (constraints d'une entité) → texte. */
export function decrireContrainte(modele, entite, c) {
  const l = (ch) => libelleDeChemin(modele, entite, ch);
  switch (c.rule) {
    case 'after': return `${l(c.field)} après ${l(c.than)}`;
    case 'before': return `${l(c.field)} avant ${l(c.than)}`;
    case 'greaterThan': return `${l(c.field)} > ${l(c.than)}`;
    case 'lessThan': return `${l(c.field)} < ${l(c.than)}`;
    case 'between': return `${l(c.field)} entre ${c.min ?? '…'} et ${c.max ?? '…'}`;
    case 'requiredIf': return `${l(c.field)} obligatoire si ${lireExpression(c.when, { modele, entite })}`;
    case 'expr': return c.description ?? lireExpression(c.expr, { modele, entite });
    case 'unique': return `combinaison unique : ${(c.fields ?? []).map(l).join(', ')}`;
    default: return c.description ?? c.rule;
  }
}

/** Options d'un attribut qui contraignent la saisie (min, max, longueur, unicité…). */
export function optionsDeSaisie(membre) {
  const o = [];
  if (membre.unique) o.push('unique');
  if (membre.maxLength) o.push(`${membre.maxLength} caractères au plus`);
  if (membre.minLength) o.push(`${membre.minLength} caractères au moins`);
  if (membre.min !== undefined) o.push(`minimum ${membre.min}`);
  if (membre.max !== undefined) o.push(`maximum ${membre.max}`);
  if (membre.notInPast) o.push('pas dans le passé');
  if (membre.pattern) o.push(`motif ${membre.pattern}`);
  if (membre.accept) o.push(`types ${membre.accept.join(', ')}`);
  if (membre.maxSize) o.push(`${membre.maxSize} au plus`);
  return o;
}
