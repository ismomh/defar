// Assemblage des maquettes : plan des pages de chaque persona (écrans, enregistrements représentatifs,
// pages « nouveau », sélections d'un maître-détail, tâches), gabarit de l'application, page d'accueil,
// pages des workflows, annotations et fichier d'application au format de wf.
//
// Module pur : les données viennent des sources passées en paramètre (lectures de l'API du moteur).
import { cellule, echapper, elementDeListe, libelleLu, reecrireLiens, serialiser, texteDeFlux } from './html.js';
import { ecransCites, parcourir, traduireEcran } from './ecran.js';
import { duree } from './format.js';
import { svgDe } from '../icones/dessin.js';
import {
  decrireApprobateur, decrireContrainte, decrireRegle, libelleDeChemin, libelleDeRegle, libelleDeRoleModule, lireExpression, optionsDeSaisie,
} from './lecture.js';

export const MENTION = 'Maquette générée par defar (bin/maquettes.js) depuis le modèle et le jeu d\'essai : ne pas modifier à la main.';

const STATUTS = { waiting: 'à venir', pending: 'en attente', approved: 'approuvée', skipped: 'passée', rejected: 'refusée', cancelled: 'annulée' };

/** Collecteur d'annotations d'une page : lignes marquées (pastilles numérotées) puis lignes simples. */
export function creerNotes() {
  const marquees = [];
  const simples = [];
  const cle = (t, d) => `${t}\u0000${d}`;
  const vues = new Set();
  return {
    marquer(titre, detail) {
      marquees.push({ titre, detail });
      return String(marquees.length);
    },
    ajouter(titre, detail) {
      if (vues.has(cle(titre, detail))) return;
      vues.add(cle(titre, detail));
      simples.push({ titre, detail });
    },
    /** Ajoute un élément à une ligne simple (créée au besoin) : « titre | a ; b ; c ». */
    cumuler(titre, element) {
      const l = simples.find((x) => x.titre === titre);
      if (l) { if (!l.detail.split(' ; ').includes(element)) l.detail += ` ; ${element}`; } else simples.push({ titre, detail: element });
    },
    lignes: () => [...marquees, ...simples],
  };
}

/** wf-specs des annotations (masqué avec les notes par la barre d'outils de wf). */
function specs(notes, titre = 'Annotations de cadrage') {
  const lignes = notes.lignes();
  if (!lignes.length) return [];
  return [{ specs: { title: titre, content: lignes.map((l) => `${cellule(l.titre)} | ${cellule(l.detail)}`) } }];
}

/** Nom court d'un identifiant pour un nom de fichier. */
const court = (id) => String(id).replace(/[^0-9a-zA-Z-]/g, '').slice(0, 8);

/** Rôles de module qui ont accès à une fonctionnalité, en libellés lisibles. */
function rolesDeFonctionnalite(modele, feature) {
  return Object.entries(modele.moduleRoles ?? {}).filter(([, r]) => r.features?.includes(feature)).map(([ref]) => libelleDeRoleModule(modele, ref));
}

/**
 * Pages d'un persona.
 * @param {object} p persona : id, label, login, roles, meta (/api/meta/app), session (/api/meta/session),
 *   taches (/api/tasks), source { lister, lire, lies, conditions } ; et modele, format, registre, avertir ;
 *   etiquettes (facultatif, aperçu du studio) : (corps, module) → { etiquettes, conditions }, src/studio/etiquettes.js.
 * @returns {{ pages: Map<string, object>, ordre: string[] }} pages : fichier → { titre, actif, fil, contenu, notes, ecran, menu }
 *   (avec etiquettes : legende, les conditions de l'écran, et masques { condition }, ses composants masqués par leur condition)
 */
