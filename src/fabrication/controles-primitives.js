// Contrôles dérivés des primitives d'exécution (docs/conception-primitives.md, section 13 ;
// docs/fabrication.md) : familles « minuteurs » et « appels », et comparaison des tentatives d'appel de
// chaque scénario avec l'exécution de référence (extension de la famille « reference »). Appelés par
// jouerControles (controles.js), qui leur passe son contexte : transport, notation, personas.
//
// Comme les autres familles, l'attendu se déduit du seul modèle résolu par des règles écrites une seconde
// fois ici (table des délais de reprise, forme de la clé d'idempotence, refus et validation à blanc).
// Deux fonctions sont prises ailleurs, et c'est voulu : le calcul des échéances (prochaineEcheance,
// derniereEcheance), figé par les vecteurs tests/vecteurs/minuteurs.json, et le contrôle d'une valeur par
// le sous-ensemble de JSON Schema (conformeAuSchema), figé par tests/vecteurs/services.json — les
// « fonctions des vecteurs » de la section 13, sans dépendre du transport de l'oracle.
import { derniereEcheance, prochaineEcheance } from '../execution/minuteurs.js';
import { conformeAuSchema } from '../primitives.js';
import { evaluer } from '../evaluation.js';
import { jouerScenarios } from '../execution/scenarios.js';

/** Délais entre deux tentatives d'un appel (section 8.5) : 1 min, 5 min, 15 min, 1 h, 4 h, puis 4 h. */
const DELAIS_DE_REPRISE = [60_000, 300_000, 900_000, 3_600_000, 14_400_000];
const delaiApres = (tentative) => DELAIS_DE_REPRISE[Math.min(tentative, DELAIS_DE_REPRISE.length) - 1];
const iso = (ms) => new Date(ms).toISOString();
const secondes = (ms) => `PT${Math.round(ms / 1000)}S`;
const enClair = (ms) => (ms % 3_600_000 === 0 ? `${ms / 3_600_000} h` : `${ms / 60_000} min`);

/** Événements émis par une transition (actions onComplete « emit »). */
const emisPar = (t) => (t.onComplete ?? []).filter((a) => typeof a?.emit === 'string').map((a) => a.emit);

/**
 * Famille « minuteurs » : pour chaque minuteur, après réinitialisation, aucune exécution ni événement, la
 * dernière échéance traitée et la prochaine sont celles du calcul de référence ; une seconde avant la
 * prochaine échéance, rien ; une seconde après, une exécution ; le même instant à nouveau, rien ; trois
 * échéances d'un coup, une seule exécution, la dernière échéance traitée portée à l'échéance due, et rien
 * de plus au passage suivant (fusion, pas rattrapage). On mesure runs, pas les événements (d'autres minuteurs ou les
 * échéances d'approbation peuvent en émettre), sauf à l'initialisation, où rien ne doit être émis.
 */
