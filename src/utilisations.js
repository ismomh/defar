// Index « où est utilisé » (docs/conception-studio-echelle.md, décision 9 et section 8) : pour chaque élément du
// modèle, les éléments qui le citent. Calculé sur les fichiers, sans exécuter le modèle, en inversant les
// descripteurs de références que le renommage connaît déjà (REFERENCES_NOYAU et références des types, src/references.js),
// lus avec les mêmes lecteurs (outilsDesReferences) : l'index ne peut pas diverger du renommage. S'y ajoutent les
// trois genres que seul l'index lit (transition, ecran, fonctionnalite) et un second saut : un écran qui cite une
// règle (when, filter) est rapporté aussi aux membres, rôles et paramètres que cite l'expression de cette règle.
//
// Les scénarios tenus à l'écart (holdout) ne sont jamais lus : ils ne doivent pas fuiter vers le studio ni l'IA.
import { parcourirExpression } from './operateurs.js';
import { REGLES_PLATEFORME } from './regles.js';
import {
  contexte, correspondances, descripteursDuFichier, nomsDesDonnees, outilsDesReferences, resoudre, sorteDeFichier,
} from './references.js';

/** Clé d'un élément cité : « sorte|module|… ». */
export function cleElement(e) {
  switch (e.sorte) {
    case 'membre': return `membre|${e.module}|${e.entite}|${e.nom}`;
    case 'transition': return `transition|${e.module}|${e.fonctionnalite}|${e.cycle}|${e.nom}`;
    case 'ecran': case 'cycle': case 'automatisme': case 'regle': case 'abonnement': case 'scenario':
      return `${e.sorte}|${e.module ?? ''}|${e.fonctionnalite ?? ''}|${e.nom ?? ''}`;
    default: return `${e.sorte}|${e.module ?? ''}|${e.nom ?? ''}`;
  }
}

const base = (fichier) => fichier.split('/').at(-1).replace(/\.json$/, '');

/**
 * Élément du modèle que désigne un lieu (fichier et pointeur, liste de segments) : l'élément qui contient le
 * lieu, avec sa sorte, son module, sa fonctionnalité et son nom, et le membre ou la transition visés quand le
 * lieu est dedans. Sert à l'index (élément qui cite) et aux anomalies (élément à ouvrir) ; null hors du modèle.
 */