export function pagesDuPersona(p) {
  const { meta, modele, source, format, registre, avertir } = p;
  const pages = new Map();
  const file = [];
  const ecrans = meta.screens;

  // Nom de base des pages d'un écran : son identifiant, préfixé du module en cas d'homonymie.
  const ids = Object.values(ecrans).map((s) => s.id);
  const base = (ref) => {
    const s = ecrans[ref];
    return ids.filter((x) => x === s.id).length > 1 ? `${s.module}-${s.id}` : s.id;
  };

  // Entrées de menu du persona, dans l'ordre du menu de l'application.
  const menu = meta.menu.flatMap((g) => g.items.map((i) => ({ ...i, groupe: g.group })));
  const entreeDe = (ref) => menu.find((i) => i.screen === ref) ?? null;

  /** Écran d'origine d'un écran sans entrée de menu : le premier écran du menu qui y mène. */
  const origineDe = (ref) => {
    if (entreeDe(ref)) return ref;
    // De préférence la liste de la même entité (« Fournisseurs » plutôt qu'un tableau de bord qui y mène aussi).
    const cite = (i) => ecrans[i.screen] && ecransCites(ecrans[i.screen]).includes(ref);
    const parMenu = menu.find((i) => cite(i) && ecrans[i.screen].entity === ecrans[ref].entity) ?? menu.find(cite);
    if (parMenu) return parMenu.screen;
    const autre = Object.keys(ecrans).find((r) => r !== ref && ecrans[r].template !== 'form' && ecransCites(ecrans[r]).includes(ref));
    return autre ?? null;
  };

  // ---- Plan des pages : chaque lien demande sa page, qui est produite ensuite (file d'attente).
  const courts = new Map(); // nom court → identifiant complet
  const nomEnregistrement = (ref, id) => {
    const c = court(id);
    const pris = courts.get(`${ref}|${c}`);
    const suffixe = pris && pris !== id ? String(id).replace(/[^0-9a-zA-Z-]/g, '') : c;
    courts.set(`${ref}|${c}`, pris ?? id);
    return `${base(ref)}--${suffixe}.html`;
  };
  // Pages qui mènent à chaque page demandée (pour le fil d'Ariane et l'entrée active du menu).
  const sources = new Map();
  const demander = (fichier, demande, source = null) => {
    if (source) {
      if (!sources.has(fichier)) sources.set(fichier, []);
      if (!sources.get(fichier).includes(source)) sources.get(fichier).push(source);
    }
    if (!pages.has(fichier) && !file.some((d) => d.fichier === fichier)) file.push({ fichier, ...demande });
    return fichier;
  };
  const lisible = new Map();
  const peutLire = (entite, id) => {
    const k = `${entite}|${id}`;
    if (!lisible.has(k)) lisible.set(k, source.lire(entite, id) !== null);
    return lisible.get(k);
  };

  const liensPour = (refCourant, enr, fichierSource = null) => ({
    enregistrement(ref, entite, id) {
      const s = ecrans[ref];
      if (!s || !id) return null;
      if (s.template === 'form' || s.template === 'masterDetail') {
        if (!peutLire(s.entity ?? entite, id)) return null;
        return demander(nomEnregistrement(ref, id), { type: s.template === 'form' ? 'enregistrement' : 'selection', ecran: ref, id }, fichierSource);
      }
      return `${base(ref)}.html`;
    },
    ecran(ref, enrCourant) {
      const s = ecrans[ref];
      if (!s) return null;
      if (s.template === 'form') {
        if (enrCourant?.id && !enrCourant._nouveau && s.entity === ecrans[refCourant]?.entity) return this.enregistrement(ref, s.entity, enrCourant.id);
        return this.nouveau(ref);
      }
      return `${base(ref)}.html`;
    },
    nouveau(ref) {
      const s = ecrans[ref];
      if (!s || s.template !== 'form' || !meta.entities[s.entity]?.create) return null;
      return demander(`${base(ref)}--nouveau.html`, { type: 'nouveau', ecran: ref }, fichierSource);
    },
    selection(id) {
      return this.enregistrement(refCourant, ecrans[refCourant].entity, id);
    },
    get retour() {
      const o = origineDe(refCourant);
      return o && o !== refCourant ? `${base(o)}.html` : null;
    },
    enr,
  });

  // ---- Enregistrements représentatifs de chaque formulaire : un par état du workflow (sinon le premier), et « nouveau ».
  const exemples = new Map(); // écran → [{ fichier, libelle }]
  for (const [ref, s] of Object.entries(ecrans)) {
    if (s.template !== 'form' || !meta.entities[s.entity]) continue;
    const liste = [];
    const page = source.lister(s.entity, { size: 200 });
    const wf = meta.workflows.find((w) => w.entity === s.entity);
    const champEtat = wf?.stateField;
    const membreEtat = champEtat ? meta.entities[s.entity].members[champEtat] : null;
    const choisis = [];
    if (membreEtat) {
      const codes = (meta.enums[membreEtat.enum]?.values ?? []).map((v) => v.code);
      for (const code of codes) {
        const enr = (page?.items ?? []).find((x) => x[champEtat] === code);
        if (enr) choisis.push({ enr, libelle: `${format.valeur(code, membreEtat)} — ${enr._display ?? ''}` });
      }
    } else {
      for (const enr of (page?.items ?? []).slice(0, 2)) choisis.push({ enr, libelle: enr._display ?? enr.id });
    }
    for (const { enr, libelle } of choisis) liste.push({ fichier: demander(nomEnregistrement(ref, enr.id), { type: 'enregistrement', ecran: ref, id: enr.id }), libelle });
    if (meta.entities[s.entity].create) liste.push({ fichier: demander(`${base(ref)}--nouveau.html`, { type: 'nouveau', ecran: ref }), libelle: 'Nouveau' });
    exemples.set(ref, liste);
  }

  /** Enregistrement neuf : valeurs par défaut et transitions possibles à la création (GET …/defaults). */
  const neuf = (entite) => {
    const { _allowed: permis, ...defauts } = source.defauts(entite) ?? {};
    return { ...defauts, _nouveau: true, _allowed: { update: true, delete: false, transitions: permis?.transitions ?? [] } };
  };

  /** Comment désigner le dossier montré (aperçu du studio) : son nom et son état, ou null pour une page sans dossier. */
  const nomDuDossier = (ecran, enr, designation) => {
    if (!designation || ecran.template === 'wizard') return null;
    if (enr._nouveau) return 'Nouveau, encore vide';
    const etat = meta.workflows.find((w) => w.entity === ecran.entity)?.stateField;
    const membre = etat && meta.entities[ecran.entity]?.members[etat];
    return membre && enr[etat] !== undefined ? `${designation} · ${format.valeur(enr[etat], membre)}` : designation;
  };

  // ---- Production d'une page d'écran.
  const produire = (ref, { fichier, enr = null, selection = null }) => {
    const ecran = ecrans[ref];
    const notes = creerNotes();
    const cachees = [];
    const ctx = {
      meta, modele, ecran, enr, format, registre, source, notes, avertir, selection, cachees,
      rolesModule: p.session.moduleRoles,
      liens: liensPour(ref, enr, fichier),
      // Aperçu du studio : étiquettes à la place des notes « réservé » et des pastilles de condition, légende des
      // conditions de l'écran et composants masqués par leur condition.
      ...(p.etiquettes ? { etiquettes: p.etiquettes, legende: [], masques: { condition: 0 } } : {}),
    };
    const contenu = [];
    contenu.push(...traduireEcran(ctx));
    // Circuit d'approbation en cours : sous le titre de l'écran.
    if (enr?._approval) {
      const titre = contenu.findIndex((n) => n && typeof n === 'object' && n.heading);
      contenu.splice(titre + 1, 0, ...blocApprobation(enr._approval, format));
    }

    // Annotations propres à la page.
    const acces = rolesDeFonctionnalite(modele, ecran.feature);
    if (acces.length) notes.ajouter('Accès à l\'écran', `fonctionnalité « ${modele.features[ecran.feature]?.label ?? ecran.feature} » : ${acces.join(', ')}`);
    if (ecran.entity && ['form', 'masterDetail', 'wizard'].includes(ecran.template)) annotationsFormulaire({ modele, meta, ecran, enr, notes, cachees, format });
    const ex = exemples.get(ref);
    if (ex && ex.length > 1) {
      const autres = ex.filter((x) => x.fichier !== fichier).map((x) => `<a href="${echapper(x.fichier)}">${echapper(x.libelle)}</a>`);
      if (autres.length) contenu.unshift({ note: { label: 'Autres exemples', content: autres.join(' · ') } });
    }
    const entree = entreeDe(ref);
    let origine = origineDe(ref);
    let entreeOrigine = origine ? entreeDe(origine) : null;
    let pageOrigine = origine ? `${base(origine)}.html` : null;
    // Enregistrement atteint depuis une autre page du menu que celle de son écran d'origine (tâches, autre
    // liste) et absent de celle-ci : le fil d'Ariane et le menu suivent la page qui y mène vraiment.
    const venues = (sources.get(fichier) ?? []).filter((x) => x !== fichier && pages.get(x)?.menu);
    if (enr && !entree && venues.length && !venues.includes(pageOrigine)) {
      pageOrigine = venues[0];
      origine = pages.get(pageOrigine).ecran;
      entreeOrigine = { label: pages.get(pageOrigine).menu.label };
    }
    const designation = enr ? (enr._nouveau ? 'Nouveau' : enr._display ?? court(enr.id)) : null;
    const fil = [{ label: 'Accueil', href: '../index.html' }];
    if (entree && !enr) fil.push({ label: entree.label });
    else {
      if (entreeOrigine && pageOrigine !== fichier) fil.push({ label: entreeOrigine.label, href: pageOrigine });
      else if (entree) fil.push({ label: entree.label, href: `${base(ref)}.html` });
      fil.push({ label: designation ? `${ecran.title} — ${designation}` : ecran.title });
    }
    pages.set(fichier, {
      titre: designation ? `${ecran.title} — ${designation}` : ecran.title,
      actif: (entree ?? entreeOrigine)?.label ?? null,
      fil,
      contenu,
      notes,
      ecran: ref,
      ...(ctx.etiquettes ? { legende: ctx.legende, masques: ctx.masques, dossier: nomDuDossier(ecran, enr, designation) } : {}),
      menu: entree && fichier === `${base(ref)}.html` ? { label: entree.label, icon: entree.icon, groupe: entree.groupe } : null,
    });
  };

  // Écrans de liste, tableaux de bord, maître-détail : une page chacun, dans l'ordre du menu.
  const ordreEcrans = [...new Set([...menu.map((i) => i.screen).filter((r) => ecrans[r]), ...Object.keys(ecrans).sort()])];
  for (const ref of ordreEcrans) {
    const s = ecrans[ref];
    if (s.template === 'form') continue;
    if (s.template === 'masterDetail' && s.entity) {
      const page = source.lister(s.entity, { size: 1, screen: `${s.module}:${s.id}` });
      const premier = page?.items?.[0];
      const enr = premier ? source.lire(s.entity, premier.id) : null;
      produire(ref, { fichier: `${base(ref)}.html`, enr, selection: enr?.id ?? null });
    } else if (s.template === 'wizard' && s.entity && meta.entities[s.entity]?.create) {
      // Assistant : un enregistrement neuf, avec ses valeurs par défaut et les transitions possibles à la création.
      produire(ref, { fichier: `${base(ref)}.html`, enr: neuf(s.entity) });
    } else produire(ref, { fichier: `${base(ref)}.html` });
  }

  // Tâches du persona (étapes d'approbation en attente).
  {
    const notes = creerNotes();
    const lignes = (p.taches?.items ?? []).map((t) => {
      const lien = t.screen ? liensPour(t.screen, null, 'taches.html').enregistrement(t.screen, t.entity, t.record?.id) : null;
      const nom = cellule(t.record?._display ?? '');
      return [
        lien ? `<a href="${echapper(lien)}">${nom}</a>` : nom,
        cellule(t.step), cellule(t.transitionLabel ?? t.transition), cellule(format.instant(t.since)),
        t.late ? '<wf-badge variant="error">En retard</wf-badge>' : '<wf-badge variant="success">Dans les délais</wf-badge>',
      ];
    });
    notes.ajouter('Mes tâches', 'étapes d\'approbation qui attendent une décision de ce persona (GET /api/tasks), les plus anciennes d\'abord');
    pages.set('taches.html', {
      titre: 'Mes tâches',
      actif: 'Mes tâches',
      fil: [{ label: 'Accueil', href: '../index.html' }, { label: 'Mes tâches' }],
      contenu: [
        { heading: { title: 'Mes tâches', subtitle: `${lignes.length} décision${lignes.length > 1 ? 's' : ''} en attente` } },
        ...(Object.keys(ecrans).length ? [] : [{ alert: { variant: 'warning', title: 'Aucun écran', content: echapper(`Les rôles de ce persona (${p.roles.join(', ') || 'aucun'}) ne donnent accès à aucune fonctionnalité de l'application.`) } }]),
        { table: { columns: ['Enregistrement', 'Étape', 'Action', 'Depuis', 'Délai'], empty: lignes.length ? undefined : 'Aucune tâche en attente', ...(lignes.length ? { content: lignes } : {}) } },
      ],
      notes,
      ecran: null,
      menu: { label: 'Mes tâches', icon: 'inbox', groupe: 'Suivi' },
    });
  }

  // Pages demandées par les liens, jusqu'à épuisement.
  while (file.length) {
    const d = file.shift();
    if (pages.has(d.fichier)) continue;
    const s = ecrans[d.ecran];
    if (d.type === 'nouveau') {
      produire(d.ecran, { fichier: d.fichier, enr: neuf(s.entity) });
    } else {
      const enr = source.lire(s.entity, d.id);
      if (!enr) { avertir(`${p.id} : enregistrement ${d.id} illisible, page ${d.fichier} non produite`); continue; }
      produire(d.ecran, { fichier: d.fichier, enr, selection: d.type === 'selection' ? d.id : null });
    }
  }
  return { pages, exemples, base };
}

