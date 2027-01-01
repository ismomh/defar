// Réserves d'un bon de livraison, dites à l'analyste (maquette UX-A, docs/design/maquettes/UX-A-B-C-L5). La chaîne de
// fabrication écrit chaque réserve en une phrase technique (docs/fabrication.md) ; ici, chacune reçoit un titre, une
// explication en mots du métier, le groupe où elle se range et l'élément à ouvrir. Le texte du bon reste joint, tel
// quel : c'est lui que porte la signature. Une réserve d'une forme inconnue garde son texte pour titre : elle n'est
// jamais cachée. Fonctions pures.
import { createHash } from 'node:crypto';
import { adresseDe } from './adresses.js';

/** Groupes, dans l'ordre où ils se lisent ; [clé, titre]. */
export const GROUPES = [
  ['echec', 'Exigences en échec'], ['hypotheses', 'Hypothèses à confirmer'], ['exigences', 'Exigences non couvertes'], ['scenarios', 'Ce qu\'aucun scénario ne vérifie'],
  ['droits', 'Droits et structures'], ['parametres', 'Paramètres'], ['documents', 'Documents'], ['reprises', 'Reprises de données'], ['services', 'Services extérieurs'],
  ['traitements', 'Traitements planifiés'], ['modele', 'Avertissements du modèle'], ['catalogue', 'Modules du catalogue'], ['production', 'Mise en production'], ['autres', 'Autres réserves'],
];

/** Identifiant d'une réserve : l'empreinte courte de son texte (deux réserves de même texte n'en font qu'une). */
export const idReserve = (texte) => createHash('sha256').update(texte).digest('hex').slice(0, 16);

const majuscule = (t) => t.charAt(0).toUpperCase() + t.slice(1);
const nombreDeControles = (n) => (n > 1 ? `${n.toLocaleString('fr-FR')} contrôles tirés du modèle ont vérifié les droits et les règles` : 'Un contrôle tiré du modèle a vérifié une partie');
const point = (t) => (/[.!?»]$/.test(t) ? t : `${t}.`);
/** « module:nom » → [module, nom]. */
const couper = (ref) => [ref.slice(0, ref.indexOf(':')), ref.slice(ref.indexOf(':') + 1)];

/**
 * Lecture du modèle dont parlent les réserves : `lire(fichier)` rend un document de l'espace (chemin relatif), ou
 * undefined ; `catalogue` : { module: libellé } des modules du catalogue disponibles.
 */
function noms({ lire = () => undefined, catalogue = {} }) {
  const module = (m) => lire(`modules/${m}/module.json`)?.label ?? catalogue[m] ?? m;
  return {
    module,
    /** Règle d'un module : son libellé et sa fonctionnalité (pour l'ouvrir), cherchée dans les fonctionnalités. */
    regle(m, nom) {
      for (const f of lire(`modules/${m}/module.json`)?.features ?? []) {
        const r = lire(`modules/${m}/features/${f}/rules.json`)?.rules?.[nom];
        if (r) return { label: r.label ?? nom, element: { sorte: 'regle', module: m, fonctionnalite: f, nom } };
      }
      return { label: nom, element: null };
    },
    role: (m, nom) => lire(`modules/${m}/roles.json`)?.roles?.[nom]?.label ?? nom,
    /** Automatisme d'un module (service, traitement), par son nom de fichier. */
    automatisme(m, nom) {
      for (const f of lire(`modules/${m}/module.json`)?.features ?? []) {
        const d = lire(`modules/${m}/features/${f}/${nom}.json`);
        if (d) return { label: d.label ?? nom, element: { sorte: 'automatisme', module: m, fonctionnalite: f, nom } };
      }
      return { label: nom, element: null };
    },
  };
}

/** Libellé et adresse d'une partie à implémenter (« module:rules.nom », « module:subscriptions.nom »…). */
export function decrirePartie(element, contexte = {}) {
  const N = noms(contexte);
  const [m, reste] = couper(element);
  const [sorte, ...suite] = reste.split('.');
  const nom = suite.join('.');
  if (sorte === 'rules') { const r = N.regle(m, nom); return { label: r.label, module: N.module(m), element: r.element }; }
  return { label: nom || reste, module: N.module(m), element: null };
}