export function elementDuLieu(espace, fichier, chemin = []) {
  const { sorte, module } = sorteDeFichier(fichier);
  const doc = espace.fichiers.get(fichier);
  const f = /^modules\/[^/]+\/features\/([^/]+)\//.exec(fichier)?.[1];
  const [c0, c1, c2, c3] = chemin;
  switch (sorte) {
    case 'app': return c0 === 'roles' && c1 !== undefined ? { sorte: 'roleApplicatif', nom: c1 } : { sorte: 'application' };
    case 'module': return { sorte: 'module', module, nom: module };
    case 'domain':
      if (c0 === 'entities' && c1 !== undefined) return { sorte: 'entite', module, nom: c1, ...((c2 === 'attributes' || c2 === 'relations') && c3 !== undefined ? { membre: c3 } : {}) };
      if (c0 === 'enums' && c1 !== undefined) return { sorte: 'enumeration', module, nom: c1 };
      return { sorte: 'module', module, nom: module };
    case 'roles': return c0 === 'roles' && c1 !== undefined ? { sorte: 'role', module, nom: c1 } : { sorte: 'module', module, nom: module };
    case 'settings': return c1 !== undefined ? { sorte: 'parametre', module, nom: c1 } : { sorte: 'module', module, nom: module };
    case 'documents': return c1 !== undefined ? { sorte: 'document', module, nom: c1 } : { sorte: 'module', module, nom: module };
    case 'imports': return c1 !== undefined ? { sorte: 'reprise', module, nom: c1 } : { sorte: 'module', module, nom: module };
    case 'events': return c1 !== undefined ? { sorte: 'evenement', module, nom: c1 } : { sorte: 'module', module, nom: module };
    case 'notifications': return c1 !== undefined ? { sorte: 'notification', module, nom: c1 } : { sorte: 'module', module, nom: module };
    case 'feature': return { sorte: 'fonctionnalite', module, nom: f };
    case 'screen': return { sorte: 'ecran', module, fonctionnalite: f, nom: base(fichier) };
    case 'rules': return c1 !== undefined ? { sorte: 'regle', module, fonctionnalite: f, nom: c1 } : { sorte: 'fonctionnalite', module, nom: f };
    case 'actions': return c1 !== undefined ? { sorte: 'action', module, fonctionnalite: f, nom: c1 } : { sorte: 'fonctionnalite', module, nom: f };
    case 'subscriptions': {
      const a = c1 !== undefined ? doc?.subscriptions?.[c1] : null;
      return a ? { sorte: 'abonnement', module, fonctionnalite: f, nom: a.id ?? String(c1) } : { sorte: 'fonctionnalite', module, nom: f };
    }
    case 'scenarios': {
      const s = c1 !== undefined ? doc?.scenarios?.[c1] : null;
      return s ? { sorte: 'scenario', module, fonctionnalite: f, nom: s.id ?? String(c1) } : { sorte: 'fonctionnalite', module, nom: f };
    }
    case 'element': {
      if (doc?.type === 'workflow') {
        const t = c0 === 'transitions' && c1 !== undefined ? doc.transitions?.[c1] : null;
        return { sorte: 'cycle', module, fonctionnalite: f, nom: base(fichier), ...(t?.id ? { transition: t.id } : {}) };
      }
      return { sorte: 'automatisme', module, fonctionnalite: f, nom: base(fichier) };
    }
    case 'data': return { sorte: 'donnees', module, nom: base(fichier) };
    case 'trial': return { sorte: 'jeuEssai' };
    case 'requirements': {
      const x = c1 !== undefined ? doc?.[c0]?.[c1] : null;
      return { sorte: c0 === 'assumptions' ? 'hypothese' : 'exigence', nom: x?.id ?? String(c1 ?? '') };
    }
    case 'provenance': return { sorte: 'provenance', module };
    // Approbation d'un document (signoffs.json, à la racine) : la source est l'approbation elle-même.
    case 'signoffs': return { sorte: 'approbation', nom: c1 ?? '' };
    default: return null;
  }
}

/**
 * Index des utilisations d'un espace : { pour(element) → [{ source, causes, via? }], utilisations (Map clé →
 * liste brute) }. Un élément cité : { sorte: entite | membre | role | regle | parametre | ecran | transition |
 * fonctionnalite, module, nom, entite? (membre), fonctionnalite? et cycle? (transition) }.
 * Chaque utilisation brute : { source (elementDuLieu), cause (genre de la référence), fichier, chemin, via? }.
 */