/** Circuit d'approbation en cours : étapes (stepper) et détail (timeline). */
function blocApprobation(a, format) {
  const etapes = a.steps ?? [];
  const enCours = etapes.findIndex((s) => s.status === 'pending');
  const lignes = etapes.map((s) => {
    const quand = s.at ?? s.since;
    let detail = '';
    if (s.by) detail = `par ${s.by.label ?? s.by.login}`;
    else if (s.approvers?.length) detail = `attendu : ${s.approvers.map((x) => x.label ?? x.login).join(', ')}`;
    return `${s.status === 'pending' ? '*' : ''}${cellule(quand ? format.instant(quand) : '—')} | ${cellule(`${s.label} — ${STATUTS[s.status] ?? s.status}`)} | ${cellule(detail)}`;
  });
  const contenu = [
    { stepper: { steps: etapes.map((s) => elementDeListe(s.label)), current: String(enCours >= 0 ? enCours + 1 : etapes.length + 1) } },
    { timeline: { content: lignes } },
  ];
  if (a.canDecide) contenu.push({ alert: { variant: 'info', content: 'Vous êtes approbateur de l\'étape en cours.' } });
  return [{ card: { title: `Circuit d'approbation : ${a.label ?? a.circuit}`, subtitle: `Transition « ${a.transitionLabel ?? a.transition} », depuis le ${format.instant(a.since)}`, content: contenu } }];
}

