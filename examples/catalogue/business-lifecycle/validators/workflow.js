// Vérification des références d'un élément « workflow » (module business-lifecycle).
// Appelé par le validateur de defar après la validation contre schemas/workflow.schema.json,
// avec un contexte qui donne accès au module (voir docs/types-elements.md dans defar).
// Renvoie les transitions déclarées, que defar confronte aux boutons des écrans et aux API
// (incomplet: true quand elles n'ont pas pu être déterminées).

export default function verifierWorkflow(workflow, ctx) {
  const entite = ctx.verifierEntite(workflow.entity, ['entity']);
  // Sans entité, les transitions ne peuvent pas être rattachées : on le signale à defar.
  if (!entite) return { transitions: [], incomplet: true };

  // États = valeurs de l'énumération portée par stateField.
  const champ = entite.attributes[workflow.stateField];
  let etats = null;
  if (!champ) {
    ctx.erreur('reference-inconnue', ['stateField'], `« ${workflow.stateField} » n'est pas un attribut de « ${workflow.entity} »`);
  } else if (champ.type !== 'enum') {
    ctx.erreur('champ-etat-invalide', ['stateField'], `l'attribut d'état « ${workflow.stateField} » doit être de type enum (il est de type ${champ.type})`);
  } else {
    etats = ctx.enumeration(champ.enum);
  }

  const verifierEtat = (etat, chemin) => {
    if (etats && !etats.includes(etat)) {
      ctx.erreur('etat-inconnu', chemin, `« ${etat} » n'est pas une valeur de l'énumération « ${champ.enum} »`);
      return false;
    }
    return true;
  };

  verifierEtat(workflow.initial, ['initial']);
  if (etats && champ.default !== undefined && champ.default !== workflow.initial) {
    ctx.avertissement('etat-initial-incoherent', ['initial'],
      `l'état initial « ${workflow.initial} » diffère de la valeur par défaut de « ${workflow.stateField} » (« ${champ.default} »)`);
  }
  const finals = new Set(workflow.final ?? []);
  (workflow.final ?? []).forEach((etat, i) => verifierEtat(etat, ['final', i]));
  (workflow.editableStates ?? []).forEach((etat, i) => verifierEtat(etat, ['editableStates', i]));

  const approvals = workflow.approvals ?? {};
  const approvalsUtilises = new Set();
  const ids = new Set();
  const sorties = new Map(); // état → états atteignables directement
  const transitions = [];

  workflow.transitions.forEach((t, i) => {
    const base = ['transitions', i];
    if (ids.has(t.id)) {
      ctx.erreur('transition-en-double', [...base, 'id'], `la transition « ${t.id} » est déclarée deux fois`);
    } else {
      ids.add(t.id);
      transitions.push({ id: t.id, entity: workflow.entity, chemin: [...base, 'id'] });
    }
    const departs = [t.from].flat();
    departs.forEach((etat, j) => {
      const ok = verifierEtat(etat, Array.isArray(t.from) ? [...base, 'from', j] : [...base, 'from']);
      if (ok && finals.has(etat)) {
        ctx.erreur('transition-depuis-etat-final', Array.isArray(t.from) ? [...base, 'from', j] : [...base, 'from'],
          `« ${etat} » est un état final : aucune transition ne peut en partir`);
      }
      if (!sorties.has(etat)) sorties.set(etat, new Set());
      sorties.get(etat).add(t.to);
    });
    verifierEtat(t.to, [...base, 'to']);

    (t.roles ?? []).forEach((role, j) => ctx.verifierRole(role, [...base, 'roles', j]));
    if (t.when !== undefined) ctx.verifierExpression(workflow.entity, t.when, [...base, 'when']);
    (t.requires ?? []).forEach((membre, j) => ctx.verifierMembre(workflow.entity, membre, [...base, 'requires', j]));
    if (t.approval) {
      approvalsUtilises.add(t.approval);
      if (!approvals[t.approval]) ctx.erreur('reference-inconnue', [...base, 'approval'], `le circuit d'approbation « ${t.approval} » n'est pas déclaré dans approvals`);
    }
    (t.onComplete ?? []).forEach((action, j) => verifierAction(action, [...base, 'onComplete', j]));
    if (t.bulk) verifierActionGroupee(t, base);
  });

  // Action sur plusieurs enregistrements (2.8.0) : les champs exigés se saisissent une fois et valent pour tous.
  // Un fichier, des lignes ou une liste de liens appartiennent à un seul enregistrement.
  function verifierActionGroupee(t, base) {
    if (t.system) ctx.erreur('action-groupee-impossible', [...base, 'bulk'], `la transition « ${t.id} » est réservée au système : personne ne la déclenche, ni sur un enregistrement ni sur plusieurs`);
    (t.requires ?? []).forEach((membre, j) => {
      const type = entite.attributes?.[membre]?.type;
      const relation = entite.relations?.[membre];
      const quoi = type === 'file' ? 'un fichier' : type === 'image' ? 'une image'
        : relation?.composition ? 'des lignes'
          : relation?.kind === 'oneToMany' || relation?.kind === 'manyToMany' ? 'une liste de liens' : null;
      if (quoi) ctx.erreur('action-groupee-impossible', [...base, 'requires', j], `la transition « ${t.id} » exige « ${membre} », ${quoi} propre à chaque enregistrement : elle ne peut pas se faire sur plusieurs à la fois`);
    });
  }

  function verifierAction(action, chemin) {
    if (action.notify) {
      const { to } = action.notify;
      if (to && typeof to === 'object' && !Array.isArray(to) && Object.keys(to).length === 1 && 'role' in to) {
        ctx.verifierRole(to.role, [...chemin, 'notify', 'to', 'role']);
      } else {
        ctx.verifierExpression(workflow.entity, to, [...chemin, 'notify', 'to']);
      }
      ctx.verifierNotification?.(action.notify.template, [...chemin, 'notify', 'template'], { entity: workflow.entity });
    }
    if (action.emit) ctx.verifierEvenement(action.emit, [...chemin, 'emit'], { entity: workflow.entity });
    if (action.set) {
      ctx.verifierMembre(workflow.entity, action.set.field, [...chemin, 'set', 'field']);
      ctx.verifierExpression(workflow.entity, action.set.value, [...chemin, 'set', 'value']);
    }
    // Document figé (2.4.0) : document du module sur l'entité du workflow, attaché à un attribut file en lecture seule.
    // Le contrôle est fait par defar (verifierProduction), qui connaît documents.json et le gabarit.
    if (action.produce) {
      if (ctx.verifierProduction) ctx.verifierProduction(action.produce, [...chemin, 'produce'], { entity: workflow.entity });
      else ctx.erreur('type-non-supporte', [...chemin, 'produce'], 'cette version de defar ne sait pas produire de document (action produce)');
    }
    // Référence séquentielle (2.5.0) : attribut de l'entité du workflow qui porte une propriété sequence.
    // Le contrôle est fait par defar (verifierAttribution), qui connaît le domaine et la capacité « sequences ».
    if (action.assign !== undefined) {
      if (ctx.verifierAttribution) ctx.verifierAttribution(action.assign, [...chemin, 'assign'], { entity: workflow.entity });
      else ctx.erreur('type-non-supporte', [...chemin, 'assign'], 'cette version de defar ne sait pas attribuer de référence séquentielle (action assign)');
    }
    // Action du module (2.9.0), sur l'objet du cycle : contrôlée par defar (verifierLancement), qui connaît actions.json.
    if (action.run !== undefined) {
      if (ctx.verifierLancement) ctx.verifierLancement(action.run, [...chemin, 'run'], { entity: workflow.entity });
      else ctx.erreur('type-non-supporte', [...chemin, 'run'], 'cette version de defar ne sait pas lancer d\'action (action run)');
    }
  }

  function verifierApprobateur(approbateur, chemin) {
    if (approbateur.role) ctx.verifierRole(approbateur.role, [...chemin, 'role']);
    if (approbateur.rule) {
      // Une règle locale qui désigne l'approbateur porte sur l'objet du cycle (entite-regle-incompatible sinon).
      ctx.verifierRegle(approbateur.rule, [...chemin, 'rule'], { usage: 'approver', entity: workflow.entity, params: approbateur.of !== undefined ? ['of'] : [] });
      if (approbateur.of !== undefined) ctx.verifierExpression(workflow.entity, approbateur.of, [...chemin, 'of']);
    }
  }

  for (const [id, circuit] of Object.entries(approvals)) {
    if (!approvalsUtilises.has(id)) {
      ctx.avertissement('circuit-inutilise', ['approvals', id], `le circuit d'approbation « ${id} » n'est utilisé par aucune transition`);
    }
    if (circuit.onReject) {
      const refus = workflow.transitions.find((t) => t.id === circuit.onReject);
      const departs = new Set(workflow.transitions.filter((t) => t.approval === id).flatMap((t) => [t.from].flat()));
      if (!refus) {
        ctx.erreur('reference-inconnue', ['approvals', id, 'onReject'], `la transition de refus « ${circuit.onReject} » n'existe pas`);
      } else if (refus.approval) {
        ctx.erreur('transition-de-refus-invalide', ['approvals', id, 'onReject'], `la transition de refus « ${circuit.onReject} » ne peut pas porter elle-même un circuit d'approbation`);
      } else if (departs.size && ![...departs].every((etat) => [refus.from].flat().includes(etat))) {
        ctx.erreur('transition-de-refus-invalide', ['approvals', id, 'onReject'],
          `la transition de refus « ${circuit.onReject} » doit partir des mêmes états que les transitions soumises au circuit (${[...departs].join(', ')})`);
      }
    }
    (circuit.excludeApprovers ?? []).forEach((nom, i) => {
      // Personnes écartées (2.6.0) : relation de l'entité du workflow vers une seule personne.
      const chemin = ['approvals', id, 'excludeApprovers', i];
      if (ctx.verifierPersonne) ctx.verifierPersonne(workflow.entity, nom, chemin, { code: 'exclusion-invalide', usage: `le circuit « ${id} » ne peut pas l'écarter des approbateurs` });
      else ctx.erreur('type-non-supporte', chemin, 'cette version de defar ne sait pas écarter une personne des approbateurs (excludeApprovers)');
    });
    // Remplacement (2.7.0) : rôle du module exigé du remplaçant.
    if (circuit.delegation?.role) ctx.verifierRole(circuit.delegation.role, ['approvals', id, 'delegation', 'role']);
    const noms = new Set(); // noms d'étape (2.3.0) : uniques dans le circuit, l'étape se désignant par <circuit>.<nom>
    circuit.steps.forEach((etape, i) => {
      const base = ['approvals', id, 'steps', i];
      if (etape.name !== undefined) {
        if (noms.has(etape.name)) ctx.erreur('etape-en-double', [...base, 'name'], `le circuit « ${id} » a déjà une étape nommée « ${etape.name} »`);
        noms.add(etape.name);
      }
      verifierApprobateur(etape.approver, [...base, 'approver']);
      if (etape.escalateTo) verifierApprobateur(etape.escalateTo, [...base, 'escalateTo']);
      if (etape.when !== undefined) ctx.verifierExpression(workflow.entity, etape.when, [...base, 'when']);
    });
  }

  // États inatteignables depuis l'état initial, et états non finaux sans issue.
  if (etats && etats.includes(workflow.initial)) {
    const atteints = new Set([workflow.initial]);
    const file = [workflow.initial];
    while (file.length) {
      for (const suivant of sorties.get(file.shift()) ?? []) {
        if (!atteints.has(suivant)) { atteints.add(suivant); file.push(suivant); }
      }
    }
    for (const etat of etats) {
      if (!atteints.has(etat)) {
        ctx.avertissement('etat-inatteignable', ['stateField'], `l'état « ${etat} » n'est atteint par aucune transition depuis « ${workflow.initial} »`);
      } else if (!finals.has(etat) && !sorties.has(etat)) {
        ctx.avertissement('etat-sans-issue', ['stateField'], `aucune transition ne part de l'état « ${etat} », qui n'est pas déclaré final`);
      }
    }
  }

  return { transitions };
}