export function indexDesUtilisations(espace, { precedent = null, changes = null } = {}) {
  const { champsDe, cibleDe, entiteDuComposant, entiteDe: entiteDeLaReference, lecteurDExpression } = outilsDesReferences(espace);
  // Utilisations de chaque fichier (premier saut) : [clé de l'élément cité, utilisation], dans l'ordre de lecture.
  const parFichier = new Map();
  let courantes = null;
  const ajouter = (cible, u) => { courantes.push([cleElement(cible), u]); };

  // Règles nommées des modules locaux : une règle sans préfixe que le module ne déclare pas est une règle de la
  // plateforme (currentUser, roleMembers), qui n'est pas un élément du modèle.
  const reglesLocales = new Set();
  const ecransParId = new Map(); // « module|id » → { nom du fichier, fonctionnalité }
  const workflowsParModule = new Map(); // « module » → [{ fonctionnalite, nom, doc }]
  for (const [fichier, doc] of espace.fichiers) {
    const { sorte, module } = sorteDeFichier(fichier);
    if (sorte === 'rules') for (const n of Object.keys(doc?.rules ?? {})) reglesLocales.add(`${module}|${n}`);
    if (sorte === 'screen') ecransParId.set(`${module}|${typeof doc?.id === 'string' ? doc.id : base(fichier)}`, { nom: base(fichier), fonctionnalite: fichier.split('/')[3] });
    if (sorte === 'element' && doc?.type === 'workflow') {
      if (!workflowsParModule.has(module)) workflowsParModule.set(module, []);
      workflowsParModule.get(module).push({ fonctionnalite: fichier.split('/')[3], nom: base(fichier), doc });
    }
  }
  const regleCible = (ref, moduleFichier) => {
    if (typeof ref !== 'string' || ref === 'expr' || ref === 'toImplement') return null;
    const r = resoudre(ref, moduleFichier);
    if (!ref.includes(':') && !reglesLocales.has(`${r.module}|${r.nom}`) && Object.hasOwn(REGLES_PLATEFORME, r.nom)) return null;
    return { sorte: 'regle', module: r.module, nom: r.nom };
  };
  const noms = nomsDesDonnees(espace);

  // Mise à jour après une écriture (décision 16 du chantier 13) : avec l'index de l'état d'avant (`precedent`) et
  // les fichiers écrits (`changes`), les utilisations d'un fichier non écrit sont reprises telles quelles, à
  // condition que ce qu'elles lisent ailleurs que dans leur fichier (le contexte : structure des domaines,
  // paramètres des règles, règles locales, écrans, cycles, noms des données) n'ait pas changé ; un descripteur de
  // module ou de l'application écrit (types d'éléments, dépendances) fait tout relire.
  const cle = cleDuContexte(espace, { reglesLocales, ecransParId, workflowsParModule, noms });
  const ecrits = changes ? new Set(changes) : null;
  const reprendre = precedent?.parFichier && precedent.cle === cle && ecrits
    && ![...ecrits].some((f) => f === 'app.json' || /^modules\/[^/]+\/module\.json$/.test(f));

  for (const [fichier, document] of espace.fichiers) {
    const { sorte, module: moduleFichier } = sorteDeFichier(fichier);
    if (!sorte) continue;
    if (reprendre && !ecrits.has(fichier) && precedent.parFichier.has(fichier)) { parFichier.set(fichier, precedent.parFichier.get(fichier)); continue; }
    courantes = [];
    parFichier.set(fichier, courantes);
    const fonctionnaliteFichier = /^modules\/[^/]+\/features\/([^/]+)\//.exec(fichier)?.[1];
    for (const d of descripteursDuFichier(espace, sorte, moduleFichier, document)) {
      for (const c of correspondances(document, d.motif)) {
        // Scénarios tenus à l'écart : jamais lus.
        if (sorte === 'scenarios' && document?.scenarios?.[c.chemin[1]]?.holdout) continue;
        const source = elementDuLieu(espace, fichier, c.chemin);
        if (!source) continue;
        const u = { source, cause: d.genre, fichier, chemin: `/${c.chemin.join('/')}` };
        const noter = (cible) => { if (cible) ajouter(cible, u); };
        const entite = entiteDeLaReference(d, document, c, moduleFichier);
        const membre = (ent, nom) => (ent && typeof nom === 'string' ? noter({ sorte: 'membre', module: ent.module, entite: ent.nom, nom }) : null);
        /** Chemin « relation.….attribut » : chaque maillon est un membre de l'entité où il est lu. */
        const chemin = (texte, depart) => {
          if (typeof texte !== 'string' || !depart) return;
          let courante = depart;
          for (const morceau of texte.split('.')) {
            if (!courante) return;
            if (/^[0-9]+$/.test(morceau)) continue;
            membre(courante, morceau);
            courante = cibleDe(courante, morceau);
          }
        };
        const colonne = (texte, depart) => {
          if (typeof texte !== 'string') return;
          const m = /^(-?)((?:countDistinct|sum|avg|min|max|day|month|year):)?(.*)$/.exec(texte);
          if (!m[2] && m[3] === 'count') return;
          chemin(m[3], depart);
        };
        /** Valeurs d'une instance : clés des membres, chemins, lignes des compositions. */
        const valeurs = (v, depart) => {
          if (!depart || v === null || typeof v !== 'object' || Array.isArray(v)) return;
          for (const [nom, x] of Object.entries(v)) {
            if (nom === '_ref') continue;
            if (nom.includes('.')) { chemin(nom, depart); continue; }
            membre(depart, nom);
            const vers = cibleDe(depart, nom);
            if (!vers) continue;
            for (const ligne of Array.isArray(x) ? x : [x]) if (ligne && typeof ligne === 'object' && !Object.hasOwn(ligne, 'ref')) valeurs(ligne, vers);
          }
        };
        const v = c.valeur;
        const cle = c.chemin.at(-1);
        switch (d.genre) {
          case 'entite':
            if (typeof v === 'string') { const r = resoudre(v, moduleFichier); noter({ sorte: 'entite', module: r.module, nom: r.nom }); }
            break;
          case 'cle-entite':
            // La clé d'une entité dans son domaine est sa définition, pas une utilisation.
            if (sorte !== 'domain') noter({ sorte: 'entite', module: moduleFichier, nom: cle });
            break;
          case 'membre':
            membre(entite, v);
            break;
          case 'cle-membre':
            if (sorte !== 'domain') membre(entite, cle);
            break;
          case 'chemin':
            for (const p of Array.isArray(v) ? v : [v]) chemin(p, entite);
            break;
          case 'tri':
          case 'colonne':
            for (const p of Array.isArray(v) ? v : [v]) colonne(p, entite);
            break;
          case 'modele':
            if (typeof v === 'string') for (const [, p] of v.matchAll(/\{\{\s*([^{}]+?)\s*\}\}/g)) chemin(p, entite);
            break;
          case 'valeurs':
            valeurs(v, entite);
            break;
          case 'expression':
          case 'expression-regles': {
            const lecteur = lecteurDExpression(sorte, d, document, c, moduleFichier, entite);
            parcourirExpression(v, (type, _chemin, details) => {
              const lieu = details.mesuree ? resoudre(details.mesuree, moduleFichier) : d.genre === 'expression' ? entite : null;
              const lue = lecteur.lire(type, details);
              if (type === 'mesure') {
                const lue = resoudre(details.entite, moduleFichier);
                noter({ sorte: 'entite', module: lue.module, nom: lue.nom });
                if (details.champ) chemin(details.champ, lue);
              } else if (lue) chemin(lue.nom, lue.entite);
              else if (type === 'regle') {
                noter(regleCible(details.ref, moduleFichier));
                if (lieu) for (const nom of champsDe(details.ref, moduleFichier)) membre(lieu, details.params?.[nom]);
              } else if (type === 'parametre' && typeof details.ref === 'string') {
                const r = resoudre(details.ref, moduleFichier);
                noter({ sorte: 'parametre', module: r.module, nom: r.nom });
              } else if (type === 'role' && typeof details.ref === 'string') noter({ sorte: 'role', module: moduleFichier, nom: details.ref });
            }, ...lecteur.suite);
            break;
          }
          case 'appel-regle':
          case 'parametres-regle': {
            if (v === null || typeof v !== 'object') break;
            const appelee = d.genre === 'appel-regle' ? v.rule : contexte(d.regle, document, c);
            for (const nom of champsDe(appelee, moduleFichier)) membre(entite, v[nom]);
            break;
          }
          case 'scenario': {
            // Entité de chaque instance nommée : jeu d'essai, given, puis étapes create ; clés des valeurs.
            const locaux = new Map(noms);
            for (const jeu of v?.given ?? []) for (const ligne of jeu.rows ?? []) if (ligne?._ref && typeof jeu.entity === 'string') locaux.set(ligne._ref, resoudre(jeu.entity, moduleFichier));
            const entiteDe = (x) => (typeof x === 'string' ? locaux.get(x) ?? null : (typeof x?.entity === 'string' ? resoudre(x.entity, moduleFichier) : null));
            for (const etape of v?.steps ?? []) {
              if (etape.aggregate || etape.emit !== undefined) continue;
              const visee = etape.create ?? etape.list ? resoudre(etape.create ?? etape.list, moduleFichier) : entiteDe(etape.update ?? etape.delete ?? etape.read ?? etape.on);
              if (etape.create && etape.name && visee) locaux.set(etape.name, visee);
              if (!visee) continue;
              valeurs(etape.with, visee);
              valeurs(etape.expect?.values, visee);
              const historique = etape.expect?.history;
              const entrees = Array.isArray(historique) ? historique : historique?.last;
              for (const entree of Array.isArray(entrees) ? entrees : []) valeurs(entree?.values, visee);
            }
            break;
          }
          case 'role':
            if (typeof v === 'string') noter({ sorte: 'role', module: moduleFichier, nom: v });
            break;
          case 'role-qualifie':
            if (typeof v === 'string' && v.includes(':')) { const r = resoudre(v, null); noter({ sorte: 'role', module: r.module, nom: r.nom }); }
            break;
          case 'regle':
            noter(regleCible(v, moduleFichier));
            break;
          case 'parametre':
            if (typeof v === 'string') { const r = resoudre(v, moduleFichier); noter({ sorte: 'parametre', module: r.module, nom: r.nom }); }
            break;
          case 'cle-parametre':
            if (sorte !== 'settings') { const r = resoudre(cle, moduleFichier); noter({ sorte: 'parametre', module: r.module, nom: r.nom }); }
            break;
          case 'document':
            if (typeof v === 'string') { const r = resoudre(v, moduleFichier); noter({ sorte: 'document', module: r.module, nom: r.nom }); }
            break;
          case 'reprise':
            if (typeof v === 'string') { const r = resoudre(v, moduleFichier); noter({ sorte: 'reprise', module: r.module, nom: r.nom }); }
            break;
          case 'cle-reprise':
            // La clé de imports.json est la définition même de la reprise.
            break;
          case 'cle-document':
            // Clé « module:nom » de signoffs.json (approbation) ; la clé de documents.json est la définition même.
            if (sorte !== 'documents' && typeof cle === 'string') {
              const [m, n] = cle.includes(':') ? cle.split(':') : [moduleFichier, cle];
              noter({ sorte: 'document', module: m, nom: n });
            }
            break;
          case 'membre-qualifie':
            if (typeof v === 'string' && v.includes('.')) {
              const [nomEntite, nomMembre] = v.split('.');
              noter({ sorte: 'entite', module: moduleFichier, nom: nomEntite });
              membre({ module: moduleFichier, nom: nomEntite }, nomMembre);
            }
            break;
          case 'etape': {
            // « circuit.nom » d'un cycle de vie de l'entité du document : rapporté au cycle qui porte ce circuit.
            if (typeof v !== 'string' || !entite) break;
            const [circuit] = v.split('.');
            const w = (workflowsParModule.get(entite.module) ?? []).find((x) => typeof x.doc.entity === 'string' && resoudre(x.doc.entity, entite.module).nom === entite.nom && x.doc.approvals?.[circuit]);
            if (w) noter({ sorte: 'cycle', module: entite.module, fonctionnalite: w.fonctionnalite, nom: w.nom });
            break;
          }
          case 'action':
            if (typeof v === 'string') noter({ sorte: 'action', module: moduleFichier, nom: v });
            break;
          case 'cle-role':
          case 'cle-regle':
          case 'cle-action':
            break; // définitions
          case 'element':
          case 'cle-element':
          case 'cle-element-qualifie':
          case 'element-qualifie': {
            let texte = d.genre === 'element' || d.genre === 'element-qualifie' ? v : cle;
            let moduleVise = d.module ? contexte(d.module, document, c) : moduleFichier;
            if (typeof texte !== 'string') break;
            if (d.genre === 'cle-element-qualifie' || d.genre === 'element-qualifie') {
              const i = texte.indexOf(':');
              if (i < 0) break;
              moduleVise = texte.slice(0, i);
              texte = texte.slice(i + 1);
            }
            for (const x of ciblesDUnCheminDElement(texte, moduleVise)) noter(x);
            break;
          }
          case 'transition': {
            // Le cycle de vie d'un bouton : celui qui porte la transition et l'entité du composant, d'abord dans la
            // fonctionnalité de l'écran, sinon ailleurs dans le module (un écran d'approbation vit souvent dans une
            // autre fonctionnalité que le cycle qu'il fait avancer : valider-reservation et reserver-salle).
            if (typeof v !== 'string') break;
            if (sorte !== 'screen') {
              // Hors d'un écran (champ d'un document, étape d'une action) : la transition d'un cycle de vie de l'entité donnée.
              if (!entite) break;
              const w = (workflowsParModule.get(entite.module) ?? []).find((x) => typeof x.doc.entity === 'string' && resoudre(x.doc.entity, entite.module).nom === entite.nom && (x.doc.transitions ?? []).some((t) => t?.id === v));
              if (w) noter({ sorte: 'transition', module: entite.module, fonctionnalite: w.fonctionnalite, cycle: w.nom, nom: v });
              break;
            }
            const candidats = (workflowsParModule.get(moduleFichier) ?? []).filter((w) => (w.doc.transitions ?? []).some((t) => t?.id === v));
            const ici = candidats.filter((w) => w.fonctionnalite === fonctionnaliteFichier);
            const ent = entiteDuComposant(document, c, moduleFichier);
            const surEntite = (w) => {
              if (!ent || typeof w.doc.entity !== 'string') return false;
              const r = resoudre(w.doc.entity, moduleFichier);
              return r.module === ent.module && r.nom === ent.nom;
            };
            const w = ici.find(surEntite) ?? candidats.find(surEntite) ?? ici[0] ?? (candidats.length === 1 ? candidats[0] : null);
            if (w) noter({ sorte: 'transition', module: moduleFichier, fonctionnalite: w.fonctionnalite, cycle: w.nom, nom: v });
            break;
          }
          case 'ecran':
            if (typeof v === 'string') {
              const e = ecransParId.get(`${moduleFichier}|${v}`);
              if (e) noter({ sorte: 'ecran', module: moduleFichier, fonctionnalite: e.fonctionnalite, nom: e.nom });
            }
            break;
          case 'fonctionnalite':
            if (typeof v === 'string') noter({ sorte: 'fonctionnalite', module: moduleFichier, nom: v });
            break;
          default:
            throw new Error(`genre de référence inconnu : ${d.genre}`);
        }
      }
    }
  }

  const utilisations = new Map();
  for (const liste of parFichier.values()) {
    for (const [k, u] of liste) {
      if (!utilisations.has(k)) utilisations.set(k, []);
      utilisations.get(k).push(u);
    }
  }

  // Second saut : un écran qui cite une règle est rapporté aussi à ce que cite l'expression de la règle.
  const parSource = new Map(); // clé de la règle source → [[clé de la cible, utilisation]]
  for (const [cible, liste] of utilisations) {
    for (const u of liste) {
      if (u.source.sorte !== 'regle') continue;
      const k = `${u.source.module}|${u.source.nom}`;
      if (!parSource.has(k)) parSource.set(k, []);
      parSource.get(k).push(cible);
    }
  }
  const sauts = [];
  for (const [cible, liste] of utilisations) {
    if (!cible.startsWith('regle|')) continue;
    // Clé d'une règle citée : « regle|module||nom » (une règle se désigne par son nom dans le module).
    const [, module, , nom] = cible.split('|');
    for (const u of liste) {
      if (u.source.sorte !== 'ecran') continue;
      for (const vise of parSource.get(`${module}|${nom}`) ?? []) {
        if (/^(membre|role|parametre|entite)\|/.test(vise)) sauts.push([vise, { ...u, via: { sorte: 'regle', module, nom } }]);
      }
    }
  }
  for (const [cle, u] of sauts) {
    if (!utilisations.has(cle)) utilisations.set(cle, []);
    utilisations.get(cle).push(u);
  }

  return {
    utilisations,
    // Pour la mise à jour suivante : utilisations de chaque fichier et contexte sous lequel elles ont été lues.
    parFichier,
    cle,
    reprises: reprendre ? [...parFichier.keys()].filter((f) => !ecrits.has(f) && precedent.parFichier.get(f) === parFichier.get(f)).length : 0,
    /**
     * Utilisations d'un élément, une ligne par élément qui le cite (dédoublonnée), avec les genres de référence
     * (causes) et la règle par laquelle passe un second saut (via).
     */
    pour(element, { membres = false, transitions = false } = {}) {
      const brutes = [...(utilisations.get(cleElement(element)) ?? [])];
      // Une entité est aussi utilisée par ce qui cite ses membres (un écran qui affiche ses attributs).
      if (membres && element.sorte === 'entite') {
        const prefixe = `membre|${element.module}|${element.nom}|`;
        for (const [cle, liste] of utilisations) if (cle.startsWith(prefixe)) brutes.push(...liste);
      }
      // Un cycle de vie est aussi utilisé par ce qui déclenche ses transitions (les boutons des écrans) : chaque
      // ligne dit alors quelles transitions elle cite (`transitions`).
      if (transitions && element.sorte === 'cycle') {
        const prefixe = `transition|${element.module}|${element.fonctionnalite}|${element.nom}|`;
        for (const [cle, liste] of utilisations) if (cle.startsWith(prefixe)) brutes.push(...liste.map((u) => ({ ...u, cite: cle.slice(prefixe.length) })));
      }
      return regrouper(brutes, element);
    },
  };
}