/** Annotations d'un formulaire : obligation, saisie, contraintes, règles de validation, workflow. */
function annotationsFormulaire({ modele, meta, ecran, enr, notes, cachees, format }) {
  const ref = ecran.entity;
  const e = modele.entities[ref];
  const vu = meta.entities[ref];
  if (!e || !vu) return;
  const champs = [];
  parcourir(ecran.content, (nom, corps) => {
    if (corps.bind && !Array.isArray(corps.bind) && !['table', 'list'].includes(nom)) champs.push(corps.bind.split('.')[0]);
  });
  const presents = [...new Set(champs)].filter((c) => vu.members[c]);
  const obligatoires = presents.filter((c) => vu.members[c].required).map((c) => vu.members[c].label);
  if (obligatoires.length) notes.ajouter('Obligatoires', obligatoires.join(', '));
  const saisie = presents.map((c) => [vu.members[c].label, optionsDeSaisie(vu.members[c])]).filter(([, o]) => o.length).map(([l, o]) => `${l} : ${o.join(', ')}`);
  if (saisie.length) notes.ajouter('Saisie', saisie.join(' ; '));
  const lecture = presents.filter((c) => vu.members[c].access !== 'write').map((c) => vu.members[c].label);
  const wfEtat = modele.workflows.find((w) => w.entity === ref);
  if (enr && !enr._nouveau && !enr._allowed?.update) {
    const etat = wfEtat ? ` dans l'état « ${format.valeur(enr[wfEtat.stateField], e.members[wfEtat.stateField])} »` : '';
    notes.ajouter('Lecture seule pour ce persona', `tous les champs : ce persona ne peut pas modifier cet enregistrement${etat} (champs grisés, bordure en pointillés)`);
  } else if (lecture.length) notes.ajouter('Lecture seule pour ce persona', lecture.join(', '));
  for (const c of e.constraints ?? []) notes.ajouter(`Contrainte — ${decrireContrainte(modele, ref, c)}`, c.message ?? '');
  for (const r of e.validations ?? []) {
    const regle = modele.rules?.[r];
    notes.ajouter(`Règle de validation — ${libelleDeRegle(modele, r)}`, `${regle?.message ?? ''}${regle?.kind === 'toImplement' ? ' (partie à implémenter)' : ''}`);
  }
  const wf = modele.workflows.find((w) => w.entity === ref);
  if (wf) {
    const membreEtat = e.members[wf.stateField];
    const libelleEtat = (code) => format.valeur(code, membreEtat);
    if (wf.editableStates?.length) notes.ajouter('Modifiable dans les états', wf.editableStates.map(libelleEtat).join(', '));
    for (const t of wf.transitions) {
      const parts = [];
      if (t.when) parts.push(`seulement si ${lireExpression(t.when, { modele, entite: ref })}${t.when.rule && modele.rules?.[t.when.rule]?.message ? ` (${modele.rules[t.when.rule].message})` : ''}`);
      if (t.requires?.length) parts.push(`exige : ${t.requires.map((x) => libelleDeChemin(modele, ref, x)).join(', ')}`);
      if (parts.length) notes.ajouter(`Transition « ${t.label ?? t.id} »`, parts.join(' ; '));
    }
    if (enr && !enr._nouveau) {
      const possibles = (enr._allowed?.transitions ?? []).map((id) => wf.transitions.find((t) => t.id === id)?.label ?? id);
      notes.ajouter('Actions de ce persona ici', `${possibles.length ? possibles.join(', ') : 'aucune transition'}${cachees.length ? ` ; boutons masqués : ${[...new Set(cachees)].join(', ')}` : ''} (état ${libelleEtat(enr[wf.stateField])})`);
    }
  }
}

