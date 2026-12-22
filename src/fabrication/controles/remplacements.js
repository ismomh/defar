// Famille « remplacements » (docs/conception-remplacements.md) : remplaçant d'un approbateur absent (delegation), en
// boîte noire. Pour chaque circuit qui en admet, le jeu d'essai est rechargé avec une ligne de plus (given) dans l'état
// d'où part la transition à approuver ; un persona attendu nomme un autre persona, qui n'y était pas attendu :
//  - la demande, déjà en attente, est aussitôt attendue de lui, et toujours de la personne absente ; l'arrêt la lui
//    retire, lecture comprise (décisions D2, D3 et D10) ;
//  - son accord porte les deux noms, et il lit encore, après l'arrêt, la demande qu'il a décidée (D10, D11) ;
//  - il n'en décide aucune autre étape du même tour, à aucun titre (D9) ;
//  - le remplaçant d'un remplaçant ne décide pas (D7) ;
//  - une personne écartée par excludeApprovers le reste comme remplaçante (D8 ; l'auteur, que le chargement d'une ligne
//    n'a pas, se vérifie par un scénario).
// Le remplaçant contrôlé est de préférence un persona qui ne lit pas la demande sans cela. Les attendus se déduisent du
// modèle et du jeu d'essai, jamais du moteur de référence.
import { cheminDe, dire } from './contexte.js';
import { ligneDeBase } from './exclusions.js';
import { lignesDuJeu } from './rattachements.js';

const NOM = 'controle-remplacement';
const nomme = (p) => String(p.login ?? p.id);

