// Famille « journal » (docs/conception-journal-probant.md, section 7 ; docs/execution.md, « Journal des modifications ») :
// le journal des valeurs changées, joué en boîte noire sur chaque entité suivie (behaviors.history).
//  - une modification acceptée laisse exactement une entrée fidèle : au nom de qui écrit, avec des rôles qui le lui
//    permettent, le seul attribut changé, avant et après ; une valeur que le journal tait n'y figure pas ;
//  - une écriture refusée après coup (valeur obligatoire vidée, version dépassée) n'en laisse aucune ;
//  - la route …/{id}/_changes répond 403 à qui voit la fiche sans le droit history, comme la fiche à qui ne la voit pas ;
//    elle ne sert que des membres que la fiche du lecteur montre, dans l'ordre demandé ;
//  - une suppression et un export se lisent par …/{Entité}/_changes, aux seuls rôles qui ont le droit sans filtre et sur
//    toutes les structures ; l'enregistrement supprimé n'a plus de route à lui (404).
// Les attendus se déduisent du modèle et du jeu d'essai, jamais du moteur de référence. Les créations, les transitions,
// les lignes contenues et les réactions sont vues par les scénarios (constat changes).
import { tableauAExporter } from '../../tableaux-exportes.js';
import { cheminDe, dire } from './contexte.js';

const SUFFIXE = ' (contrôle)';

/** Attribut texte qu'un rôle du persona écrit librement, préféré parmi ceux que le journal tait si tu ; null s'il n'y en a pas. */
function attributEcrit(e, x, droits, tu) {
  return Object.values(e.members).find((m) => m.kind === 'attribute' && m.type === 'text' && !m.computed && !m.readOnly && !m.hidden && !m.sequence && !m.unique
    && !m.pattern && m.name !== e.key && (m.historyValues === false) === tu && typeof x[m.name] === 'string' && x[m.name].length + SUFFIXE.length <= (m.maxLength ?? 1000)
    && droits.some((d) => d.update && (d.attributes?.[m.name] ?? d.access) === 'write')) ?? null;
}

const resumer = (entrees) => entrees.map((x) => [x.kind, x.entity, x.by?.login, (x.values ?? []).map((v) => v.name).join(',')].filter(Boolean).join(' ')).join(' ; ') || 'aucune';