// ---- Gabarit ------------------------------------------------------------------------------------------

/** Entrées du menu latéral d'un persona. */
export function menuDuPersona(pagesPersona, meta, processus) {
  const items = ['[home]Accueil@../index.html'];
  const groupes = new Map();
  for (const [fichier, page] of pagesPersona) {
    if (!page.menu) continue;
    if (!groupes.has(page.menu.groupe)) groupes.set(page.menu.groupe, []);
    groupes.get(page.menu.groupe).push({ ...page.menu, fichier });
  }
  // Ordre : groupes du menu de l'application, puis Suivi.
  const ordre = [...meta.menu.map((g) => g.group), 'Suivi'];
  for (const g of ordre) {
    const liste = groupes.get(g);
    if (!liste) continue;
    items.push(`# ${elementDeListe(g)}`);
    const rang = (x) => meta.menu.flatMap((m) => m.items).findIndex((i) => i.label === x.label);
    for (const x of [...liste].sort((a, b) => rang(a) - rang(b))) items.push(`${x.icon ? `[${x.icon}]` : ''}${elementDeListe(x.label)}@${x.fichier}`);
  }
  const wfs = processus.filter((w) => meta.workflows.some((x) => x.id === w.id));
  if (wfs.length) {
    items.push('# Processus');
    for (const w of wfs) items.push(`[flow]${elementDeListe(w.menu)}@../processus/${w.fichier}`);
  }
  return items;
}

/**
 * Icônes que wf ne connaît pas (docs/icones.md) : jointes aux siennes au moment où wf.js les pose, avant son rendu
 * (il garde le WF déjà présent). Leur dessin vient du modèle résolu : des formes d'une liste fermée.
 */