export async function controlerRemplacements({ modele, essai, personas, appel, noter, reinitialiser }) {
  const { entity: entitePersonnes, login } = modele.app?.auth?.user ?? {};
  const jeu = lignesDuJeu(modele, essai);
  const cle = modele.entities[entitePersonnes]?.key;
  const fiche = (p) => jeu.lignes(entitePersonnes).find((l) => String(l[login]) === nomme(p))?.[cle];

  /** Jour de l'application, dans son fuseau. */
  const aujourdhui = async () => {
    const h = await appel('GET', '/api/essai/horloge', {});
    return new Intl.DateTimeFormat('en-CA', { timeZone: modele.app.locale.timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(h.corps?.instant));
  };
  const remplacer = async (absent, par) => {
    const jour = await aujourdhui();
    return appel('POST', '/api/replacements', { persona: absent.id, corps: { replacement: nomme(par), from: jour, to: jour } });
  };
  const arreter = (persona, r) => appel('POST', `/api/replacements/${r.corps?.id}/stop`, { persona: persona.id });

  for (const w of modele.workflows ?? []) {
    for (const t of w.transitions.filter((x) => w.approvals?.[x.approval]?.delegation)) {
      const circuit = w.approvals[t.approval];
      const sujet = `${w.entity}, circuit « ${circuit.label ?? t.approval} »`;
      const impossible = (detail) => noter(`${sujet} : le remplacement se joue sur le jeu d'essai`, false, detail);
      const ecartees = circuit.excludeApprovers ?? [];
      const base = ligneDeBase(modele, jeu, w.entity, w.stateField, t.from[0], NOM);
      if (!base) { impossible(`ajoutez au jeu d'essai une ligne de ${w.entity}`); continue; }
      for (const relation of ecartees) if (!modele.entities[w.entity].members[relation].required) delete base[relation];

      const charger = async (valeurs = {}) => {
        const { refs } = await reinitialiser({ given: [{ entity: w.entity, rows: [{ ...base, ...valeurs }] }] });
        return refs[NOM].id;
      };
      const attendus = async (id) => ((await appel('POST', '/api/essai/observer', { corps: { entity: w.entity, id, paths: [] } })).corps?.awaiting ?? []).map(String);
      /** Ce que voit un persona : lecture de la fiche, décision offerte, et à la place de qui sa tâche l'attend. */
      const voir = async (p, id) => {
        const vue = await appel('GET', `${cheminDe(w.entity)}/${id}`, { persona: p.id });
        const taches = await appel('GET', '/api/tasks', { persona: p.id });
        const tache = (taches.corps?.items ?? []).find((x) => x.record?.id === id);
        return { lecture: vue.status, decide: vue.corps?._approval?.canDecide === true, tache: Boolean(tache), pour: tache?.onBehalfOf?.login ?? null };
      };
      const accorder = (p, id) => appel('POST', `${cheminDe(w.entity)}/${id}/transitions/${t.id}`, { persona: p.id, corps: {} });
      const enClair = (v) => `lecture : ${v.lecture} ; canDecide : ${v.decide} ; tâche : ${v.tache}${v.pour ? `, pour ${v.pour}` : ''}`;
      /** Le persona n'est pas attendu, et son accord est refusé. */
      const ecarte = async (quoi, p, id) => {
        const v = await voir(p, id);
        const r = await accorder(p, id);
        const refus = v.lecture === 404 ? 404 : 403;
        noter(`${sujet} : ${quoi}`, !v.decide && !v.tache && r.status === refus, `${enClair(v)} ; accord : ${dire(r)}`);
      };

      let id;
      let premiers;
      try {
        id = await charger();
        premiers = await attendus(id);
      } catch (e) {
        impossible(`${e.message} ; ajoutez au jeu d'essai une ligne de ${w.entity} qui se charge dans l'état ${t.from[0]}`);
        continue;
      }
      const absent = personas.find((p) => premiers.includes(nomme(p)));
      if (!absent) { impossible('aucun persona n\'est approbateur dès l\'ouverture du circuit : donnez-en un au jeu d\'essai'); continue; }
      const role = circuit.delegation.role;
      const candidats = personas.filter((p) => !premiers.includes(nomme(p)) && nomme(p) !== nomme(absent) && (!role || p.module.includes(role)));
      if (!candidats.length) { impossible(`aucun persona ne peut remplacer ${absent.id}${role ? ` : donnez à un autre le rôle ${role}` : ''}`); continue; }

      // Le remplaçant : le premier que la demande attend, de préférence s'il ne la lisait pas.
      let choix = null;
      const essais = [];
      for (const p of candidats) {
        id = await charger();
        const avant = await voir(p, id);
        const r = await remplacer(absent, p);
        const pendant = r.status === 201 ? await voir(p, id) : null;
        essais.push(`${p.id} : ${pendant ? enClair(pendant) : dire(r)}`);
        if (!pendant?.decide || pendant.pour !== nomme(absent)) continue;
        if (!choix || avant.lecture !== 200) choix = { p, avant };
        if (avant.lecture !== 200) break;
      }
      noter(`${sujet} : la demande déjà en attente de ${absent.id} est attendue de qui le remplace, à sa place`, choix, essais.join(' | '));
      if (!choix) continue;
      const { p: remplacant, avant } = choix;

      // D2, D3, D10 : la personne absente garde sa tâche ; l'arrêt retire tout au remplaçant.
      id = await charger();
      const r = await remplacer(absent, remplacant);
      const titulaire = await voir(absent, id);
      noter(`${sujet} : ${absent.id}, que ${remplacant.id} remplace, peut encore décider en son nom`, titulaire.decide && titulaire.tache && titulaire.pour === null, enClair(titulaire));
      const arret = await arreter(absent, r);
      const apres = await voir(remplacant, id);
      noter(`${sujet} : à l'arrêt, la demande redevient pour ${remplacant.id} ce qu'elle était avant (lecture)`, arret.status === 200 && apres.lecture === avant.lecture, `arrêt : ${dire(arret)} ; avant : ${avant.lecture} ; ${enClair(apres)}`);
      await ecarte(`à l'arrêt, ${remplacant.id} n'a plus la demande à décider, son accord est refusé`, remplacant, id);

      // D9, D10, D11 : une décision, aux deux noms, et une seule par tour.
      id = await charger();
      const seconde = await remplacer(absent, remplacant);
      const accord = await accorder(remplacant, id);
      // Lu à l'historique : la fiche ne montre plus les étapes d'un circuit que cet accord a clos.
      const actes = (await appel('POST', '/api/essai/observer', { corps: { entity: w.entity, id, paths: [], history: true } })).corps?.history ?? [];
      const etape = actes.findLast((x) => x.kind === 'step' && x.by?.login === nomme(remplacant));
      noter(`${sujet} : l'accord de ${remplacant.id} porte son nom et celui de ${absent.id}`, accord.status < 300 && accord.status > 0 && etape?.onBehalfOf?.login === nomme(absent),
        `accord : ${dire(accord)} ; étape : ${JSON.stringify({ by: etape?.by ?? null, onBehalfOf: etape?.onBehalfOf ?? null })}`);
      if (accord.status < 300 && accord.status > 0) {
        const enCours = [[absent, seconde]];
        const encore = await attendus(id);
        for (const p of personas.filter((x) => x !== remplacant && x !== absent && encore.includes(nomme(x)))) enCours.push([p, await remplacer(p, remplacant)]);
        if (encore.length) await ecarte(`${remplacant.id}, qui a décidé en remplacement, ne décide aucune autre étape du même tour`, remplacant, id);
        for (const [p, x] of enCours) await arreter(p, x);
        const garde = await voir(remplacant, id);
        noter(`${sujet} : ${remplacant.id} lit encore, tout remplacement arrêté, la demande décidée en remplacement`, garde.lecture === 200, enClair(garde));
      }

      // D7 : le remplaçant d'un remplaçant.
      for (const intermediaire of candidats.filter((p) => p !== remplacant)) {
        id = await charger();
        if ((await remplacer(absent, intermediaire)).status !== 201 || (await remplacer(intermediaire, remplacant)).status !== 201) continue;
        await ecarte(`${remplacant.id}, qui remplace ${intermediaire.id}, ne décide pas à la place de ${absent.id} (pas de chaîne)`, remplacant, id);
        break;
      }

      // D8 : une personne écartée le reste.
      for (const relation of ecartees) {
        if (fiche(remplacant) === undefined) continue;
        id = await charger({ [relation]: fiche(remplacant) });
        await remplacer(absent, remplacant);
        await ecarte(`${remplacant.id}, que « ${relation} » écarte, ne décide pas non plus en remplacement`, remplacant, id);
      }
    }
  }
}