export async function controlerMinuteurs({ modele, appel, noter, reinitialiser, dire }) {
  const fuseau = modele.app?.locale?.timezone ?? 'UTC';
  const F = 'minuteurs';
  for (const t of modele.timers ?? []) {
    await reinitialiser();
    const h = await appel('GET', '/api/essai/horloge', {});
    const t0 = Date.parse(h.corps?.instant ?? '');
    if (!noter(F, `${t.id} : l'horloge d'essai est lisible`, h.status === 200 && Number.isFinite(t0), `réponse : ${dire(h)}`)) continue;
    const etat = async () => {
      const r = await appel('GET', '/api/essai/minuteurs', {});
      return { r, e: r.status === 200 ? (r.corps?.items ?? []).find((x) => x.id === t.id) ?? null : null };
    };
    const figer = async (ms) => {
      const r = await appel('POST', '/api/essai/horloge', { corps: { instant: iso(ms) } });
      if (r.status !== 200) throw new Error(`horloge d'essai non figée à ${iso(ms)} : ${dire(r)}`);
    };
    const runs = (x) => (x ? x.runs : undefined);

    const { r: r0, e: e0 } = await etat();
    if (!noter(F, `${t.id} : son état est servi par GET /api/essai/minuteurs`, e0, `réponse : ${dire(r0)}`)) continue;
    const derniere = derniereEcheance(t.schedule, t0, fuseau);
    const prochaine = prochaineEcheance(t.schedule, t0, fuseau);
    const evenements = await appel('GET', '/api/essai/evenements', {});
    const emis = (evenements.corps?.items ?? []).filter((x) => x.event === t.emit).length;
    noter(F, `${t.id} : rien n'est exécuté à l'initialisation (runs 0, aucun « ${t.emit} » émis, dernière échéance traitée ${iso(derniere)})`,
      evenements.status === 200 && e0.runs === 0 && emis === 0 && Date.parse(e0.last ?? '') === derniere,
      `runs ${e0.runs}, last ${e0.last}, ${emis} événement(s) émis${evenements.status === 200 ? '' : ` (journal : ${dire(evenements)})`}`);
    noter(F, `${t.id} : la prochaine échéance est ${iso(prochaine)}`, Date.parse(e0.next ?? '') === prochaine, `next ${e0.next}`);

    await figer(Math.max(t0, prochaine - 1000));
    const { e: e1 } = await etat();
    noter(F, `${t.id} : une seconde avant l'échéance, pas d'exécution`, runs(e1) === e0.runs, `runs ${runs(e1)} au lieu de ${e0.runs}`);
    await figer(prochaine + 1000);
    const { e: e2 } = await etat();
    noter(F, `${t.id} : une seconde après l'échéance, une exécution`, runs(e2) === e0.runs + 1, `runs ${runs(e2)} au lieu de ${e0.runs + 1}`);
    await figer(prochaine + 1000);
    const { e: e3 } = await etat();
    noter(F, `${t.id} : la même échéance n'est pas exécutée deux fois (même instant à nouveau)`, runs(e3) === runs(e2), `runs ${runs(e3)} au lieu de ${runs(e2)}`);
    let troisieme = prochaine;
    for (let k = 0; k < 3; k += 1) troisieme = prochaineEcheance(t.schedule, troisieme, fuseau);
    await figer(troisieme + 1000);
    const { e: e4 } = await etat();
    noter(F, `${t.id} : trois échéances manquées d'un coup (jusqu'à ${iso(troisieme)}) sont fusionnées en une exécution`, runs(e4) === runs(e3) + 1, `runs ${runs(e4)} au lieu de ${runs(e3) + 1}`);
    // La fusion porte la dernière échéance traitée à l'échéance due (section 7.4, point 5) : une cible qui
    // rattraperait une échéance par passage ferait les mêmes exécutions, une par passage, au lieu d'une.
    const due = derniereEcheance(t.schedule, troisieme + 1000, fuseau);
    noter(F, `${t.id} : après la fusion, la dernière échéance traitée est ${iso(due)}`, e4 && Date.parse(e4.last ?? '') === due, `last ${e4?.last}`);
    await figer(troisieme + 1000);
    const { e: e5 } = await etat();
    noter(F, `${t.id} : les échéances fusionnées ne sont pas rattrapées ensuite (même instant à nouveau)`, runs(e5) === runs(e4), `runs ${runs(e5)} au lieu de ${runs(e4)}`);
  }
}

/**
 * Famille « appels » : pour chaque réaction callService,
 *  - l'événement écouté, provoqué par POST /api/essai/evenement (charge utile tirée du jeu d'essai),
 *    avec la simulation [503, réponse retenue] : une tentative aussitôt (503, retrying), clé
 *    « <événement>:<abonnement> », corps conforme au schéma ; rien à PT1M moins une seconde ; à PT1M
 *    exactement, la seconde tentative, même clé, succeeded ; onSuccess émis une seule fois ; plus rien après ;
 *  - avec un 503 répété : une tentative après chaque délai de la table (et pas une seconde plus tôt),
 *    toujours la même clé, la dernière failed après retries reprises ; onFailure émis une seule fois ;
 * puis, pour chaque transition qui émet un événement écouté par un callService : refus par un persona
 * sans droit et validation à blanc par un persona qui a le droit → aucune tentative. Le droit sur une
 * transition à circuit d'approbation est celui des approbateurs attendus de l'enregistrement.
 */
