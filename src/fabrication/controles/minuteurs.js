// Famille « minuteurs » (docs/conception-primitives.md, section 13 ; docs/fabrication.md) : une exécution
// par échéance, échéances manquées fusionnées. Ne joue rien pour un modèle sans minuteur.
//
// Comme les autres familles, l'attendu se déduit du seul modèle résolu ; seul le calcul des échéances
// (prochaineEcheance, derniereEcheance) est pris ailleurs, et c'est voulu : il est figé par les vecteurs
// tests/vecteurs/minuteurs.json — une des « fonctions des vecteurs » de la section 13, sans dépendre du
// transport de l'oracle.
import { derniereEcheance, prochaineEcheance } from '../../execution/minuteurs.js';

const iso = (ms) => new Date(ms).toISOString();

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
