// Références séquentielles au validateur (docs/conception-documents.md, section 5 ; docs/validateur.md,
// « Références séquentielles ») : propriété sequence d'un attribut (format, incompatibilités), action assign de
// business-lifecycle 2.5.0 (enregistrée par le contexte des éléments, vérifiée ici). capacite-non-activee (capacité
// sequences désactivée) vient du contrôle des capacités.
//
// Codes :
// - format-de-sequence-invalide : un format que le schéma admet mais qui ne se lit pas ({n} absent ou répété, {month}
//   sans {year}…) ;
// - sequence-incompatible : un attribut numéroté qui est aussi la clé métier, obligatoire, doté d'un défaut, calculé,
//   contraint par un motif (pattern) ou borné en longueur (maxLength) ; un droit d'écriture explicite d'un rôle sur
//   lui ; une action set ou un attribut exigé (requires) d'une transition, ou la création d'une réaction d'abonnement
//   (reaction.create.set), qui l'écrirait : seul le moteur l'écrit, à la création ou par assign ;
// - attribution-invalide : une action assign qui cite un attribut sans propriété sequence ;
// - attribution-apres-production (avertissement) : une action assign placée après une action produce de la même
//   transition dont le document lit l'attribut (le document figé ne porterait pas sa référence).
import { pointeur } from './anomalies.js';
import { analyserFormat } from './numerotation.js';

/** Le contexte des éléments note chaque action assign ; elle est vérifiée par verifierNumerotation. */
export function noterAttribution(v, m, fichier, assign, chemin, { entity } = {}) {
  const etat = v.etat(m);
  (etat.attributions ??= []).push({ assign, chemin, fichier, entity });
}

/** Attributs numérotés d'une entité du module : nom → définition. */
function numerotes(entite) {
  return Object.fromEntries(Object.entries(entite?.attributes ?? {}).filter(([, a]) => a.sequence !== undefined));
}