function scriptDesIcones(icones) {
  if (!Object.keys(icones).length) return '';
  const corps = Object.fromEntries(Object.entries(icones).map(([nom, d]) => [nom, svgDe(d, { taille: 24, id: `icone-${nom}` })]));
  return `  <script>window.WF = { set icons(siennes) { Object.defineProperty(this, 'icons', { value: Object.assign(siennes, ${JSON.stringify(corps).replace(/</g, '\\u003c')}), writable: true, enumerable: true }); } };</script>\n`;
}

/** Page HTML complète. `integrite` : attributs integrity/crossorigin de wf.css et wf.js (CDN), déjà formés. */
export function documentHtml({ titre, app, theme, wfBase, corps, integrite = {}, icones = {} }) {
  return `<!doctype html>
<!-- ${MENTION} -->
<html lang="${echapper(app.locale?.language ?? 'fr')}" data-wf-theme="${echapper(theme)}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${echapper(titre)} — ${echapper(app.label ?? app.name)}</title>
  <link rel="stylesheet" href="${echapper(wfBase)}wf.css"${integrite.css ?? ''}>
${scriptDesIcones(icones)}  <script src="${echapper(wfBase)}wf.js"${integrite.js ?? ''} defer></script>
</head>
<body>
${corps}</body>
</html>
`;
}

/** Gabarit : wf-layout, barre du haut, menu latéral, fil d'Ariane, contenu, puis la barre d'outils de wf. */
export function gabarit({ app, user, items, actif, fil, contenu, entete = [] }) {
  return [
    {
      layout: {
        'sidebar-width': 270,
        slots: {
          header: [{ nav: { user: user ?? undefined, content: entete } }],
          sidebar: [{ sidebar: { brand: app.label ?? app.name, icon: 'home', items, active: actif ? libelleLu(actif) : undefined } }],
        },
        content: [
          { breadcrumb: { items: fil.map((f) => `${elementDeListe(f.label)}${f.href ? `@${f.href}` : ''}`) } },
          ...contenu,
        ],
      },
    },
    { toolbar: {} },
  ];
}

// ---- Workflows ----------------------------------------------------------------------------------------

