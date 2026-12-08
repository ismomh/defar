// Ce que le bon de livraison dit des primitives d'exécution (docs/conception-primitives.md, section 13 ;
// docs/fabrication.md, « Bon de livraison ») : la section « Services et traitements planifiés »
// (capacités requises, chaque service avec son contrat, son empreinte, ses opérations utilisées et les
// variables à fournir, chaque minuteur en phrase), les réserves propres aux primitives et les lignes de
// « Hors du champ » qui ne valent que pour elles. Tout se déduit du modèle résolu et des scénarios ; rien
// n'est ajouté au bon d'un modèle sans primitive, hors la réserve sur les options d'événement sans effet
// (section 16), qui vaut pour tout modèle.

const JOURS = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'];

/** Libellé d'un élément du modèle (le singulier pour une entité), à défaut son nom court. */
const libelle = (element, ref) => {
  const l = element?.label;
  return (l && typeof l === 'object' ? l.singular : l) ?? String(ref).split(':').pop();
};

/** La périodicité d'un minuteur, en clair : « chaque jour à 02:00 (heure de Africa/Dakar) ». */
export function periodiciteEnClair(schedule, fuseau) {
  const local = `(heure de ${fuseau})`;
  switch (schedule.frequency) {
    case 'daily': return `chaque jour à ${schedule.at} ${local}`;
    case 'weekly': return `chaque ${JOURS[schedule.day - 1] ?? `jour ${schedule.day}`} à ${schedule.at} ${local}`;
    case 'monthly': return `${schedule.day === -1 ? 'le dernier jour' : `le ${schedule.day === 1 ? '1er' : schedule.day}`} de chaque mois à ${schedule.at} ${local}`;
    case 'interval': {
      const m = /^PT(\d+)([MH])$/.exec(schedule.every ?? '');
      const quoi = m ? `${m[1]} ${m[2] === 'H' ? (m[1] === '1' ? 'heure' : 'heures') : 'minutes'}` : schedule.every;
      return `toutes les ${quoi === '1 heure' ? 'heures' : quoi} (comptées depuis minuit UTC)`;
    }
    default: return JSON.stringify(schedule);
  }
}

/** Un minuteur en phrase : périodicité, enregistrements retenus, événement émis et ce qu'il déclenche. */
export function minuteurEnPhrase(modele, t) {
  const fuseau = modele.app?.locale?.timezone ?? 'UTC';
  const quand = periodiciteEnClair(t.schedule, fuseau);
  const ev = `« ${libelle(modele.events[t.emit], t.emit)} »`;
  const quoi = t.forEach
    ? `pour chaque enregistrement « ${libelle(modele.entities[t.forEach.entity], t.forEach.entity)} » retenu par la règle « ${libelle(modele.rules[t.forEach.filter], t.forEach.filter)} », l'événement ${ev} est émis`
    : `l'événement ${ev} est émis, sans enregistrement`;
  const suites = (modele.subscriptions ?? []).filter((a) => a.event === t.emit).map((a) => a.label ?? a.id);
  const phrase = `${quand[0].toUpperCase()}${quand.slice(1)}, ${quoi}`;
  return `${phrase} ; ${suites.length ? `il déclenche : ${suites.join(' ; ')}` : 'aucun abonnement ne l\'écoute'}.`;
}

/** Variables de configuration d'un service (section 8.7), avec leur rôle et si elles sont obligatoires en production. */
export function variablesDuService(service) {
  const v = (cle, pour, obligatoire) => ({ nom: `${service.config}__${cle}`, pour, obligatoire });
  const liste = [v('URL', 'adresse de base', true)];
  const auth = service.auth ?? { kind: 'none' };
  if (auth.kind === 'bearer') liste.push(v('JETON', 'jeton (bearer)', true));
  if (auth.kind === 'basic') liste.push(v('UTILISATEUR', 'utilisateur (basic)', true), v('MOT_DE_PASSE', 'mot de passe (basic)', true));
  if (auth.kind === 'apiKey') liste.push(v('CLE', `clé d'API, en-tête ${auth.header ?? '?'}`, true));
  if (auth.kind === 'oauth2ClientCredentials') {
    liste.push(v('CLIENT_ID', 'identifiant du client (OAuth 2)', true), v('CLIENT_SECRET', 'secret du client (OAuth 2)', true),
      v('JETON_URL', auth.tokenUrl ? `point de jeton (par défaut ${auth.tokenUrl})` : 'point de jeton', !auth.tokenUrl),
      v('PORTEE', 'portée demandée', false), v('METHODE', 'authentification du client (client_secret_basic par défaut)', false));
  }
  liste.push(v('HTTP_ADMIS', '« oui » pour admettre http en production', false));
  return liste;
}

