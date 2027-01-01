// Ce que le contrôle du modèle signale, dit dans les mots du studio : « objet » et « personne », jamais « entité » ni
// « persona » ; un nom technique devient le libellé que l'analyste a écrit, et un fichier la page où il se corrige. Le
// message d'origine reste dans « Détail technique ». Pur : lit les documents du projet, n'écrit rien. La ligne de
// commande et les agents gardent le message du validateur.
import { decrireLieu, guillemets } from '../lieux.js';

const g = guillemets;

/** Noms techniques du projet et leur libellé. Un nom porté par deux éléments aux libellés différents est laissé tel quel. */
export function nomsDuProjet(documents) {
  const noms = new Map();
  const poser = (nom, libelle) => {
    if (typeof libelle !== 'string' || !libelle || !nom) return;
    noms.set(nom, noms.has(nom) && noms.get(nom) !== libelle ? null : libelle);
  };
  for (const [fichier, d] of documents) {
    if (!d || typeof d !== 'object') continue;
    const m = /^modules\/([^/]+)\//.exec(fichier)?.[1];
    const tous = (table, libelle = (x) => x?.label) => { for (const [nom, x] of Object.entries(table ?? {})) { poser(nom, libelle(x)); if (m) poser(`${m}:${nom}`, libelle(x)); } };
    if (fichier === 'app.json') { tous(d.roles); continue; }
    if (fichier === 'trial.json') { tous(d.personas); continue; }
    if (/\/module\.json$/.test(fichier)) poser(d.name ?? m, d.label);
    else if (/\/domain\.json$/.test(fichier)) {
      tous(d.entities, (x) => x?.label?.singular);
      tous(d.enums);
      for (const [nom, e] of Object.entries(d.entities ?? {})) for (const [membre, x] of Object.entries({ ...e?.attributes, ...e?.relations })) { poser(membre, x?.label); poser(`${nom}.${membre}`, x?.label); }
    } else if (/\/rules\.json$/.test(fichier)) tous(d.rules);
    else if (/\/roles\.json$/.test(fichier)) tous(d.roles);
    else if (/\/events\.json$/.test(fichier)) tous(d.events);
    else if (/\/notifications\.json$/.test(fichier)) tous(d.notifications);
    else if (/\/settings\.json$/.test(fichier)) tous(d.settings);
    else if (/\/documents\.json$/.test(fichier)) tous(d.documents);
    else if (/\/feature\.json$/.test(fichier)) poser(d.name ?? fichier.split('/').at(-2), d.label);
    else if (/\/scenarios\.json$/.test(fichier)) for (const s of d.scenarios ?? []) poser(s.id, s.label);
    else if (/\/screens\/[^/]+\.json$/.test(fichier)) poser(fichier.split('/').at(-1).replace(/\.json$/, ''), d.title);
    else if (d.type === 'workflow') for (const t of d.transitions ?? []) poser(t.id, t.label);
  }
  return noms;
}

const MOTS = [
  [/\bd'aucune entité\b/g, 'd\'aucun objet'], [/\baucune entité\b/g, 'aucun objet'], [/\bune entité cloisonnée/g, 'un objet réparti par structure'], [/\bentité cloisonnée/g, 'objet réparti par structure'],
  [/\b(u)ne (autre )?entité/gi, '$1n $2objet'], [/\bcette entité/g, 'cet objet'], [/\bCette entité/g, 'Cet objet'], [/\bquelle entité/g, 'quel objet'], [/\bentités/g, 'objets'], [/\bEntités/g, 'Objets'], [/\bentité/g, 'objet'], [/\bEntité/g, 'Objet'],
  [/\bpersonas\b/g, 'personnes d\'essai'], [/\baucun persona\b/g, 'aucune personne d\'essai'], [/\bun persona\b/g, 'une personne d\'essai'], [/\ble persona\b/g, 'la personne d\'essai'], [/\bdu persona\b/g, 'de la personne d\'essai'], [/\bpersona\b/g, 'personne d\'essai'],
  [/\brôles? applicatifs?( du manifeste)?/g, (m) => (/^rôles/.test(m) ? 'rôles de l\'application' : 'rôle de l\'application')],
  [/Manifeste du projet/g, 'Réglages de l\'application'], [/\bdu manifeste( du projet)?/g, 'de l\'application'], [/\ble manifeste( du projet)?/g, 'la page « Application »'],
  [/\bworkflows\b/g, 'cycles de vie'], [/\bworkflow\b/g, 'cycle de vie'], [/\bénumération/g, 'liste de valeurs'],
  [/,? ?\((?:auth\.[a-zA-Z.]+|[a-zA-Z]+\.json|trial\.json|covers : [^)]*|key|measure|group|entity|behaviors\.[a-zA-Z]+|maxItems|renderOnly|readOnly|accept|maxSize)\)/g, ''],
  [/ (?:dans|de) (?:[a-z]+\.json)(?: du module)?/g, ' dans ce module'],
  [/\bjeu d'essai \(trial\.json\)/g, 'jeu d\'essai'], [/\bmodules\.(?:catalog|local)\b/g, 'la page « Application »'],
];
const general = (t) => t.split(/(« [^»]*(?:« [^»]*»[^»]*)*»)/).map((x, i) => (i % 2 ? x : MOTS.reduce((s, [de, vers]) => s.replace(de, vers), x))).join('');
const majuscule = (t) => t.charAt(0).toUpperCase() + t.slice(1);