/** Contenu de la page d'un workflow : diagramme d'états, transitions, circuits d'approbation. */
export function contenuProcessus(modele, w, format) {
  const e = modele.entities[w.entity];
  const membreEtat = e?.members?.[w.stateField];
  const codes = (modele.enums[membreEtat?.enum]?.values ?? []).map((v) => v.code);
  const etat = (c) => texteDeFlux(format.valeur(c, membreEtat ?? {}));
  // Marques de wf-flow : * état initial (mis en avant), ! état final (aucune transition n'en part).
  const departs = new Set(w.transitions.flatMap((t) => t.from));
  const marque = (c) => `${c === w.initial ? '*' : ''}${departs.has(c) ? '' : '!'}${etat(c)}`;
  // Ordre des boîtes : par étapes depuis l'état initial ; dans une étape, les états d'où partent des
  // flèches vers la même étape d'abord, puis leurs cibles, puis les autres (évite qu'une flèche traverse une boîte).
  const aretes = w.transitions.flatMap((t) => t.from.map((f) => [f, t.to]));
  const niveau = new Map([[w.initial, 0]]);
  const attente = [w.initial];
  while (attente.length) {
    const x = attente.shift();
    for (const [f, t] of aretes) if (f === x && !niveau.has(t)) { niveau.set(t, niveau.get(x) + 1); attente.push(t); }
  }
  const tous = [...new Set([...codes, ...aretes.flat()])];
  const rang = (c) => {
    const n = niveau.get(c) ?? Infinity;
    const memeEtape = aretes.filter(([f, t]) => niveau.get(f) === n && niveau.get(t) === n);
    if (memeEtape.some(([f]) => f === c)) return 0;
    if (memeEtape.some(([, t]) => t === c)) return 1;
    return 2;
  };
  const ordonnes = [...tous].sort((a, b) => (niveau.get(a) ?? Infinity) - (niveau.get(b) ?? Infinity) || rang(a) - rang(b) || tous.indexOf(a) - tous.indexOf(b));
  const lignes = ordonnes.map(marque);
  for (const t of w.transitions) {
    for (const f of t.from) lignes.push(`${marque(f)} ${t.approval ? '=>' : '>'} ${marque(t.to)} : ${texteDeFlux(t.label ?? t.id)}`);
  }
  const libelleEtat = (c) => format.valeur(c, membreEtat ?? {});
  const rejets = new Map(Object.values(w.approvals ?? {}).filter((c) => c.onReject).map((c) => [c.onReject, c]));
  const qui = (t) => {
    const parts = [];
    if (t.approval) parts.push(`approbateurs du circuit « ${w.approvals[t.approval]?.label ?? t.approval} »`);
    if (rejets.has(t.id)) parts.push(`approbateurs de l'étape en cours (rejet du circuit « ${rejets.get(t.id).label ?? rejets.get(t.id).id} »)`);
    if (t.roles?.length) parts.push(t.roles.map((r) => libelleDeRoleModule(modele, r)).join(', '));
    return parts.join(' ; ') || 'tout rôle qui peut modifier l\'entité';
  };
  const effets = (t) => (t.onComplete ?? []).map((a) => {
    if (a.notify) return `notifie « ${modele.notifications?.[a.notify.template]?.label ?? a.notify.template} »`;
    if (a.run) return `lance « ${modele.actions?.[a.run]?.label ?? a.run} »`;
    if (a.emit) return `émet ${String(a.emit).split(':').pop()}`;
    if (a.set) {
      // { set: { field, value } } ou { set: { attribut: valeur, … } }
      const paires = a.set.field ? [[a.set.field, a.set.value]] : Object.entries(a.set);
      return `met à jour ${paires.map(([c, v]) => `« ${libelleDeChemin(modele, w.entity, c)} »${v !== undefined ? ` (${lireExpression(v, { modele, entite: w.entity })})` : ''}`).join(', ')}`;
    }
    return Object.keys(a)[0];
  }).join(' ; ');
  const rangs = w.transitions.map((t) => [
    cellule(t.label ?? t.id), cellule(t.from.map(libelleEtat).join(', ')), cellule(libelleEtat(t.to)), cellule(qui(t)),
    cellule(t.when ? lireExpression(t.when, { modele, entite: w.entity }) : '—'),
    cellule(t.requires?.length ? t.requires.map((x) => libelleDeChemin(modele, w.entity, x)).join(', ') : '—'),
    cellule(effets(t) || '—'),
  ]);
  const contenu = [
    { heading: { title: w.label ?? w.id, subtitle: (`Entité ${e?.label?.singular ?? w.entity} — état porté par « ${membreEtat?.label ?? w.stateField} » ; initial : ${libelleEtat(w.initial)} ; finaux : ${(w.final ?? []).map(libelleEtat).join(', ') || 'aucun'}`) } },
    { card: { title: 'Diagramme d\'états', content: [{ flow: { content: lignes } }] } },
    { card: { title: 'Transitions', content: [{ table: { columns: ['Transition', 'De', 'Vers', 'Qui', 'Condition', 'Attributs exigés', 'Effets'], content: rangs } }] } },
  ];
  for (const c of Object.values(w.approvals ?? {})) {
    const etapes = c.steps.map((s) => [
      cellule(s.label), cellule(decrireApprobateur(modele, s.approver, w.entity)),
      cellule(s.when ? lireExpression(s.when, { modele, entite: w.entity }) : 'toujours'),
      cellule(s.timeout ? duree(s.timeout).replace(/ /g, '\u00a0') : '—'),
      cellule(s.onTimeout ? ({ remind: 'relance', escalate: `escalade${s.escalateTo ? ` vers ${decrireApprobateur(modele, s.escalateTo, w.entity)}` : ''}` }[s.onTimeout] ?? s.onTimeout) : '—'),
    ]);
    const regles = [
      c.mode === 'parallel' ? 'étapes en parallèle' : 'étapes successives',
      `quorum : ${c.quorum === 'any' ? 'un seul approbateur' : 'tous les approbateurs'}`,
      c.onReject ? `rejet : transition « ${w.transitions.find((t) => t.id === c.onReject)?.label ?? c.onReject} »` : null,
      c.onNoApprover ? `sans approbateur : ${({ skip: 'étape passée', block: 'blocage', fail: 'erreur' })[c.onNoApprover] ?? c.onNoApprover}` : null,
      c.allowSelfApproval === false ? 'le demandeur n\'approuve pas sa propre demande' : null,
      c.delegation ? `une personne absente peut être remplacée${c.delegation.role ? ` par un porteur du rôle « ${modele.moduleRoles[c.delegation.role]?.label ?? c.delegation.role} »` : ''}` : null,
      c.excludeApprovers?.length ? `n'approuvent jamais : ${c.excludeApprovers.map((r) => modele.entities[w.entity]?.members[r]?.label ?? r).join(', ')}` : null,
    ].filter(Boolean);
    contenu.push({ card: { title: `Circuit d'approbation : ${c.label ?? c.id}`, subtitle: regles.join(' ; '), content: [
      { stepper: { steps: c.steps.map((s) => elementDeListe(s.label)), current: '1' } },
      { table: { columns: ['Étape', 'Approbateur', 'Condition', 'Délai', 'À l\'échéance'], content: etapes } },
    ] } });
  }
  return contenu;
}

// ---- Accueil --------------------------------------------------------------------------------------------