/**
 * Contexte que lisent les utilisations d'un fichier hors de ce fichier, sous forme de texte comparable : structure
 * des domaines (ce qui mène d'une entité à une autre : cible des relations, attributs de type reference), paramètres des règles des modules, règles
 * locales, écrans par identifiant, cycles de vie (entité et transitions), noms des lignes de données.
 */
function cleDuContexte(espace, { reglesLocales, ecransParId, workflowsParModule, noms }) {
  const domaines = [];
  const regles = [];
  for (const [fichier, doc] of espace.fichiers) {
    const { sorte, module } = sorteDeFichier(fichier);
    if (sorte === 'domain') {
      const entites = Object.entries(doc?.entities ?? {}).map(([n, e]) => [n,
        Object.entries(e?.attributes ?? {}).filter(([, d]) => d?.type === 'reference').map(([a, d]) => [a, d.reference ?? null]),
        Object.entries(e?.relations ?? {}).map(([r, d]) => [r, d?.target ?? null])]);
      domaines.push([module, entites]);
    } else if (sorte === 'rules') regles.push([fichier, Object.entries(doc?.rules ?? {}).map(([n, r]) => [n, r?.params ?? null])]);
  }
  const cycles = [...workflowsParModule].map(([m, ws]) => [m, ws.map((w) => [w.fonctionnalite, w.nom, w.doc?.entity ?? null, (w.doc?.transitions ?? []).map((t) => t?.id ?? null)])]);
  return JSON.stringify([domaines, regles, [...reglesLocales], [...ecransParId], cycles, [...noms]]);
}