/** Formes connues : [motif, (résultat du motif, noms) → { groupe, titre, explication, consequence?, liens? }]. */
const FORMES = [
  [/^Avertissement du validateur \(([^)]+)\) — (\S+)[^:]* : ([\s\S]*)$/, (m) => ({
    groupe: 'modele', titre: majuscule(point(m[3])), explication: 'Le modèle est utilisable, mais ce point mérite une vérification.', liens: [['Voir les anomalies', '#/anomalies']],
  })],
  [/^Notion sans effet dans l'application de référence : « (.+?) » \([^)]*\) — \S+ \S+ : ([\s\S]*)$/, (m) => ({
    groupe: 'modele', titre: `« ${m[1]} » est écrit dans le modèle, mais ne fait rien`, explication: majuscule(point(m[2].replace(/\.$/, ''))),
  })],
  [/^Migration de la base de production : .*? — ([\s\S]*)$/, (m) => ({
    groupe: 'production', titre: 'La mise à jour des données attend une décision', explication: point(m[1]), consequence: 'À trancher avant de livrer.',
  })],
  [/^Mise à jour de la version (\S+) : ([\s\S]*)$/, (m) => {
    const base = { groupe: 'production', liens: [['Voir la version', '#/livrees']] };
    const t = m[2];
    if (/n'est pas préparée/.test(t)) return { ...base, titre: 'La mise à jour n\'est pas préparée', explication: `La version ${m[1]} est en service. Préparer la suivante fige son contenu et vos réponses sur ses données.` };
    if (/en attente/.test(t)) return { ...base, titre: 'Des données existantes attendent votre décision', explication: `La fabrication ne sait pas ce que deviennent certaines données de la version ${m[1]}.`, consequence: 'À trancher avant de livrer.' };
    if (/^non répétée/.test(t)) return { ...base, titre: 'La mise à jour n\'a pas été essayée sur une copie des données', explication: 'L\'exploitant le fait à partir d\'une sauvegarde, puis vous rend un compte rendu.', consequence: 'À faire avant la mise en service.' };
    if (/^répétition périmée/.test(t)) return { ...base, titre: 'L\'essai sur une copie des données est à refaire', explication: 'Le modèle ou une décision a changé depuis.', consequence: 'À refaire avant la mise en service.' };
    if (/^scénarios de mise à jour non joués/.test(t)) return { ...base, titre: 'Des scénarios de mise à jour n\'ont pas été joués', explication: point(majuscule(t.split(', ').slice(1).join(', '))) };
    if (/a trouvé un écart/.test(t)) return { ...base, titre: 'L\'essai sur une copie des données a trouvé un écart', explication: point(majuscule(t.split(' — ')[1])), consequence: 'La version ne doit pas être mise en service en l\'état.' };
    return { ...base, titre: 'Des demandes en cours changent de chemin', explication: 'Un circuit ou un état change pendant qu\'elles attendent. Aucun scénario ne joue leur passage d\'une version à l\'autre : seul l\'essai sur une copie des données l\'éprouve.' };
  }],
  [/^Historique : (\d+) constat/, (m) => ({
    groupe: 'production', titre: 'L\'historique des actes n\'est pas vérifié sur l\'application', explication: `La cible ne le sert pas. ${m[1] === '1' ? 'Une vérification n\'a été faite' : `${m[1]} vérifications n'ont été faites`} que sur l'aperçu.`,
  })],
  [/^L'implémentation de (\S+) a changé depuis ce que consigne sa provenance/, (m, N, c) => ({
    groupe: 'scenarios', titre: `Le code de « ${decrirePartie(m[1], c).label} » a changé sans trace`, explication: 'Il n\'est plus celui que l\'auteur consigné a remis, et rien ne dit qui l\'a modifié.', element: decrirePartie(m[1], c).element,
  })],
  [/^La partie à implémenter (\S+) n'est vérifiée par aucun scénario/, (m, N, c) => ({
    groupe: 'scenarios', titre: `Aucun scénario ne vérifie « ${decrirePartie(m[1], c).label} »`, explication: 'Cette règle est écrite par un développeur : sans scénario, rien ne dit qu\'elle fait ce qui est demandé.', element: decrirePartie(m[1], c).element,
  })],
  [/^La partie à implémenter (\S+) n'a pas de scénario tenu à l'écart/, (m, N, c) => ({
    groupe: 'scenarios', titre: `« ${decrirePartie(m[1], c).label} » n'a pas de vérification indépendante`, explication: 'Des scénarios la vérifient, mais celui qui l\'a écrite les connaissait tous. Un scénario tenu à l\'écart lèverait la réserve.', element: decrirePartie(m[1], c).element,
  })],
  [/^La fonctionnalité « (.+) » \((\S+)\) n'a aucun scénario/, (m) => {
    const [module, nom] = couper(m[2]);
    return { groupe: 'scenarios', titre: `La fonctionnalité « ${m[1]} » n'a aucun scénario`, explication: 'Rien ne dit ce qu\'elle doit faire : seuls les contrôles tirés du modèle l\'ont vérifiée.', element: { sorte: 'fonctionnalite', module, nom } };
  }],
  [/^Module du catalogue « (\S+) » : .*? — ([\s\S]*?)\.?$/, (m, N) => {
    const f = /fonctionnalité\(s\) sans scénario dans ce projet : ([^;]*)/.exec(m[2])?.[1].trim();
    const p = /ne déclarent pas couvrir : (.*)$/.exec(m[2])?.[1].split(', ').length ?? 0;
    const suite = [f && `Ce que les scénarios de ce projet ne jouent pas : ${f.replace(/\.$/, '')}`, p && `${p > 1 ? `${p} règles à développer ne sont pas couvertes` : 'une règle à développer n\'est pas couverte'} non plus`].filter(Boolean).join(' ; ');
    return { groupe: 'catalogue', titre: `Le module « ${N.module(m[1])} » n'est pas vérifié ici`, explication: `Il se vérifie quand il est publié dans le catalogue.${suite ? ` ${majuscule(point(suite))}` : ''}`, consequence: 'Vous acceptez de vous appuyer sur la version du catalogue.' };
  }],
  [/^Garantie « au moins une fois » : chaque requête vers (.+?) porte/, (m, N) => {
    const s = m[1].split(', ').map((x) => N.automatisme(...couper(x)));
    return { groupe: 'services', titre: `${s.map((x) => `« ${x.label} »`).join(', ')} : un même envoi peut arriver deux fois`, explication: 'Chaque envoi porte un numéro unique, le même s\'il est répété. Un service qui l\'ignore peut enregistrer un doublon.', element: s.length === 1 ? s[0].element : null };
  }],
  [/^Appels en échec conservés/, () => ({
    groupe: 'services', titre: 'Un envoi en échec garde son contenu', explication: 'Il peut contenir des données personnelles, jusqu\'à ce que l\'exploitant le traite. Il n\'est jamais renvoyé tout seul.',
  })],
  [/^Appel sans onFailure : l'abonnement (\S+) appelle (\S+) (\S+)/, (m, N) => {
    const s = N.automatisme(...couper(m[2]));
    return { groupe: 'services', titre: `Personne n'est prévenu si un envoi vers « ${s.label} » échoue`, explication: 'L\'envoi reste seulement dans la liste des envois en échec, que lit l\'exploitant.', element: s.element };
  }],
  [/^Ordre non garanti : (\S+) est livré .* \((\S+) \S+\)/, (m, N) => {
    const s = N.automatisme(...couper(m[2]));
    return { groupe: 'services', titre: `Les envois vers « ${s.label} » peuvent arriver dans le désordre`, explication: 'Deux changements rapprochés d\'un même enregistrement peuvent être reçus dans l\'ordre inverse.', element: s.element };
  }],
  [/^Opération qu'aucun scénario ne constate : (\S+) (\S+) /, (m, N) => {
    const s = N.automatisme(...couper(m[1]));
    return { groupe: 'services', titre: `Aucun scénario ne vérifie ce qui est envoyé à « ${s.label} »`, explication: `L'opération « ${m[2]} » est essayée par les contrôles, mais personne n'a écrit ce qu'elle doit contenir.`, element: s.element };
  }],
  [/^Changement de périodicité d'un minuteur entre deux versions/, () => ({
    groupe: 'traitements', titre: 'Changer l\'heure d\'un traitement peut faire sauter un passage', explication: 'Lors d\'une mise à jour, un passage peut être sauté, jamais fait deux fois.',
  })],
  [/^Identité tirée du nom de fichier : ([\s\S]*)$/, (m) => ({
    groupe: 'traitements', titre: /minuteur/.test(m[1]) ? 'Renommer un traitement lui fait perdre son suivi' : 'Renommer un service change ce que l\'exploitant doit fournir',
    explication: [/minuteur/.test(m[1]) && 'Un traitement renommé repart de zéro et peut manquer un passage.', /un service/.test(m[1]) && 'Un service renommé demande de nouveaux réglages à l\'exploitant.'].filter(Boolean).join(' '),
  })],
  [/^Extension de socle \(([^)]+)\)/, (m) => ({ groupe: 'production', titre: 'Une partie de la plateforme n\'est pas vérifiée ici', explication: `L'extension « ${m[1].replace(/^element:/, '')} » est du code de la plateforme, vérifié à part.` })],
  [/^Paramètre lu par une validation : « (.+?) » \((\S+)\), lu par (\S+?(?:, \S+?)*) ;/, (m, N) => {
    const regles = m[3].split(', ').map((x) => N.regle(...couper(x)));
    const [module, nom] = couper(m[2]);
    return {
      groupe: 'parametres', titre: `Changer « ${m[1]} » peut bloquer des enregistrements existants`,
      explication: `${regles.length > 1 ? 'Les règles' : 'La règle'} ${regles.map((r) => `« ${r.label} »`).join(', ')} ${regles.length > 1 ? 'lisent' : 'lit'} ce paramètre. Un enregistrement déjà accepté peut être refusé à sa prochaine modification.`,
      liens: [['Ouvrir le paramètre', adresseDe({ sorte: 'parametre', module, nom })], ...(regles.length === 1 && regles[0].element ? [['Ouvrir la règle', adresseDe(regles[0].element)]] : [])],
    };
  }],
  [/^Texte qui recopie la valeur livrée de « (.+?) » \((\S+), ([^)]*)\) : ([\s\S]*?) ; il deviendra faux/, (m) => {
    const [module, nom] = couper(m[2].replace(/,$/, ''));
    return { groupe: 'parametres', titre: `Des textes recopient « ${m[3]} »`, explication: `Ils deviendront faux si la valeur de « ${m[1]} » change. ${point(majuscule(m[4].replace(/ \([^()]*(?: › [^()]*)+\)/g, '')))}`, liens: [['Ouvrir le paramètre', adresseDe({ sorte: 'parametre', module, nom })]] };
  }],
  [/^Administration de l'organisation : (.*?) (?:écrit|écrivent) l'organigramme/, (m, N) => {
    const refs = [...m[1].matchAll(/([a-z0-9-]+):([\w-]+) \(/g)].map((x) => ({ module: x[1], nom: x[2] }));
    const r = refs.map((x) => `« ${N.role(x.module, x.nom)} »`).join(', ');
    return {
      groupe: 'droits', titre: `${refs.length > 1 ? 'Les rôles' : 'Le rôle'} ${r} ${refs.length > 1 ? 'tiennent' : 'tient'} les droits de chacun`,
      explication: 'Il modifie l\'organigramme ou le rattachement des personnes, donc ce que chacun peut voir. La fabrication vérifie que personne ne change son propre rattachement, pas l\'usage qui est fait du reste.'.replace(/^Il modifie/, refs.length > 1 ? 'Ils modifient' : 'Il modifie'),
      consequence: 'À réserver à des personnes de confiance.', liens: [['Voir les droits', '#/modele/droits']],
    };
  }],
  [/^Document « (.+?) » \((\S+)\) (non approuvé|approuvé sur un autre rendu)[^:]* : ([\s\S]*)$/, (m) => {
    const [module, nom] = couper(m[2]);
    const jamais = /aucune approbation/.test(m[4]);
    return { groupe: 'documents', titre: jamais ? `Le rendu de « ${m[1]} » n'est pas approuvé` : `« ${m[1]} » a changé depuis son approbation`, explication: jamais ? 'Personne n\'a encore relu le document rempli.' : 'Le document rempli n\'est plus celui qui a été approuvé : relisez-le.', element: { sorte: 'document', module, nom } };
  }],
  [/^Reprise « (.+?) » \((\S+)\) : ([\s\S]*)$/, (m) => {
    const [module, nom] = couper(m[2]);
    const t = m[3];
    const base = { groupe: 'reprises', element: { sorte: 'reprise', module, nom } };
    if (/^jouée par aucun scénario/.test(t)) return { ...base, titre: `Aucun scénario ne vérifie la reprise « ${m[1]} »`, explication: 'Ni son contrôle ni son application ne sont vérifiés.' };
    if (/s'écrivent sans transition/.test(t)) return { ...base, titre: `« ${m[1]} » écrit des enregistrements déjà avancés`, explication: `${majuscule(t.replace(/ s'écrivent sans transition.*$/, ''))} : aucune action ne se déclenche et personne n'est prévenu.` };
    if (/^avec la mise à jour/.test(t)) return { ...base, titre: `« ${m[1]} » peut modifier ce qu'elle a déjà écrit`, explication: `Un fichier corrigé change les enregistrements de la reprise que personne n'a touchés depuis.${/états clos restent protégés/.test(t) ? ' Les états clos restent protégés.' : ''}` };
    if (/correctClosed/.test(t)) return { ...base, titre: `« ${m[1]} » peut corriger des enregistrements clos`, explication: `C'est une correction exceptionnelle. Motif déclaré : ${point(t.split('Motif déclaré : ')[1] ?? 'non donné')}` };
    if (/unscoped/.test(t)) return { ...base, titre: `« ${m[1]} » accepte des lignes sans structure`, explication: 'Ces enregistrements ne seront visibles que des rôles qui voient toutes les structures.' };
    return { ...base, titre: `« ${m[1]} » ne contrôle pas tout`, explication: point(majuscule(t.replace(/ : la contrainte \w+ n'est pas contrôlée pendant la reprise\.?$/, ' : ce contrôle n\'est pas fait pendant la reprise'))) };
  }],
  [/^Cible « reference »/, () => ({
    groupe: 'production', titre: 'Aucune application de production n\'a été fabriquée', explication: 'Ce bon vaut pour le modèle et son aperçu. Pour mettre en service, il faut fabriquer pour la cible de production.', consequence: 'Le responsable applicatif ne peut pas signer ce bon.',
  })],
  [/^Courriels : le manifeste ne dit pas où lire l'adresse/, () => ({
    groupe: 'production', titre: 'Aucun courriel ne partira', explication: 'L\'application ne sait pas où lire l\'adresse des personnes. Les avis restent dans l\'application.', consequence: 'À renseigner si les personnes doivent être prévenues par courriel.',
  })],
  [/^Courriels : l'adresse « (.+?) » \(\S+\) est facultative/, (m) => ({
    groupe: 'production', titre: 'Une personne sans adresse ne reçoit pas de courriel', explication: `Le champ « ${m[1]} » peut rester vide. La personne n'est alors prévenue que dans l'application.`,
  })],
  [/^Courriels : message\(s\) dont aucun scénario ne constate l'envoi \(emailed\) : ([\s\S]*?)\.$/, (m) => ({
    groupe: 'scenarios', titre: 'Aucun scénario ne vérifie l\'envoi de certains courriels', explication: `Messages concernés : ${point(m[1])}`,
  })],
  [/^Courriels : (\d+) constat/, (m) => ({
    groupe: 'production', titre: 'L\'envoi des courriels n\'est pas vérifié sur l\'application', explication: `La cible n'envoie pas de courriel. ${m[1] === '1' ? 'Une vérification n\'a été faite' : `${m[1]} vérifications n'ont été faites`} que sur l'aperçu.`,
  })],
  [/^Exigence (\S+) en échec : .*? — « ([\s\S]*) »$/, (m) => ({ groupe: 'echec', titre: `${m[1]} : ${m[2]}`, explication: 'Au moins un scénario qui la vérifie échoue.', liens: [['Ouvrir dans Besoin', '#/besoin']] })],
  [/^Exigence (\S+) non couverte : .*? — « ([\s\S]*) »$/, (m, N, c) => ({ groupe: 'exigences', titre: `${m[1]} : ${m[2]}`, explication: `Aucun scénario réussi ne la vérifie.${c.controles?.get(m[1]) ? ` ${nombreDeControles(c.controles.get(m[1]))} de ce qui la réalise, sans dire si c'est bien ce que vous demandiez : un scénario le dirait.` : ''}`, liens: [['Ouvrir dans Besoin', '#/besoin']] })],
  [/^Hypothèse (\S+) rejetée par l'analyste mais encore mise en œuvre .*? — « ([\s\S]*) »$/, (m) => ({ groupe: 'hypotheses', titre: `${m[1]} : ${m[2]}`, explication: 'Vous l\'avez rejetée, mais le modèle l\'applique encore.', liens: [['Ouvrir dans Besoin', '#/besoin']] })],
  [/^Hypothèse (\S+) à confirmer par l'analyste \(prise par (l'analyste|l'assistant) ; (.*?)\) — « ([\s\S]*) »$/, (m) => ({
    groupe: 'hypotheses', titre: `${m[1]} : ${m[4]}`, explication: /^aucun scénario/.test(m[3]) ? 'Aucun scénario ne la vérifie.' : /en échec/.test(m[3]) ? 'Un scénario qui la vérifie échoue.' : 'Vérifiée par au moins un scénario.', consequence: `Prise par ${m[2]}.`, liens: [['Ouvrir dans Besoin', '#/besoin']],
  })],
];

const LIENS = { regle: 'Ouvrir la règle', fonctionnalite: 'Ouvrir la fonctionnalité', automatisme: 'Ouvrir l\'automatisme', document: 'Ouvrir le document', reprise: 'Ouvrir la reprise' };

/** Une réserve dite à l'analyste : { id, groupe, titre, explication, consequence, liens: [{ libelle, adresse }], texte }. */
export function decrireReserve(texte, contexte = {}) {
  const N = noms(contexte);
  for (const [motif, dire] of FORMES) {
    const m = motif.exec(texte);
    if (!m) continue;
    const { element = null, liens = [], ...r } = dire(m, N, contexte);
    const adresse = element ? adresseDe(element) : null;
    return {
      id: idReserve(texte), consequence: null, ...r,
      liens: [...liens.map(([libelle, a]) => ({ libelle, adresse: a })), ...(adresse ? [{ libelle: LIENS[element.sorte] ?? 'Ouvrir', adresse }] : [])].filter((l) => l.adresse),
      texte,
    };
  }
  return { id: idReserve(texte), groupe: 'autres', titre: texte, explication: '', consequence: null, liens: [], texte };
}

/** Réserves d'un bon, sans doublon, rangées par groupe : [{ cle, titre, reserves }]. */
export function reservesParGroupe(textes, contexte = {}) {
  const toutes = [...new Set(textes)].map((t) => decrireReserve(t, contexte));
  return GROUPES.map(([cle, titre]) => ({ cle, titre, reserves: toutes.filter((r) => r.groupe === cle) })).filter((g) => g.reserves.length);
}
