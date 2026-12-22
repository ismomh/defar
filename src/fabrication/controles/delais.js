// Famille « delais » (docs/conception-rapports.md, décision R6 ; docs/execution.md, « Délais par étape ») : les délais
// d'approbation, jouée si le modèle en mesure (capacité stepDurations/1). Sur chaque entité qui a un circuit, des actes
// annoncés aux personas (soumissions, accords, refus) sont joués, l'horloge d'essai avancée entre deux ; puis, pour
// chaque persona :
//  - le nombre, la moyenne et le plus long délai de chaque étape sont ceux que donnent les décisions (accords et refus,
//    étapes passées exclues) de l'historique des enregistrements qu'il voit : jamais un délai d'un dossier hors de sa vue ;
//  - la même requête est refusée (403) à qui n'a aucun accès à l'entité.
// Les attendus se recalculent ici depuis l'historique servi, sans s'appuyer sur le moteur de référence.
import { CAPACITE_DES_DELAIS } from '../../delais.js';
import { cheminDe, dire, droitsSur, atteinteParComposition } from './contexte.js';
import { valeursExigees } from './historique.js';

const FOIS_PAR_TRANSITION = 2;
const ATTENTES = ['PT5H20M', 'P1DT3H', 'PT47M'];
const DECIDEES = ['approved', 'rejected'];

/** Transitions qui ouvrent un circuit, y répondent ou le refusent. */
function transitionsDeCircuit(w) {
  const decisions = w.transitions.filter((t) => t.approval);
  const refus = new Set(Object.values(w.approvals).map((a) => a.onReject).filter(Boolean));
  const attente = new Set(decisions.flatMap((t) => t.from));
  return new Set(w.transitions.filter((t) => t.approval || refus.has(t.id) || attente.has(t.to)).map((t) => t.id));
}

/** Centièmes d'heure entre deux instants, au plus proche, ou null si l'un manque. */
const centiemes = (debut, fin) => (debut && fin ? Math.round((Date.parse(fin) - Date.parse(debut)) / 36000) : null);

/** { « circuit › étape » : [nombre, moyenne, plus long] } depuis les entrées d'historique. */
function attendusDe(entrees, libelleDuCircuit) {
  const groupes = new Map();
  for (const n of entrees) {
    if (n.kind !== 'step' || !DECIDEES.includes(n.outcome)) continue;
    const cle = `${libelleDuCircuit(n)} › ${n.stepLabel}`;
    if (!groupes.has(cle)) groupes.set(cle, []);
    groupes.get(cle).push(centiemes(n.openedAt, n.at));
  }
  return Object.fromEntries([...groupes].sort(([a], [b]) => (a < b ? -1 : 1)).map(([cle, durees]) => {
    const connues = durees.filter((d) => d !== null);
    const somme = connues.reduce((s, d) => s + d, 0);
    return [cle, [durees.length, connues.length ? Math.round(somme / connues.length) / 100 : null, connues.length ? Math.max(...connues) / 100 : null]];
  }));
}

export async function controlerDelais({ modele, personas, appel, noter, reinitialiser, lister }) {
  if (!(modele.capabilities ?? []).includes(CAPACITE_DES_DELAIS)) return;
  const circuits = (modele.workflows ?? []).filter((w) => Object.keys(w.approvals ?? {}).length);
  for (const ref of new Set(circuits.map((w) => w.entity))) {
    const siens = circuits.filter((w) => w.entity === ref);
    await reinitialiser();
    await jouerLesCircuits(ref, siens);
    const definitions = Object.assign({}, ...siens.map((w) => w.approvals));
    const libelleDuCircuit = (n) => definitions[n.circuit]?.label ?? n.circuitLabel ?? n.circuit;
    const requete = { source: 'steps', group: 'circuit,step', measure: 'count,avg:duration,max:duration' };
    for (const persona of personas) {
      const r = await appel('GET', `${cheminDe(ref)}/aggregate`, { persona: persona.id, requete });
      if (!droitsSur(modele, persona.module, ref).length) {
        if (!atteinteParComposition(modele, persona.module, ref)) noter(`${persona.id} : les délais des circuits de ${ref} sont refusés (aucun accès à l'entité)`, r.status === 403, `réponse : ${dire(r)}`);
        continue;
      }
      const entrees = [];
      for (const x of (await lister(persona, ref)) ?? []) {
        const h = await appel('GET', `${cheminDe(ref)}/${x.id}/_history`, { persona: persona.id, requete: { kind: 'step', size: 200 } });
        entrees.push(...(h.corps?.items ?? []));
      }
      const attendus = attendusDe(entrees, libelleDuCircuit);
      const servis = Object.fromEntries((r.corps?.rows ?? []).map((l) => [`${l.circuit} › ${l.step}`, [l.count, l['avg:duration'], l['max:duration']]]).sort(([a], [b]) => (a < b ? -1 : 1)));
      noter(`${persona.id} : les délais par étape de ${ref} (nombre, moyenne, plus long) sont ceux des décisions de l'historique des enregistrements qu'il voit`,
        r.status === 200 && JSON.stringify(servis) === JSON.stringify(attendus), `attendu ${JSON.stringify(attendus)}, servi ${r.status === 200 ? JSON.stringify(servis) : dire(r)}`);
    }
  }

  /** Joue les actes de circuit annoncés, chacun FOIS_PAR_TRANSITION fois au plus, en laissant passer du temps entre deux. */
  async function jouerLesCircuits(ref, siens) {
    const jouees = new Map();
    let actes = 0;
    for (let encore = true; encore;) {
      encore = false;
      for (const persona of personas) {
        for (const x of (await lister(persona, ref)) ?? []) {
          for (const w of siens) {
            const utiles = transitionsDeCircuit(w);
            const t = w.transitions.find((y) => utiles.has(y.id) && (x._allowed?.transitions ?? []).includes(y.id) && (jouees.get(`${w.id} ${y.id}`) ?? 0) < FOIS_PAR_TRANSITION);
            const valeurs = t ? await valeursExigees(modele, modele.entities[ref], t, persona, lister) : null;
            if (valeurs === null) continue;
            jouees.set(`${w.id} ${t.id}`, (jouees.get(`${w.id} ${t.id}`) ?? 0) + 1);
            const r = await appel('POST', `${cheminDe(ref)}/${x.id}/transitions/${t.id}`, { persona: persona.id, corps: { _version: x._version, values: valeurs } });
            if (r.status >= 300) continue;
            await appel('POST', '/api/essai/horloge', { corps: { avancer: ATTENTES[actes % ATTENTES.length] } });
            actes += 1;
            encore = true;
            break;
          }
        }
      }
    }
  }
}