/** Éléments cités par un chemin d'élément (entities.Salle.attributes.nom, rules.x, roles.y, settings.z). */
export function ciblesDUnCheminDElement(texte, module) {
  const p = texte.split('.');
  if (!module) return [];
  if (p[0] === 'entities' && p[1]) {
    const membre = ['attributes', 'relations'].includes(p[2]) ? p[3] : p[2];
    return [{ sorte: 'entite', module, nom: p[1] }, ...(membre && !['attributes', 'relations'].includes(membre) ? [{ sorte: 'membre', module, entite: p[1], nom: membre }] : [])];
  }
  if (p[0] === 'rules' && p[1]) return [{ sorte: 'regle', module, nom: p[1] }];
  if (p[0] === 'roles' && p[1]) return [{ sorte: 'role', module, nom: p[1] }, ...(p.length === 3 ? [{ sorte: 'entite', module, nom: p[2] }] : [])];
  if (p[0] === 'settings' && p[1]) return [{ sorte: 'parametre', module, nom: p[1] }];
  // Cycle de vie d'une fonctionnalité, et la transition citée : un circuit n'a pas de fiche à lui.
  if (p[0] === 'features' && p[2]) return [{ sorte: 'cycle', module, fonctionnalite: p[1], nom: p[2] }, ...(p[3] === 'transitions' && p[4] ? [{ sorte: 'transition', module, fonctionnalite: p[1], cycle: p[2], nom: p[4] }] : [])];
  if (p[0] === 'documents' && p[1]) return [{ sorte: 'document', module, nom: p[1] }];
  if (p[0] === 'imports' && p[1]) return [{ sorte: 'reprise', module, nom: p[1] }];
  if (p[0] === 'actions' && p[1]) return [{ sorte: 'action', module, nom: p[1] }];
  return [];
}