export async function controlerAppels({ modele, essai, appel, noter, reinitialiser, personas, lister, dire, aLeDroit, premierEcart }) {
  const F = 'appels';
  const fuseau = modele.app?.locale?.timezone ?? 'UTC';
  const abonnements = (modele.subscriptions ?? []).filter((a) => a.reaction?.callService);
  const lire = async (journal, depuis) => {
    const r = await appel('GET', `/api/essai/${journal}`, { requete: { depuis } });
    if (r.status !== 200) throw new Error(`journal ${journal} illisible : ${dire(r)}`);
    return r.corps;
  };
  const total = async (journal) => (await lire(journal, 0)).total ?? 0;
  const avancer = async (ms) => {
    const r = await appel('POST', '/api/essai/horloge', { corps: { avancer: secondes(ms) } });
    if (r.status !== 200) throw new Error(`horloge d'essai non avancée de ${secondes(ms)} : ${dire(r)}`);
  };

  /** Un enregistrement du jeu d'essai et la charge utile de l'événement tirée de lui (champs « from »). */
  async function chargeDEssai(refEvenement) {
    const ev = modele.events[refEvenement];
    const champs = Object.entries(ev?.payload ?? {});
    if (!ev?.entity) return { record: null, payload: Object.fromEntries(champs.map(([nom]) => [nom, null])) };
    const vus = new Map();
    for (const p of personas) for (const x of (await lister(p, ev.entity)) ?? []) if (!vus.has(x.id)) vus.set(x.id, x);
    let premier = null;
    for (const id of vus.keys()) {
      const chemins = champs.filter(([, c]) => c.from).map(([, c]) => c.from);
      const r = await appel('POST', '/api/essai/observer', { corps: { entity: ev.entity, id, paths: chemins } });
      if (r.status !== 200 || !r.corps?.exists) continue;
      const valeur = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v.key ?? v.id ?? null : v ?? null);
      const payload = Object.fromEntries(champs.map(([nom, c]) => [nom, c.from ? valeur(r.corps.values?.[c.from]) : null]));
      const candidat = { record: id, payload };
      premier ??= candidat;
      // De préférence un enregistrement dont aucun champ obligatoire de la charge n'est vide.
      if (champs.every(([nom, c]) => !c.required || payload[nom] !== null)) return candidat;
    }
    return premier;
  }

  for (const a of abonnements) {
    const cs = a.reaction.callService;
    const service = modele.services?.[cs.service];
    const op = service && Object.hasOwn(service.operations ?? {}, cs.operation) ? service.operations[cs.operation] : null;
    const nom = `${a.id} (${cs.service} ${cs.operation})`;
    if (!noter(F, `${nom} : l'opération appelée est décrite par le modèle`, op)) continue;
    // Réponse de succès : le code retenu par le modèle, et le corps de la simulation du jeu d'essai si elle en donne un.
    const defaut = essai.services?.[cs.service]?.[cs.operation];
    const succes = { status: op.response?.status ?? 200, ...(defaut && !Array.isArray(defaut) && Object.hasOwn(defaut, 'body') && defaut.status >= 200 && defaut.status < 300 ? { body: defaut.body } : {}) };
    const retries = service.retries ?? 5;

    /** Provoque l'événement écouté avec une simulation donnée ; rend { id, suivantes, nEvenements } ou null. */
    const provoquer = async (simulation, quoi) => {
      await reinitialiser({ [cs.service]: { [cs.operation]: simulation } });
      const charge = await chargeDEssai(a.event);
      if (!noter(F, `${nom} : un enregistrement du jeu d'essai alimente « ${a.event} » (${quoi})`, charge, 'aucun enregistrement de l\'entité de l\'événement dans le jeu d\'essai')) return null;
      let curseur = await total('appels');
      const nEvenements = await total('evenements');
      const r = await appel('POST', '/api/essai/evenement', { corps: { event: a.event, payload: charge.payload, record: charge.record } });
      if (!noter(F, `${nom} : POST /api/essai/evenement « ${a.event} » est accepté (${quoi})`, r.status === 202 && r.corps?.id, `réponse : ${dire(r)}`)) return null;
      // Valeurs de with, évaluées sur la charge utile par l'évaluateur de référence (figé par les vecteurs
      // d'expressions) ; null si elles ne s'évaluent pas hors de l'application (règle à implémenter…).
      let valeurs = null;
      try {
        const h = await appel('GET', '/api/essai/horloge', {});
        const horloge = h.corps?.instant;
        valeurs = Object.fromEntries(Object.entries(cs.with ?? {}).map(([n, expr]) => [n, evaluer(expr, { donnees: charge.payload, fuseau, horloge }) ?? null]));
      } catch {
        valeurs = null;
      }
      // Tentatives de cet abonnement apparues depuis le dernier relevé.
      const suivantes = async () => {
        const c = await lire('appels', curseur);
        curseur = c.total ?? curseur;
        return (c.items ?? []).filter((x) => x.subscription === a.id);
      };
      return { cle: `${r.corps.id}:${a.id}`, suivantes, nEvenements, valeurs };
    };
    const emisDepuis = async (depuis, ref) => (await lire('evenements', depuis)).items.filter((x) => x.event === ref).length;

    // ---- reprise puis succès : [503, réponse retenue]
    const p1 = await provoquer([{ status: 503 }, succes], `réponses 503 puis ${succes.status}`);
    if (p1) {
      const t1 = await p1.suivantes();
      const premiere = t1[0];
      noter(F, `${nom} : l'appel part aussitôt, une tentative (attempt 1, 503, retrying)`,
        t1.length === 1 && premiere.attempt === 1 && premiere.status === 503 && premiere.outcome === 'retrying', `tentatives : ${JSON.stringify(t1.map((x) => [x.attempt, x.status, x.outcome]))}`);
      if (premiere) {
        noter(F, `${nom} : la clé d'idempotence est « <identifiant de l'événement>:<identifiant de l'abonnement> »`, premiere.key === p1.cle, `clé ${JSON.stringify(premiere.key)}, attendue ${JSON.stringify(p1.cle)}`);
        const problemes = op.body ? conformeAuSchema(premiere.body, op.body, 'corps') : [];
        noter(F, `${nom} : la requête est ${op.method} ${op.path}, son corps conforme au schéma de l'opération`,
          premiere.method === op.method && problemes.length === 0, `${premiere.method} ${premiere.path}${problemes.length ? ` — ${problemes.join(' ; ')}` : ''}`);
      }
      await avancer(59_000);
      const avant = await p1.suivantes();
      noter(F, `${nom} : pas de reprise avant le délai de 1 min (59 s après)`, avant.length === 0, `${avant.length} tentative(s) : ${JSON.stringify(avant.map((x) => [x.attempt, x.status]))}`);
      await avancer(1_000);
      const t2 = await p1.suivantes();
      const seconde = t2[0];
      noter(F, `${nom} : la seconde tentative part 1 min exactement après la première, même clé, succeeded`,
        Boolean(premiere) && t2.length === 1 && seconde.attempt === 2 && seconde.key === premiere.key && seconde.outcome === 'succeeded' && seconde.status === succes.status
          && Date.parse(seconde.at) - Date.parse(premiere.at) === 60_000,
        `tentatives : ${JSON.stringify(t2.map((x) => ({ attempt: x.attempt, status: x.status, outcome: x.outcome, key: x.key, at: x.at })))}${premiere ? `, première à ${premiere.at}` : ''}`);
      await avancer(4 * 3_600_000);
      const apres = await p1.suivantes();
      noter(F, `${nom} : un appel réussi n'est plus tenté`, apres.length === 0, `${apres.length} tentative(s) de plus`);
      if (cs.onSuccess?.emit) {
        const n = await emisDepuis(p1.nEvenements, cs.onSuccess.emit);
        noter(F, `${nom} : « ${cs.onSuccess.emit} » (onSuccess) est émis une seule fois`, n === 1, `${n} émission(s)`);
      }
    }

    // ---- échec répété : table des délais, puis failed et onFailure
    const p2 = await provoquer([{ status: 503 }], 'réponse 503 répétée');
    if (p2) {
      const issueAttendue = (n) => (n <= retries ? 'retrying' : 'failed');
      const t1 = await p2.suivantes();
      let ok = t1.length === 1 && t1[0].attempt === 1 && t1[0].key === p2.cle && t1[0].outcome === issueAttendue(1);
      let ecart = ok ? null : `première tentative : ${JSON.stringify(t1.map((x) => [x.attempt, x.outcome, x.key]))}`;
      let precedente = t1[0];
      for (let n = 1; ok && n <= retries; n += 1) {
        const delai = delaiApres(n);
        await avancer(delai - 1_000);
        const tot = await p2.suivantes();
        if (tot.length) { ok = false; ecart = `tentative ${n + 1} partie avant le délai de ${enClair(delai)}`; break; }
        await avancer(1_000);
        const suivantes = await p2.suivantes();
        const s = suivantes[0];
        if (suivantes.length !== 1 || s.attempt !== n + 1 || s.key !== p2.cle || s.outcome !== issueAttendue(n + 1) || Date.parse(s.at) - Date.parse(precedente.at) !== delai) {
          ok = false;
          ecart = `après ${enClair(delai)} : ${JSON.stringify(suivantes.map((x) => ({ attempt: x.attempt, outcome: x.outcome, key: x.key, at: x.at })))}, précédente à ${precedente.at}`;
          break;
        }
        precedente = s;
      }
      const table = `${DELAIS_DE_REPRISE.slice(0, Math.min(retries, DELAIS_DE_REPRISE.length)).map(enClair).join(', ')}${retries > DELAIS_DE_REPRISE.length ? ', puis 4 h' : ''}`;
      noter(F, `${nom} : 503 répété, chaque reprise part après son délai (${table || 'aucune reprise'}), toujours la même clé ; la tentative ${retries + 1} est failed`, ok, ecart);
      if (ok) {
        await avancer(24 * 3_600_000);
        const apres = await p2.suivantes();
        noter(F, `${nom} : un appel en échec définitif n'est plus tenté`, apres.length === 0, `${apres.length} tentative(s) de plus`);
        if (cs.onFailure?.emit) {
          const emis = (await lire('evenements', p2.nEvenements)).items.filter((x) => x.event === cs.onFailure.emit);
          noter(F, `${nom} : « ${cs.onFailure.emit} » (onFailure) est émis une seule fois`, emis.length === 1, `${emis.length} émission(s)`);
          // Sa charge utile : les valeurs de with de même nom, null pour un champ sans valeur de ce nom (section 8.5).
          const champs = Object.keys(modele.events[cs.onFailure.emit]?.payload ?? {});
          const attendue = p2.valeurs && Object.fromEntries(champs.map((c) => [c, Object.hasOwn(p2.valeurs, c) ? p2.valeurs[c] : null]));
          if (champs.length && attendue && emis.length === 1) {
            const ecart = premierEcart(attendue, emis[0].payload ?? null, 'charge');
            noter(F, `${nom} : « ${cs.onFailure.emit} » (onFailure) porte les valeurs de with de même nom (${champs.join(', ')})`, !ecart, ecart);
          }
        }
      }
    }
  }

  // ---- refus et validation à blanc d'une transition qui émet un événement écouté par un callService : aucun appel
  const ecoutes = new Set(abonnements.map((a) => a.event));
  for (const w of modele.workflows ?? []) {
    for (const t of w.transitions) {
      const evenements = emisPar(t).filter((e) => ecoutes.has(e));
      if (!evenements.length) continue;
      await reinitialiser();
      const vus = new Map(); // identifiant → { x, personas qui le voient }
      for (const p of personas) {
        for (const x of (await lister(p, w.entity)) ?? []) {
          if (!t.from.includes(x[w.stateField])) continue;
          if (!vus.has(x.id)) vus.set(x.id, { x, par: new Set() });
          vus.get(x.id).par.add(p.id);
        }
      }
      if (!vus.size) continue; // aucun enregistrement dans l'état de départ : rien à jouer
      const quoi = `« ${t.id} » (émet ${evenements.join(', ')})`;
      const url = (x) => `/api/data/${w.entity.replace(':', '/')}/${x.id}/transitions/${t.id}`;
      // Droit sur un enregistrement. Une transition à circuit d'approbation n'est déclenchée que par les
      // approbateurs attendus de l'étape en cours (docs/contrat-api.md) : ils dépendent de règles
      // d'approbateur que le modèle seul ne calcule pas ; on les lit par POST /api/essai/observer
      // (« awaiting », comme le constat awaiting des scénarios). Sinon, le droit déduit du modèle.
      const approbateurs = new Map();
      const attendus = async (x) => {
        if (!approbateurs.has(x.id)) {
          const r = await appel('POST', '/api/essai/observer', { corps: { entity: w.entity, id: x.id, paths: [] } });
          approbateurs.set(x.id, new Set(r.status === 200 ? r.corps?.awaiting ?? [] : []));
        }
        return approbateurs.get(x.id);
      };
      const droitSur = async (p, x) => (t.approval && !t.system ? (await attendus(x)).has(p.login ?? p.id) : aLeDroit(p, w, t));
      const tous = [...vus.values()];
      let ecrit = false;
      for (const p of personas) {
        if (!t.approval && aLeDroit(p, w, t)) continue;
        // De préférence un enregistrement que le persona voit, sur lequel il n'a pas le droit.
        let choisi = null;
        for (const v of [...tous.filter((v) => v.par.has(p.id)), ...tous.filter((v) => !v.par.has(p.id))]) {
          if (!(await droitSur(p, v.x))) { choisi = v; break; }
        }
        if (!choisi) continue;
        const n = await total('appels');
        const r = await appel('POST', url(choisi.x), { persona: p.id, corps: { _version: choisi.x._version } });
        const tentatives = (await lire('appels', n)).items;
        noter(F, `${p.id} : ${quoi} lui est refusée et ne met aucun appel en file`, r.status >= 400 && r.status < 500 && tentatives.length === 0,
          `réponse : ${dire(r)}, ${tentatives.length} tentative(s)`);
        // Une transition passée à tort a changé les données : la suite ne vaut plus.
        if (r.status >= 200 && r.status < 300) { ecrit = true; break; }
      }
      if (ecrit) continue;
      for (const p of personas) {
        let choisi = null;
        for (const v of tous.filter((v) => v.par.has(p.id))) {
          if (await droitSur(p, v.x)) { choisi = v; break; }
        }
        if (!choisi) continue;
        const n = await total('appels');
        const r = await appel('POST', `${url(choisi.x)}/validate`, { persona: p.id, corps: { _version: choisi.x._version } });
        const tentatives = (await lire('appels', n)).items;
        noter(F, `${p.id} : la validation à blanc de ${quoi} répond et ne met aucun appel en file`, r.status === 200 && tentatives.length === 0,
          `réponse : ${dire(r)}, ${tentatives.length} tentative(s)`);
      }
    }
  }
}