/** Contenu de la page d'accueil : personas, écrans par persona, processus, matrice « qui voit quoi ». */
export function contenuAccueil({ modele, essai, personas, processus, format, horloge }) {
  const appRoles = modele.roles ?? {};
  const cartes = personas.map((p) => {
    const roles = p.roles.map((r) => appRoles[r]?.label ?? r);
    const descriptions = p.roles.map((r) => appRoles[r]?.description).filter(Boolean);
    const lignes = [];
    for (const g of p.meta.menu) {
      lignes.push(`<strong>${echapper(g.group)}</strong>`);
      for (const i of g.items) lignes.push(`<a href="${echapper(`${p.id}/${p.base(i.screen)}.html`)}">${echapper(i.label)}</a>`);
    }
    const contenu = [];
    contenu.push(`<p><em>${echapper(p.description ?? '')}</em>${descriptions.length ? `<br>${echapper(descriptions.join(' '))}` : ''}</p>`);
    contenu.push(`<p>${lignes.join('<br>')}</p>`);
    const n = p.taches?.total ?? 0;
    contenu.push(`<p><a href="${echapper(`${p.id}/taches.html`)}">${echapper(`${n} tâche${n > 1 ? 's' : ''} en attente`)}</a></p>`);
    const formulaires = [...p.exemples].filter(([, l]) => l.length).map(([ref, l]) => `${echapper(p.meta.screens[ref].title)} : ${l.map((x) => `<a href="${echapper(`${p.id}/${x.fichier}`)}">${echapper(x.libelle)}</a>`).join(' · ')}`);
    if (formulaires.length) contenu.push({ accordion: { title: 'Formulaires d\'exemple', content: `<p>${formulaires.join('<br>')}</p>` } });
    return { card: { title: p.label, subtitle: (`${p.login ? `${p.login} — ` : ''}${roles.join(', ')}`), content: contenu } };
  });
  // Matrice : écrans du menu de l'application × personas.
  const ecrans = modele.menu.flatMap((g) => g.items.map((i) => ({ ...i, groupe: g.group })));
  const rangs = ecrans.map((i) => [
    cellule(`${i.groupe} › ${i.label}`),
    ...personas.map((p) => (p.meta.screens[i.screen] ? `<a href="${echapper(`${p.id}/${p.base(i.screen)}.html`)}">✓</a>` : '—')),
  ]);
  const contenu = [
    { heading: { title: modele.app.label ?? modele.app.name, subtitle: (`Maquettes navigables — jeu d'essai au ${horloge} (fuseau ${format.fuseau})`) } },
  ];
  if (modele.app.description) contenu.push(`<p>${echapper(modele.app.description)}</p>`);
  contenu.push({ note: { label: 'Lecture', content: 'Chaque persona voit ses écrans, avec les données du jeu d\'essai qu\'il a le droit de voir et les seuls boutons qu\'il peut utiliser. Les annotations (pastilles et panneaux) se masquent avec « Notes » dans la barre d\'outils.' } });
  if (personas.length) contenu.push({ columns: { cols: Math.min(3, personas.length), content: cartes } });
  else contenu.push({ alert: { variant: 'warning', title: 'Aucun persona', content: 'Le projet n\'a pas de jeu d\'essai (trial.json) qui déclare des personas : les écrans ne peuvent pas être montrés tels que les verrait un utilisateur. Seuls les processus sont présentés.' } });
  if (processus.length) contenu.push({ card: { title: 'Processus', content: [`<p>${processus.map((w) => `<a href="${echapper(`processus/${w.fichier}`)}">${echapper(w.label)}</a>`).join('<br>')}</p>`] } });
  if (personas.length) contenu.push({ card: { title: 'Qui voit quoi', content: [{ table: { columns: ['Écran', ...personas.map((p) => elementDeListe(p.label))], content: rangs } }] } });
  return contenu;
}

// ---- Application au format de wf --------------------------------------------------------------------

/**
 * Application wf (wf-app.schema.json) d'un persona : ses pages, plus les pages des workflows. Les noms de
 * fichiers sont à plat (le générateur de wf écrit toutes les pages dans un même dossier).
 */
export function applicationWf({ app, persona, pagesPersona, processus, theme, lib, icones = {} }) {
  const plat = (h) => (h.startsWith('../processus/') ? `processus--${h.slice('../processus/'.length)}` : h);
  const ecrans = [];
  for (const [fichier, page] of pagesPersona) {
    ecrans.push({
      file: fichier,
      title: page.titre,
      ...(page.menu ? { label: page.menu.label, ...(page.menu.icon ? { icon: page.menu.icon } : {}), group: page.menu.groupe } : { menu: false }),
      crumbs: page.fil.filter((f) => f.href !== '../index.html').map((f) => `${elementDeListe(f.label)}${f.href ? `@${plat(f.href)}` : ''}`),
      content: reecrireLiens([...page.contenu, ...specs(page.notes)], plat),
    });
  }
  for (const w of processus) {
    ecrans.push({ file: `processus--${w.fichier}`, title: w.label, icon: 'flow', group: 'Processus', content: [...w.contenu, ...specs(w.notes)] });
  }
  return {
    $schema: 'https://ismomh.github.io/wf/wf-app.schema.json',
    app: { name: `${app.label ?? app.name} — ${persona.label}`, icon: 'home', theme, user: persona.label, lib, ...(Object.keys(icones).length ? { icons: Object.keys(icones) } : {}) },
    screens: ecrans,
  };
}

export { specs, serialiser };