/** Fichier du contrat d'un service, depuis l'élément qui le décrit (origin.element) ; null s'il est introuvable. */
function fichierDuContrat(projet, service) {
  const [module, chemin] = String(service.origin?.element ?? '').split(':');
  const [feature, fichier] = (chemin ?? '').split('/');
  const charge = projet?.modules?.get(module);
  const element = charge?.features?.get(feature)?.elements?.get(`${fichier}.json`)?.document;
  if (typeof element?.contract !== 'string') return null;
  const dossier = (charge.fichiers?.module ?? `modules/${module}/module.json`).replace(/module\.json$/, '');
  return `${dossier}${element.contract}`;
}

/** Vrai si une entrée d'un constat called cite cette opération de ce service. */
const constate = (entree, service, operation) => (entree.service === undefined || entree.service === service)
  && (entree.operation === undefined || entree.operation === operation);

/**
 * Section « Services et traitements planifiés », réserves et lignes « Hors du champ » propres aux
 * primitives. `phrases` (phrasesDuProjet, src/phrases-primitives.js) : les phrases du studio, pour que le bon
 * dise la chaîne minuteur → événement → abonnements → réactions comme lui (section 9.4) ; sans elles (ou pour
 * un type sans résumé), la phrase d'un minuteur est recomposée du modèle résolu (minuteurEnPhrase).
 * @returns {{ section: object|null, reserves: string[], horsChamp: string[] }}
 */
export function decrirePrimitives({ modele, essai, projet, phrases = null }) {
  const reserves = [];
  const horsChamp = [];
  const timers = modele.timers ?? [];
  const services = Object.values(modele.services ?? {});
  const appels = (modele.subscriptions ?? []).filter((a) => a.reaction?.callService);

  // Options d'événement déclarées sans effet (section 16) : aucune cible ne reprend une réaction ni ne tient de file d'erreurs.
  for (const [ref, ev] of Object.entries(modele.events ?? {})) {
    const sans = ['retries', 'deadLetter'].filter((o) => ev.delivery?.[o] !== undefined && ev.delivery?.[o] !== false && ev.delivery?.[o] !== null);
    if (sans.length) reserves.push(`Options d'événement sans effet : ${ref} déclare ${sans.map((o) => `delivery.${o}`).join(' et ')}, mais une réaction en échec n'est jamais reprise ni mise en file d'erreurs ; elle est consignée, sans rejeu (la reprise n'existe que pour les appels sortants).`);
  }

  const capacites = modele.capabilities ?? [];
  if (!timers.length && !services.length && !capacites.length) return { section: null, reserves, horsChamp };

  const scenarios = essai?.scenarios ?? [];
  const constats = scenarios.flatMap((s) => (s.steps ?? []).flatMap((e) => e.expect?.called ?? []));

  const decritsServices = services.map((service) => {
    const utilisees = new Map();
    for (const a of appels.filter((x) => x.reaction.callService.service === service.id)) {
      const cs = a.reaction.callService;
      const op = service.operations?.[cs.operation];
      if (!utilisees.has(cs.operation)) utilisees.set(cs.operation, { operation: cs.operation, methode: op?.method ?? null, chemin: op?.path ?? null, abonnements: [] });
      utilisees.get(cs.operation).abonnements.push({ id: a.id, evenement: a.event, onSuccess: cs.onSuccess?.emit ?? null, onFailure: cs.onFailure?.emit ?? null });
      if (!cs.onFailure) reserves.push(`Appel sans onFailure : l'abonnement ${a.id} appelle ${service.id} ${cs.operation} sans rien émettre en cas d'échec définitif ; personne n'est prévenu, l'appel reste seulement dans la file des appels en échec.`);
      const ecoute = modele.events?.[a.event];
      if (ecoute?.delivery?.orderedByEntity) reserves.push(`Ordre non garanti : ${a.event} est livré dans l'ordre par enregistrement (orderedByEntity), mais les appels que ${a.id} en tire ne le sont pas (${service.id} ${cs.operation}).`);
    }
    for (const operation of utilisees.keys()) {
      if (!constats.some((c) => constate(c, service.id, operation))) {
        reserves.push(`Opération qu'aucun scénario ne constate : ${service.id} ${operation} n'est citée par aucun constat called ; seuls les contrôles dérivés vérifient ses tentatives.`);
      }
    }
    const phrase = phrases?.elements?.[service.origin?.element] ?? null;
    return {
      id: service.id,
      label: service.label ?? null,
      ...(phrase ? { phrase } : {}),
      // Ce que fait l'application avec le service, abonnement par abonnement : l'appel, son succès et son échec.
      ...(phrases ? { appels: appels.filter((x) => x.reaction.callService.service === service.id).map((a) => phrases.appels?.[a.id]).filter(Boolean) } : {}),
      contrat: fichierDuContrat(projet, service),
      empreinte: service.origin?.contract ?? null,
      authentification: service.auth?.kind ?? 'none',
      delai: service.timeout ?? null,
      reprises: service.retries ?? null,
      operations: [...utilisees.values()],
      variables: variablesDuService(service),
    };
  });

  const decritsMinuteurs = timers.map((t) => ({
    id: t.id,
    label: t.label ?? null,
    phrase: phrases?.elements?.[t.origin?.element] ?? minuteurEnPhrase(modele, t),
    emet: t.emit,
    ...(t.forEach ? { pourChaque: t.forEach } : {}),
  }));

  if (services.length) {
    reserves.push(`Garantie « au moins une fois » : chaque requête vers ${services.map((s) => s.id).join(', ')} porte Idempotency-Key, la même à chaque tentative ; un service qui l'ignore peut recevoir un doublon.`);
    reserves.push('Appels en échec conservés : un appel en échec définitif reste dans la file avec sa dernière erreur et son corps figé, qui peut contenir des données personnelles, jusqu\'à son traitement par l\'exploitation ; il n\'est jamais rejoué automatiquement.');
    horsChamp.push('Comportement du vrai service appelé : seuls son contrat et des réponses simulées sont vérifiés.');
  }
  if (timers.length) {
    reserves.push(`Changement de périodicité d'un minuteur entre deux versions (${timers.map((t) => t.id).join(', ')}) : le minuteur repart de l'échéance due sans l'exécuter ; une échéance peut être sautée, jamais doublée.`);
    horsChamp.push('Ponctualité des minuteurs avec l\'horloge réelle : les échéances sont vérifiées sur l\'horloge d\'essai.');
  }
  if (timers.length || services.length) {
    const effets = [timers.length ? 'renommer un minuteur fait perdre son état (il repart sans exécution et peut manquer une échéance)' : null,
      services.length ? 'renommer un service change les variables à fournir' : null].filter(Boolean);
    reserves.push(`Identité tirée du nom de fichier : ${effets.join(' ; ')}.`);
    // Rien n'est dit vérifié sans preuve : la chaîne joue une seule application, en mode essai.
    horsChamp.push('Fonctionnement à plusieurs instances (une exécution par échéance, un seul envoi sous bail) : non vérifié par cette chaîne, qui joue une seule application ; il relève des tests du socle de la cible.');
    horsChamp.push('Livraison bornée en production (une requête ne livre que ses événements et ceux en attente du même enregistrement : ordre par enregistrement, non plus ordre total) : non vérifiée par cette chaîne, qui ne joue que le mode essai, où tout est livré avant la réponse.');
  }
  for (const c of capacites.filter((x) => x.startsWith('element:'))) {
    reserves.push(`Extension de socle (${c}) : code de la plateforme hors de la vérification par le modèle.`);
  }

  return {
    section: { capacites, services: decritsServices, minuteurs: decritsMinuteurs },
    reserves,
    horsChamp,
  };
}