/**
 * Famille « reference », étendue aux appels sortants : chaque scénario est rejoué sur l'application et
 * sur l'exécution de référence, et les tentatives d'appel de chacun sont comparées (service, opération,
 * corps, issue ; ensemble avec répétitions, sans ordre).
 */
export async function comparerAppels({ modele, essai, transport, oracle, noter, premierEcart }) {
  const resume = (items) => (items ?? []).map((x) => ({ service: x.service, operation: x.operation, body: x.body ?? null, outcome: x.outcome }))
    .map((x) => [JSON.stringify(x), x]).sort((p, q) => (p[0] < q[0] ? -1 : p[0] > q[0] ? 1 : 0)).map(([, x]) => x);
  for (const scenario of essai.scenarios ?? []) {
    const tentatives = async (t) => {
      try {
        await jouerScenarios({ modele, essai, transport: t, scenarios: [scenario] });
        const r = await t('GET', '/api/essai/appels', { requete: { depuis: 0 } });
        return r.status === 200 ? resume(r.corps?.items) : { status: r.status };
      } catch (e) {
        return { erreur: e.message };
      }
    };
    const [attendues, recues] = [await tentatives(oracle), await tentatives(transport)];
    const ecart = premierEcart(attendues, recues, 'tentatives');
    noter('reference', `scénario ${scenario.id} : mêmes tentatives d'appel que l'exécution de référence`, !ecart, ecart);
  }
}