export async function controlerJournal({ modele, personas, appel, noter, reinitialiser, lister }) {
  const suivies = Object.entries(modele.entities).filter(([, e]) => e.behaviors.history);
  const rolesDe = (persona, ref) => persona.module.map((nom) => ({ nom, role: modele.moduleRoles[nom], droits: modele.moduleRoles[nom]?.entities?.[ref] })).filter((r) => r.droits && r.droits.access !== 'none');
  const observer = async (ref, id) => {
    const r = await appel('POST', '/api/essai/observer', { corps: { entity: ref, id, paths: [], changes: true } });
    return Array.isArray(r.corps?.changes) ? r.corps.changes : null;
  };

  for (const [ref, e] of suivies) {
    const nomEntite = e.label?.plural ?? ref;
    const toutLire = (persona) => rolesDe(persona, ref).some(({ role, droits }) => droits.history && !droits.filter && (!e.behaviors.dataScope || role.scope === 'all'));

    // Écritures : par persona, un attribut dont le journal garde les valeurs, et un qu'il tait.
    for (const persona of personas) {
      const droits = rolesDe(persona, ref).map((r) => r.droits);
      if (!droits.some((d) => d.update)) continue;
      for (const tu of [false, true]) {
        await reinitialiser();
        const x = ((await lister(persona, ref)) ?? []).find((y) => y._allowed?.update && attributEcrit(e, y, droits, tu));
        if (x) await modification({ persona, ref, e, x, m: attributEcrit(e, x, droits, tu), tu });
      }
    }

    // Suppression, puis lecture par l'entité.
    for (const persona of personas) {
      if (!rolesDe(persona, ref).some((r) => r.droits.delete)) continue;
      await reinitialiser();
      let supprime = null;
      for (const x of ((await lister(persona, ref)) ?? []).filter((y) => y._allowed?.delete).slice(0, 5)) {
        const r = await appel('DELETE', `${cheminDe(ref)}/${x.id}`, { persona: persona.id });
        if (r.status === 204) { supprime = x; break; }
      }
      if (!supprime) continue;
      const quoi = `après la suppression de « ${supprime._display ?? supprime.id} » (${ref}) par ${persona.id}`;
      const vues = ((await observer(ref, supprime.id)) ?? []).filter((n) => n.kind === 'deleted' && n.entity === ref);
      noter(`${quoi}, une entrée de suppression à son nom`, vues.length === 1 && vues[0].by?.login === (persona.login ?? persona.id), `entrées : ${resumer(vues)}`);
      await lectureDeLEntite(quoi, 'deleted', (n) => n.kind === 'deleted' && n.record?.id === supprime.id);
      const fiche = await appel('GET', `${cheminDe(ref)}/${supprime.id}/_changes`, { persona: persona.id });
      noter(`${quoi}, ses modifications ne se lisent plus par l'enregistrement (404)`, fiche.status === 404, `reçu : ${dire(fiche)}`);
      break;
    }

    // Export d'un tableau de l'entité : inscrit, avec son nombre de lignes, sans la valeur d'un filtre.
    const ecran = Object.entries(modele.screens ?? {}).find(([, s]) => { const t = tableauAExporter(s.content); return t && (t.entity ?? s.entity) === ref; });
    if (ecran) {
      await reinitialiser();
      for (const persona of personas) {
        const secret = 'texte cherché par le contrôle';
        const r = await appel('GET', `/api/screens/${ecran[0].replace(':', '/')}/export`, { persona: persona.id, requete: { format: 'values', q: secret } });
        if (r.status !== 200) continue;
        await lectureDeLEntite(`après l'export de « ${ecran[1].title} » par ${persona.id}`, 'exported', (n) => n.screen === ecran[0] && n.by?.login === (persona.login ?? persona.id)
          && n.lines === r.corps.rows.length && n.search === true && !JSON.stringify(n).includes(secret));
        break;
      }
    }

    /** Route de l'entité, pour chaque persona : l'entrée attendue à qui a le droit sans limite, 403 aux autres. */
    async function lectureDeLEntite(quoi, kind, attendue) {
      for (const lecteur of personas) {
        const r = await appel('GET', `${cheminDe(ref)}/_changes`, { persona: lecteur.id, requete: { kind, size: 200 } });
        if (toutLire(lecteur)) noter(`${quoi}, ${lecteur.id} la lit au journal des ${nomEntite}`, r.status === 200 && (r.corps?.items ?? []).filter(attendue).length === 1, `reçu : ${dire(r)}, ${resumer(r.corps?.items ?? [])}`);
        else noter(`${quoi}, ${lecteur.id} ne lit pas le journal des ${nomEntite} (403)`, r.status === 403, `reçu : ${dire(r)}`);
      }
    }
  }

  async function modification({ persona, ref, e, x, m, tu }) {
    const nom = x._display ?? x.id;
    const login = persona.login ?? persona.id;
    const route = `${cheminDe(ref)}/${x.id}`;
    const avant = await observer(ref, x.id);
    if (!avant) { noter(`${ref} : le journal de « ${nom} » s'observe à l'essai (changes)`, false, 'POST /api/essai/observer ne rend pas changes'); return; }
    const valeur = `${x[m.name]}${SUFFIXE}`;
    const r = await appel('PATCH', route, { persona: persona.id, corps: { _version: x._version, [m.name]: valeur } });
    if (r.status !== 200) return; // règle que le contrôle ne connaît pas : les familles des droits et des contraintes la jugent
    const quoi = `après la modification de « ${m.label ?? m.name} » de « ${nom} » (${ref}) par ${persona.id}`;
    const nouvelles = ((await observer(ref, x.id)) ?? []).slice(avant.length);
    const [n] = nouvelles;
    noter(`${quoi}, une entrée et une seule, à son nom`, nouvelles.length === 1 && n.kind === 'updated' && n.by?.login === login && n.source === 'user', `entrées nouvelles : ${resumer(nouvelles)}`);
    if (!n) return;
    const permettent = rolesDe(persona, ref).filter((y) => y.droits.update).map((y) => y.nom);
    noter(`${quoi}, l'entrée note des rôles qui le lui permettent`, n.roles?.length > 0 && n.roles.every((y) => permettent.includes(y.name)), `roles : ${JSON.stringify(n.roles ?? null)}`);
    const [v] = n.values ?? [];
    const fidele = n.values?.length === 1 && v.name === m.name && (tu
      ? v.concealed === true && !JSON.stringify(n).includes(JSON.stringify(valeur).slice(1, -1)) && !('before' in v) && !('after' in v)
      : v.before === x[m.name] && v.after === valeur);
    noter(`${quoi}, ${tu ? 'l\'entrée dit que la valeur a changé sans la garder' : 'l\'entrée garde ce seul attribut, avant et après'}`, fidele, `values : ${JSON.stringify(n.values ?? null)}`);

    // Refus : une valeur obligatoire vidée se refuse une fois écrite ; sinon, une version dépassée.
    const refuse = m.required ? { _version: r.corps._version, [m.name]: null } : e.behaviors.optimisticLock ? { _version: x._version, [m.name]: `${valeur}.` } : null;
    if (refuse) {
      const non = await appel('PATCH', route, { persona: persona.id, corps: refuse });
      const relu = ((await observer(ref, x.id)) ?? []).slice(avant.length);
      if (non.status >= 400) noter(`${quoi}, une modification refusée (${non.status}) ne laisse aucune entrée`, relu.length === nouvelles.length, `entrées nouvelles : ${resumer(relu)}`);
    }

    // Lecture : le droit history, sur les fiches que le lecteur voit.
    for (const lecteur of personas) {
      const fiche = await appel('GET', route, { persona: lecteur.id });
      const lu = await appel('GET', `${route}/_changes`, { persona: lecteur.id, requete: { size: 200 } });
      const siens = rolesDe(lecteur, ref);
      const accorde = siens.filter((y) => y.droits.history);
      const sansLimite = accorde.some((y) => !y.droits.filter && (!e.behaviors.dataScope || y.role.scope === 'all'));
      const admis = fiche.status !== 200 ? [fiche.status] : !accorde.length ? [403] : sansLimite || (lecteur === persona && accorde.length === siens.length) ? [200] : [200, 403];
      noter(`${lecteur.id} : les modifications de « ${nom} » (${ref}) sont ${admis[0] === 200 ? 'servies avec le droit de les lire' : `refusées (${admis[0]})`}`, admis.includes(lu.status), `fiche : ${dire(fiche)}, modifications : ${dire(lu)}`);
      if (lu.status !== 200 || fiche.status !== 200) continue;
      const items = lu.corps?.items ?? [];
      const enTrop = [...new Set(items.filter((y) => y.entity === ref).flatMap((y) => (y.values ?? []).map((z) => z.name)).filter((k) => !Object.hasOwn(fiche.corps, k)))];
      noter(`${lecteur.id} : les modifications de « ${nom} » ne citent que des membres que sa fiche montre`, enTrop.length === 0, `en trop : ${enTrop.join(', ')}`);
      if (lecteur !== persona && !sansLimite) continue;
      const desc = await appel('GET', `${route}/_changes`, { persona: lecteur.id, requete: { size: 200, order: 'desc' } });
      noter(`${lecteur.id} : order=desc rend l'inverse de l'ordre par défaut des modifications de « ${nom} »`, JSON.stringify(desc.corps?.items) === JSON.stringify([...items].reverse()), `desc : ${resumer(desc.corps?.items ?? [])}`);
      const refus = [await appel('GET', `${route}/_changes`, { persona: lecteur.id, requete: { order: 'recent' } }), await appel('GET', `${route}/_changes`, { persona: lecteur.id, requete: { kind: 'exported' } })];
      noter(`${lecteur.id} : un order ou un kind inconnu est refusé (400)`, refus.every((y) => y.status === 400), refus.map(dire).join(', '));
    }
  }
}