/** Messages que l'analyste rencontre le plus : la phrase dit ce qui manque et ce que cela fait à l'application. */
const PHRASES = {
  'exigence-non-realisee': ({ id }) => `L'exigence ${id} n'est reliée à rien : dites ce qui la réalise.`,
  'exigence-sans-scenario': ({ id }) => `Aucun scénario ne vérifie l'exigence ${id}.`,
  'role-inatteignable': ({ cites: [role] }) => role && `Personne ne peut encore avoir le rôle ${role} : réunissez-le dans un rôle de l'application, sur la page « Droits ».`,
  'role-sans-persona': ({ cites: [role] }) => role && `Aucune personne d'essai n'a le rôle ${role} : il ne sera pas essayé.`,
  'regle-jamais-appliquee': ({ cites: [regle] }) => regle && `La règle ${regle} ne sert nulle part : elle est sans effet.`,
  'notification-inutilisee': ({ cites: [message] }) => message && `Le message ${message} n'est jamais envoyé.`,
  'cle-absente': ({ cites: [objet] }) => objet && `On ne sait pas à quoi reconnaître un enregistrement de ${objet} : choisissez l'attribut qui l'identifie, dans les réglages de cet objet.`,
  'persona-sans-utilisateur': ({ message, cites: [qui] }) => qui && /pas de login/.test(message) && `La personne d'essai ${qui} n'a pas d'identifiant : elle ne peut pas ouvrir l'application.`,
  'jeu-d-essai-absent': () => 'Des scénarios sont décrits, mais le jeu d\'essai n\'a encore personne pour les jouer.',
  'obligatoire-non-renseignable': ({ cites: [champ] }) => champ && `${champ} est obligatoire, mais en lecture seule et sans valeur par défaut : personne ne pourra le remplir.`,
  'a-implementer-sans-scenario': ({ message }) => `${majuscule(general(message).split(',')[0])}, et aucun scénario ne la vérifie.`,
  schema: ({ message, lieu }) => { const m = /requiert la propriété « ?([^ »]+)/.exec(message); return m ? `Une information obligatoire manque ici : « ${m[1]} ».` : lieu && `Une valeur n'est pas admise ici : ${general(message)}.`; },
};

/**
 * Une anomalie prête à montrer : { ..., message, lieu, technique }. `technique` est le message du validateur quand la
 * phrase montrée en diffère. `noms` vient de nomsDuProjet, calculé une fois pour toute une liste.
 */
export function enMots(a, lire, noms = new Map()) {
  const lieu = general(decrireLieu(a.fichier, a.chemin, lire));
  const nommer = (t) => t.replace(/« ([A-Za-z_][\w:.-]*) »/g, (tout, nom) => (noms.get(nom) ? g(noms.get(nom)) : tout));
  const nomme = nommer(a.message);
  const cites = [...nomme.matchAll(/« [^»]+ »/g)].map((m) => m[0]);
  const phrase = Object.hasOwn(PHRASES, a.code) ? PHRASES[a.code]({ message: nomme, cites, lieu, id: /\b([A-Z]+\d+)\b/.exec(a.message)?.[1] ?? '' }) : null;
  const message = phrase || `${majuscule(general(nomme)).replace(/\.$/, '')}.`;
  return { ...a, message, lieu, ...(message.replace(/\.$/, '').toLowerCase() === a.message.replace(/\.$/, '').toLowerCase() ? {} : { technique: a.message }) };
}

/** Une liste d'anomalies d'un espace, dans les mots du studio. */
export function anomaliesEnMots(espace, anomalies) {
  if (!anomalies.length) return [];
  const noms = nomsDuProjet(espace.fichiers);
  return anomalies.map((a) => enMots(a, (f) => espace.fichiers.get(f), noms));
}
