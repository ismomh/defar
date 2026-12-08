// Famille « transitions » : transitions interdites refusées, avec le motif annoncé (_allowed.unavailable) ;
// l'état ne change que par une transition.
import { cheminDe } from './contexte.js';

export async function controlerTransitions({ modele, personas, appel, noter, dire, reinitialiser, lister }) {
  for (const w of modele.workflows) {
    await reinitialiser();
    const ref = w.entity;
    for (const persona of personas) {
      const items = await lister(persona, ref);
      if (!items) continue;
      const parEtat = new Map();
      for (const x of items) {
        const etat = x[w.stateField];
        if (!parEtat.has(etat)) parEtat.set(etat, []);
        if (parEtat.get(etat).length < 2) parEtat.get(etat).push(x);
      }
      let ecrit = false;
      for (const [etat, enregistrements] of parEtat) {
        for (const x of enregistrements) {
          if (ecrit) break;
          const nom = x._display ?? x.id;
          const permises = x._allowed?.transitions ?? [];
          const hors = permises.filter((id) => !w.transitions.some((t) => t.id === id && t.from.includes(etat)));
          // Plusieurs workflows peuvent porter sur l'entité : seules les transitions de celui-ci sont jugées.
          const horsDeCeWorkflow = hors.filter((id) => w.transitions.some((t) => t.id === id));
          noter('transitions', `${persona.id} : les transitions annoncées pour « ${nom} » (${etat}) partent bien de cet état`, horsDeCeWorkflow.length === 0, `annoncées à tort : ${horsDeCeWorkflow.join(', ')}`);
          for (const t of w.transitions) {
            if (permises.includes(t.id)) continue;
            const r = await appel('POST', `${cheminDe(ref)}/${x.id}/transitions/${t.id}`, { persona: persona.id, corps: { _version: x._version } });
            const depuisCetEtat = t.from.includes(etat);
            const attendus = depuisCetEtat ? [403, 409] : [409];
            noter('transitions', `${persona.id} ne peut pas déclencher « ${t.id} » sur « ${nom} » (${etat})${depuisCetEtat ? '' : ' : la transition ne part pas de cet état'}`, attendus.includes(r.status), `réponse : ${dire(r)}`);
            const motif = x._allowed?.unavailable?.[t.id];
            if (t.system) {
              // Une transition réservée au système n'est jamais annoncée, pas même dans _allowed.unavailable
              // (docs/contrat-api.md) ; elle est refusée dans l'ordre des contrôles : état (409), puis droit (403).
              const statut = depuisCetEtat ? 403 : 409;
              noter('transitions', `${persona.id} : « ${t.id} », réservée au système, n'est pas annoncée pour « ${nom} » et son refus est ${statut}`,
                motif === undefined && r.status === statut, `motif : ${JSON.stringify(motif ?? null)}, réponse : ${dire(r)}`);
            } else {
              // Le motif annoncé (_allowed.unavailable) correspond au refus obtenu.
              const statutDuMotif = { state: 409, condition: 409, approval: 403, forbidden: 403 }[motif?.code];
              noter('transitions', `${persona.id} : le motif annoncé pour « ${t.id} » sur « ${nom} » (${motif?.code ?? 'aucun'}) correspond au refus`,
                Boolean(motif?.message) && statutDuMotif === r.status && (motif.code !== 'state' || !depuisCetEtat), `motif : ${JSON.stringify(motif ?? null)}, réponse : ${dire(r)}`);
            }
            if (r.status >= 200 && r.status < 300) { ecrit = true; break; }
          }
          if (ecrit) break;
          // L'état ne se change que par une transition.
          const autre = [...new Set(w.transitions.flatMap((t) => [...t.from, t.to]))].find((s) => s !== etat);
          if (autre !== undefined) {
            const r = await appel('PATCH', `${cheminDe(ref)}/${x.id}`, { persona: persona.id, corps: { [w.stateField]: autre, _version: x._version } });
            noter('transitions', `${persona.id} ne peut pas changer l'état de « ${nom} » sans transition`, [403, 409].includes(r.status), `réponse : ${dire(r)}`);
            if (r.status >= 200 && r.status < 300) ecrit = true;
          }
        }
        if (ecrit) break;
      }
      if (ecrit) await reinitialiser();
    }
  }
}