/** Contrôles d'un module, après ses éléments et ses rôles. */
export function verifierNumerotation(v, m) {
  const fichier = m.fichiers.domain;
  for (const [nomEntite, e] of Object.entries(m.domain?.entities ?? {})) {
    for (const [nom, a] of Object.entries(numerotes(e))) {
      const base = ['entities', nomEntite, 'attributes', nom];
      const { probleme } = analyserFormat(a.sequence.format);
      if (probleme) v.erreur('format-de-sequence-invalide', fichier, pointeur(...base, 'sequence', 'format'), `« ${nomEntite}.${nom} » : ${probleme}`);
      const pourquoi = [
        e.key === nom ? 'la clé métier de l\'entité (une clé est obligatoire dès la création, un numéro peut être attribué plus tard)' : null,
        // Une clé est obligatoire d'office : la raison « clé métier » suffit.
        a.required && e.key !== nom ? 'obligatoire (required) : il est vide avant l\'attribution' : null,
        a.default !== undefined ? 'doté d\'une valeur par défaut (default) : seul le moteur l\'écrit' : null,
        a.computed !== undefined ? 'calculé (computed) : un numéro est stocké' : null,
        // Le numéro attribué est validé comme toute valeur, après l'action assign : l'utilisateur ne pourrait pas corriger
        // un champ qu'il ne saisit pas, et le compteur n'est jamais tronqué (« {n:4} » déborde à 10 000).
        a.pattern !== undefined ? 'contraint par un motif (pattern) : le moteur seul écrit la valeur, au format' : null,
        a.maxLength !== undefined ? 'borné en longueur (maxLength) : le compteur n\'est jamais tronqué, le numéro grandirait au-delà' : null,
      ].filter(Boolean);
      for (const raison of pourquoi) {
        v.erreur('sequence-incompatible', fichier, pointeur(...base, 'sequence'), `« ${nomEntite}.${nom} » porte une référence séquentielle et ne peut pas être ${raison}`);
      }
    }
  }

  // Droit d'écriture explicite d'un rôle sur un attribut numéroté (le niveau write de l'entité ne l'écrit pas : l'attribut
  // est en lecture seule d'office).
  for (const [nomRole, role] of Object.entries(m.roles?.roles ?? {})) {
    for (const [nomEntite, droits] of Object.entries(role.entities ?? {})) {
      if (typeof droits !== 'object' || droits === null) continue;
      const seq = numerotes(m.domain?.entities?.[nomEntite]);
      for (const [nom, niveau] of Object.entries(droits.attributes ?? {})) {
        if (niveau === 'write' && seq[nom]) {
          v.erreur('sequence-incompatible', m.fichiers.roles, pointeur('roles', nomRole, 'entities', nomEntite, 'attributes', nom),
            `« ${nomEntite}.${nom} » porte une référence séquentielle : aucun rôle ne l'écrit (seul le moteur l'attribue) ; accordez read`);
        }
      }
    }
  }

  const etat = v.etat(m);
  // Actions set et attributs exigés qui écriraient un attribut numéroté.
  for (const { document: w, fichier: fw } of etat.workflows ?? []) {
    const seq = numerotes(m.domain?.entities?.[w.entity]);
    if (!Object.keys(seq).length) continue;
    (w.transitions ?? []).forEach((t, i) => {
      (t.requires ?? []).forEach((nom, j) => {
        if (seq[nom]) v.erreur('sequence-incompatible', fw, pointeur('transitions', i, 'requires', j), `« ${w.entity}.${nom} » porte une référence séquentielle : une transition ne l'exige pas (seul le moteur l'attribue, par assign)`);
      });
      (t.onComplete ?? []).forEach((action, j) => {
        if (action?.set && seq[action.set.field]) {
          v.erreur('sequence-incompatible', fw, pointeur('transitions', i, 'onComplete', j, 'set', 'field'), `« ${w.entity}.${action.set.field} » porte une référence séquentielle : set ne l'écrit pas ; attribuez-la par assign`);
        }
      });
    });
  }

  // Attribution placée après une production figée sur la même transition (docs/conception-documents.md, section 16) :
  // le document figé, qui lit l'attribut, ne porterait pas sa référence. Avertissement : attribuerReference place
  // assign en tête, mais une saisie ou une proposition peut réordonner les actions.
  for (const { document: w, fichier: fw } of etat.workflows ?? []) {
    (w.transitions ?? []).forEach((t, i) => {
      const actions = t.onComplete ?? [];
      actions.forEach((action, j) => {
        if (typeof action?.assign !== 'string') return;
        for (const avant of actions.slice(0, j)) {
          const nomDocument = avant?.produce?.document;
          const doc = typeof nomDocument === 'string' && Object.hasOwn(m.documents?.documents ?? {}, nomDocument) ? m.documents.documents[nomDocument] : null;
          const lit = Object.values(doc?.fields ?? {}).some((c) => typeof c?.value === 'string' && (c.value === action.assign || c.value.startsWith(`${action.assign}.`)));
          if (!lit) continue;
          v.avertissement('attribution-apres-production', fw, pointeur('transitions', i, 'onComplete', j, 'assign'),
            `la transition « ${t.id} » attribue « ${action.assign} » après avoir produit « ${nomDocument} », qui le lit : le document figé ne porterait pas sa référence ; placez assign avant produce (attribuerReference le place en tête)`);
        }
      });
    });
  }

  // Réactions d'abonnement qui créeraient un enregistrement avec un numéro venu d'ailleurs que le compteur.
  for (const f of m.features.values()) {
    const doc = f.subscriptions?.document;
    (doc?.subscriptions ?? []).forEach((abonnement, i) => {
      const create = abonnement?.reaction?.create;
      if (!create || typeof create.entity !== 'string') return;
      // L'entité créée et ses membres sont des noms du module (une autre forme est déjà reference-inconnue).
      const seq = numerotes(Object.hasOwn(m.domain?.entities ?? {}, create.entity) ? m.domain.entities[create.entity] : null);
      for (const nom of Object.keys(create.set ?? {})) {
        if (seq[nom]) {
          v.erreur('sequence-incompatible', f.subscriptions.fichier, pointeur('subscriptions', i, 'reaction', 'create', 'set', nom),
            `« ${create.entity}.${nom} » porte une référence séquentielle : une réaction ne l'écrit pas (seul le moteur l'attribue)`);
        }
      }
    });
  }

  // Actions assign (business-lifecycle 2.5.0).
  for (const p of etat.attributions ?? []) {
    const e = m.domain?.entities?.[p.entity];
    if (!e) continue; // entité du workflow inconnue : déjà signalée
    const a = e.attributes?.[p.assign];
    if (!a && !e.relations?.[p.assign]) {
      v.erreur('reference-inconnue', p.fichier, pointeur(...p.chemin), `« ${p.assign} » n'est pas un attribut de « ${p.entity} »`);
    } else if (!a?.sequence) {
      v.erreur('attribution-invalide', p.fichier, pointeur(...p.chemin), `« ${p.entity}.${p.assign} » n'a pas de référence séquentielle (sequence) : assign n'attribue qu'un numéro`);
    }
  }
}