/** Lignes d'utilisation dédoublonnées par élément qui cite (l'élément lui-même exclu). */
function regrouper(brutes, element) {
  const lignes = new Map();
  for (const u of brutes) {
    const s = u.source;
    // Une entité qui se cite elle-même (relation réflexive, contrainte sur ses membres) n'est pas une utilisation.
    if (element.sorte === 'entite' && s.sorte === 'entite' && s.module === element.module && s.nom === element.nom && !s.membre) continue;
    if (element.sorte === s.sorte && cleElement(element) === cleElement(s)) continue;
    const { membre, transition, ...src } = s;
    const cle = cleElement(src);
    if (!lignes.has(cle)) lignes.set(cle, { source: src, causes: new Set(), lieux: [], via: [], cites: new Set() });
    const l = lignes.get(cle);
    l.causes.add(u.cause);
    if (u.cite) l.cites.add(u.cite);
    if (l.lieux.length < 5) l.lieux.push({ fichier: u.fichier, chemin: u.chemin, ...(membre ? { membre } : {}), ...(transition ? { transition } : {}) });
    if (u.via && !l.via.some((x) => x.nom === u.via.nom && x.module === u.via.module)) l.via.push(u.via);
  }
  return [...lignes.values()].map(({ cites, ...l }) => ({ ...l, causes: [...l.causes].sort(), ...(l.via.length ? {} : { via: undefined }), ...(cites.size ? { transitions: [...cites] } : {}) }));
}

/** Segments d'un pointeur JSON (« /entities/Salle/attributes/nom »). */
export const segmentsDuPointeur = (pointeur) => (typeof pointeur === 'string' && pointeur ? pointeur.split('/').slice(1).map((x) => x.replace(/~1/g, '/').replace(/~0/g, '~')) : []);

/**
 * Élément à ouvrir pour un lieu (anomalie, ligne d'utilisation) : celui d'elementDuLieu, le membre ou la transition
 * visés devenant l'élément lui-même ({ sorte: 'membre', module, entite, nom }, { sorte: 'transition', … }) ; null
 * hors du modèle.
 */
export function elementVise(espace, fichier, pointeur) {
  if (typeof fichier !== 'string') return null;
  const e = elementDuLieu(espace, fichier, segmentsDuPointeur(pointeur));
  if (!e) return null;
  if (e.sorte === 'entite' && e.membre) return { sorte: 'membre', module: e.module, entite: e.nom, nom: e.membre };
  if (e.sorte === 'cycle' && e.transition) return { sorte: 'transition', module: e.module, fonctionnalite: e.fonctionnalite, cycle: e.nom, nom: e.transition };
  return e;
}