const cellule = (texte) => String(texte ?? '').replaceAll('|', '\\|').replaceAll('\n', ' ');

/** La section « Services et traitements planifiés » en Markdown (lignes). */
export function primitivesEnMarkdown(section) {
  const l = [];
  l.push('## Services et traitements planifiés');
  l.push('');
  l.push(`Capacités requises par le modèle : ${section.capacites.length ? section.capacites.map((c) => `\`${c}\``).join(', ') : 'aucune'}.`);
  l.push('');
  if (section.minuteurs.length) {
    l.push('### Traitements planifiés');
    l.push('');
    for (const t of section.minuteurs) l.push(`- **${cellule(t.label ?? t.id)}** (\`${t.id}\`) — ${t.phrase}`);
    l.push('');
  }
  if (section.services.length) {
    l.push('### Services appelés');
    l.push('');
    for (const s of section.services) {
      l.push(`**${cellule(s.label ?? s.id)}** (\`${s.id}\`) — contrat ${s.contrat ? `\`${s.contrat}\`` : 'inconnu'}${s.empreinte ? `, empreinte \`${s.empreinte}\`` : ''} ; authentification ${s.authentification}, délai ${s.delai ?? '—'}, ${s.reprises ?? 0} reprise(s).`);
      l.push('');
      if (s.phrase) { l.push(s.phrase); l.push(''); }
      if (s.appels?.length) {
        for (const a of s.appels) l.push(`- ${a}`);
        l.push('');
      }
      l.push('| Opération | Requête | Appelée par | Succès | Échec définitif |');
      l.push('|---|---|---|---|---|');
      for (const o of s.operations) {
        for (const a of o.abonnements) l.push(`| \`${o.operation}\` | ${o.methode ?? '?'} \`${o.chemin ?? '?'}\` | \`${a.id}\` sur \`${a.evenement}\` | ${a.onSuccess ? `\`${a.onSuccess}\`` : '—'} | ${a.onFailure ? `\`${a.onFailure}\`` : '—'} |`);
      }
      l.push('');
      l.push('Variables à fournir en production (jamais à l\'essai, où l\'application refuse de démarrer avec une adresse) :');
      l.push('');
      for (const v of s.variables) l.push(`- \`${v.nom}\` : ${v.pour}${v.obligatoire ? ' — obligatoire' : ' — facultative'}`);
      l.push('');
    }
  }
  return l;
}
