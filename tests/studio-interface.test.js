// Studio, direction « Atelier » (docs/design/studio-atelier/) : règles d'interface sans navigateur
// (src/studio/interface.js, module ES importé tel quel : menu latéral, lignes à trancher, confirmation d'un retour en
// arrière), contrastes des jetons du thème, et API servie à la page (aperçu « Ce que verra l'utilisateur »,
// vues des lignes retenues, résumé du projet pour les compteurs du menu). Les parcours dans un navigateur
// sont dans studio.test.js et studio-pages.test.js.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { demarrerStudio } from '../src/studio/serveur.js';
import { elementsDeLIndex } from '../src/studio/index-modele.js';
import { ouvrirSession } from '../src/assistant/outils.js';
import { DEMANDE, OPERATIONS, PERIMETRE } from './studio-exemple.js';
import * as S from '../src/studio/interface.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const CATALOGUE = join(racine, 'examples/catalogue');

// interface.js tel que la page le charge : un module ES, importé tel quel (décision 7 de docs/conception-studio-echelle.md).
/** Résultats comparés après passage par JSON (objets et tableaux simples, sans Set ni prototype). */
const json = (v) => JSON.parse(JSON.stringify(v));

// Proposition d'exemple : quatre lignes dans le périmètre, une hypothèse, une ligne hors de la demande.
const PROPOSITION = {
  statut: 'en attente',
  lignes: [
    { indice: 0, signalements: [] }, { indice: 1, signalements: [] }, { indice: 2, signalements: [] }, { indice: 3, signalements: [] },
    { indice: 4, signalements: ['ajouté par hypothèse'] }, { indice: 5, signalements: ['hors périmètre'] },
  ],
};

describe('revue : lignes à trancher', () => {
  test('l\'ordinaire est inclus d\'avance ; ce qui est à regarder de près est une question sans réponse', () => {
    const r = S.etatRevue(PROPOSITION);
    assert.equal(r.pret, false);
    assert.equal(r.raison, 'à trancher');
    assert.deepEqual(json(r.points), [4, 5]);
    assert.deepEqual(json(r.enAttente), [4, 5]);
    assert.deepEqual(json(r.retenues), [0, 1, 2, 3]);
    assert.deepEqual(json(r.composees), [0, 1, 2, 3, 4, 5], 'sans réponse, une question compte comme un oui dans ce qui se rejoue');
    assert.equal(r.libelle, 'Il reste 2 questions sans réponse');
    assert.equal(S.aTrancher({ signalements: ['suppression'] }), true);
    assert.equal(S.aTrancher({ signalements: ['sensible'] }), true);
    assert.equal(S.aTrancher({ signalements: [] }), false);
  });

  test('« Ajouter » reste inactif tant qu\'une question n\'a pas sa réponse', () => {
    let r = S.etatRevue(PROPOSITION, { 4: 'garder' });
    assert.equal(r.pret, false);
    assert.equal(r.libelle, 'Il reste 1 question sans réponse');
    r = S.etatRevue(PROPOSITION, { 4: 'garder', 5: 'ecarter' });
    assert.equal(r.pret, true);
    assert.equal(r.raison, null);
    assert.deepEqual(json(r.retenues), [0, 1, 2, 3, 4]);
    assert.equal(r.libelle, 'Prêt : 5 changements inclus sur 6');
    assert.equal(S.etatRevue(PROPOSITION, { 4: 'peut-être', 5: 'garder' }).raison, 'à trancher', 'une décision inconnue ne répond à rien');
  });

  test('tout écarté : rien à accepter ; une ligne écartée avec une autre n\'attend plus de réponse', () => {
    const tout = Object.fromEntries(PROPOSITION.lignes.map((l) => [l.indice, 'ecarter']));
    const r = S.etatRevue(PROPOSITION, tout);
    assert.equal(r.pret, false);
    assert.equal(r.raison, 'rien retenu');
    assert.equal(S.etatRevue(PROPOSITION, { ...tout, 2: 'garder' }).libelle, 'Prêt : 1 changement inclus sur 6');
    const { 4: _, ...sans4 } = { ...tout, 2: 'garder' };
    assert.equal(S.etatRevue(PROPOSITION, sans4).raison, 'à trancher');
    assert.equal(S.etatRevue(PROPOSITION, sans4, [4]).pret, true);
    assert.deepEqual(json(S.etatRevue(PROPOSITION, { ...sans4, 4: 'garder' }, [4]).retenues), [2], 'gardée, mais écartée avec celle dont elle dépend');
  });

  test('dépendances : ce qui en dépend part et revient avec ; une réponse « non » n\'est jamais changée en « oui »', () => {
    const p = { ...PROPOSITION, dependances: [{ ligne: 1, de: 0 }, { ligne: 2, de: 1 }, { ligne: 3, de: 4 }] };
    let d = S.choisirLignes(p, { 4: 'garder', 5: 'garder' }, [0], 'ecarter');
    let r = S.etatRevue(p, d);
    assert.deepEqual(json(r.retenues), [3, 4, 5]);
    assert.deepEqual(json(r.ecarteesAvec), { 1: 0, 2: 0 });
    // Reprendre la dernière remet ce dont elle a besoin.
    d = S.choisirLignes(p, d, [2], 'garder');
    assert.deepEqual(json(S.etatRevue(p, d).retenues), [0, 1, 2, 3, 4, 5]);
    // La ligne 3 a besoin d'une question à laquelle on a répondu non : reprise, elle la repose.
    d = S.choisirLignes(p, { 4: 'ecarter', 5: 'garder' }, [3], 'garder');
    r = S.etatRevue(p, d);
    assert.deepEqual(json(r.enAttente), [4]);
    assert.equal(r.pret, false);
  });

  test('sans question : prête d\'avance ; proposition décidée : jamais', () => {
    const p = { statut: 'en attente', lignes: [{ indice: 0, signalements: [] }, { indice: 1, signalements: [] }] };
    assert.equal(S.etatRevue(p).pret, true);
    assert.equal(S.etatRevue(p).libelle, 'Prêt : 2 changements inclus');
    const r = S.etatRevue({ ...PROPOSITION, statut: 'acceptée' }, { 4: 'garder', 5: 'garder' });
    assert.equal(r.pret, false);
    assert.equal(r.raison, 'décidée');
  });

  test('étiquettes : le changement sensible par son nom, sans répéter ce qu\'il dit déjà', () => {
    const textes = (l) => json(S.etiquettesLigne(l)).map((e) => e.texte);
    assert.deepEqual(textes({ signalements: ['sensible', 'hors périmètre'], sensibles: [{ nature: 'portee', sens: 'plus', etiquette: 'Portée élargie' }] }), ['Portée élargie', 'Hors de la demande']);
    assert.deepEqual(textes({ signalements: ['sensible', 'attente modifiée'], sensibles: [{ nature: 'attente', sens: 'change', etiquette: 'Attente modifiée' }] }), ['Attente modifiée']);
  });
});

describe('brouillon : confirmation d\'un retour en arrière', () => {
  const etapes = [
    { numero: 1, statut: 'active', proposition: 'p1' },
    { numero: 2, statut: 'active', proposition: 'p2' },
    { numero: 3, statut: 'annulée', proposition: 'p3' },
    { numero: 4, statut: 'active', proposition: 'p4' },
  ];

  test('dit combien d\'étapes seront retirées, lesquelles, et ce que deviennent leurs propositions', () => {
    const c = S.confirmationRetour({ etapes, courante: 4, cible: 1 });
    assert.equal(c.retirees, 2, 'l\'étape déjà annulée ne compte pas');
    assert.deepEqual(json(c.numeros), [2, 4]);
    assert.equal(c.texte, 'Revenir à l\'étape 1 retire les 2 dernières étapes : étape 2 (proposition p2), étape 4 (proposition p4). Elles restent consultables dans l\'historique ; la proposition de l\'étape 2 repasse en attente, les suivantes aussi, sauf celles dont un fichier qu\'elles écrivent a changé depuis : elles deviennent périmées.');
  });

  test('une étape : au singulier ; retour à l\'étape courante : rien de retiré', () => {
    const une = S.confirmationRetour({ etapes, courante: 4, cible: 2 });
    assert.equal(une.retirees, 1);
    assert.equal(une.texte, 'Revenir à l\'étape 2 retire la dernière étape : étape 4 (proposition p4). Elle reste consultable dans l\'historique, et sa proposition repasse en attente.');
    assert.equal(S.confirmationRetour({ etapes, courante: 4, cible: 4 }).texte, 'Revenir à l\'étape 4 ne retire aucune étape.');
    assert.equal(S.confirmationRetour({ etapes, courante: 2, cible: 0 }).retirees, 2);
  });
});

describe('assistant : mode de la zone de saisie (Discuter / Proposer)', () => {
  const modes = [
    { mode: 'discuter', libelle: 'Discuter', aide: 'Discuter : questions et explications, aucune modification' },
    { mode: 'proposer', libelle: 'Proposer', aide: 'Proposer : l\'assistant prépare des changements que vous relirez' },
  ];
  test('sans conversation ni choix : Proposer, avec ce que fait le mode et une indication qui demande un cas concret', () => {
    const { explication, vide, ...reste } = json(S.saisieAssistant({ modes }));
    assert.deepEqual(reste, { mode: 'proposer', items: 'Discuter|*Proposer', aide: modes[1].aide, indication: 'Décrivez l\'évolution souhaitée, avec un exemple concret si possible…' });
    assert.equal(explication, 'Les propositions se préparent sur le projet ; vous choisirez de les accepter dans un brouillon ou dans le projet.');
    assert.match(vide, /prépare une ou plusieurs propositions/);
    assert.equal(S.saisieAssistant({ modes, brouillon: { id: 'b1', nom: 'Essai' } }).explication, 'Les propositions se préparent sur le brouillon b1 (« Essai »).');
  });
  test('Discuter : l\'aide et l\'état vide n\'annoncent aucune proposition', () => {
    const d = S.saisieAssistant({ modes, choisi: 'discuter' });
    assert.equal(d.explication, 'L\'assistant lit le projet et répond ; il ne prépare aucune proposition et ne modifie rien.');
    assert.equal(S.saisieAssistant({ modes, choisi: 'discuter', brouillon: { id: 'b2', nom: 'x' } }).explication, 'L\'assistant lit le brouillon b2 et répond ; il ne prépare aucune proposition et ne modifie rien.');
    assert.doesNotMatch(d.vide, /prépare une|vous les soumet/);
    assert.match(d.vide, /il ne prépare aucune proposition/);
  });
  test('le mode de la conversation affichée est repris (mémorisé par conversation), un choix de l\'analyste l\'emporte', () => {
    const c = { id: 'c1', mode: 'discuter' };
    assert.deepEqual((({ explication, vide, ...r }) => r)(json(S.saisieAssistant({ modes, conversation: c }))), { mode: 'discuter', items: '*Discuter|Proposer', aide: modes[0].aide, indication: 'Posez une question sur le modèle…' });
    assert.equal(S.saisieAssistant({ modes, conversation: c, choisi: 'proposer' }).mode, 'proposer', 'passer de Discuter à Proposer est permis');
    assert.equal(S.saisieAssistant({ modes, conversation: { id: 'c0' } }).mode, 'proposer', 'une fiche d\'avant les modes était en Proposer');
    assert.equal(S.saisieAssistant({ modes, choisi: 'inconnu' }).mode, 'proposer');
  });
  test('sans les modes du serveur (moteur pas encore lu) : libellés seuls', () => {
    assert.deepEqual((({ explication, vide, ...r }) => r)(json(S.saisieAssistant({ choisi: 'discuter' }))), { mode: 'discuter', items: '*Discuter|Proposer', aide: 'Discuter', indication: 'Posez une question sur le modèle…' });
  });
});

describe('thème « atelier » : jetons du système de design et contrastes (WCAG AA, 4,5:1 pour le texte)', () => {
  const css = readFileSync(join(racine, 'src/studio/jetons.css'), 'utf8');
  const systeme = JSON.parse(readFileSync(join(racine, 'docs/design/systeme-atelier/tokens.json'), 'utf8'));
  const blocClair = css.match(/:root\s*\{([^}]*)\}/)[1];
  const blocSombre = css.match(/@media \(prefers-color-scheme: dark\)\s*\{\s*:root\s*\{([^}]*)\}/)?.[1] ?? '';
  const lire = (bloc) => Object.fromEntries([...bloc.matchAll(/--atelier-([\w-]+):\s*([^;]+);/g)].map(([, n, v]) => [n, v.trim()]));
  const themes = { clair: lire(blocClair), sombre: { ...lire(blocClair), ...lire(blocSombre) } };

  test('chaque jeton de tokens.json est une variable --atelier-<jeton>, à la même valeur, en clair et en sombre', () => {
    const ecarts = [];
    for (const { name, value } of systeme.color.tokens) {
      if (themes.clair[name]?.toLowerCase() !== value.light) ecarts.push(`${name} clair : ${themes.clair[name]} au lieu de ${value.light}`);
      if (themes.sombre[name]?.toLowerCase() !== value.dark) ecarts.push(`${name} sombre : ${themes.sombre[name]} au lieu de ${value.dark}`);
    }
    for (const groupe of ['spacing', 'radius', 'size']) {
      for (const { name, value } of systeme[groupe].tokens) if (themes.clair[name] !== value) ecarts.push(`${name} : ${themes.clair[name]} au lieu de ${value}`);
    }
    for (const { name, value } of systeme.shadow.tokens) {
      const [clair, sombre] = typeof value === 'string' ? [value, value] : [value.light, value.dark];
      if (themes.clair[name] !== clair) ecarts.push(`${name} clair`);
      if (themes.sombre[name] !== sombre) ecarts.push(`${name} sombre`);
    }
    for (const st of systeme.type.groups[0].styles) {
      const attendu = `${st.fontWeight} ${st.fontSize}/${st.lineHeight} var(--atelier-sans)`;
      if (themes.clair[st.name] !== attendu) ecarts.push(`${st.name} : ${themes.clair[st.name]}`);
      if (st.letterSpacing && themes.clair[`${st.name}-tracking`] !== st.letterSpacing) ecarts.push(`${st.name}-tracking`);
    }
    assert.equal(themes.clair.sans, systeme.type.families.sans);
    assert.deepEqual(ecarts, []);
  });

  const luminance = (hex) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const contraste = (a, b) => { const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };

  // Texte → fond, tels que les règles du studio les associent.
  const PAIRES = [
    ['ink', 'bg'], ['ink', 'surface-sidebar'], ['ink', 'surface-detail'], ['ink', 'surface-muted'], ['ink', 'surface-control'], ['ink', 'surface-active'],
    ['ink-secondary', 'bg'], ['ink-secondary', 'surface-sidebar'], ['ink-secondary', 'surface-detail'], ['ink-secondary', 'surface-muted'],
    ['ink-tertiary', 'surface-sidebar'], ['ink-tertiary', 'surface-control'], ['ink-tertiary', 'surface-active'], ['ink-tertiary', 'surface-muted'],
    ['on-accent', 'accent'], ['on-primary', 'primary'], ['accent-ink', 'bg'], ['accent-ink', 'surface-detail'], ['accent-ink', 'accent-soft'], ['link', 'bg'],
    ['added', 'bg'], ['added', 'added-soft'], ['changed', 'bg'], ['changed', 'surface-muted'], ['changed', 'changed-soft'], ['changed-ink', 'changed-soft'],
    ['assumption', 'bg'], ['assumption', 'surface-muted'], ['removed', 'bg'], ['removed', 'surface-detail'],
    // Ligne choisie d'une liste (DA-28) : un état vert, orange ou rouge s'y lit.
    ['added', 'surface-control'], ['changed', 'surface-control'], ['removed', 'surface-control'],
  ];
  // Contour d'un champ de saisie (chantier 13, décision 3 ; WCAG 1.4.11) : 3:1 au moins sur le fond et chaque surface où
  // un formulaire de fiche se pose, dans les deux thèmes ; le contour des boutons (control-border) n'y suffit pas.
  for (const [nom, jetons] of Object.entries(themes)) {
    test(`${nom} : contour des champs (field-border) à 3:1 au moins sur bg et les surfaces`, () => {
      for (const fond of ['bg', 'surface-detail', 'surface-muted', 'surface-sidebar', 'surface-control']) {
        const c = contraste(jetons['field-border'], jetons[fond]);
        assert.ok(c >= 3, `field-border ${jetons['field-border']} sur ${fond} ${jetons[fond]} : ${c.toFixed(2)}:1`);
      }
      assert.ok(contraste(jetons['control-border'], jetons.bg) < 3, 'control-border reste sous 3:1 : il ne sert pas aux champs');
    });
  }
  // Associations interdites (sous 4,5:1 dans au moins un thème) : la feuille du studio ne les emploie pas.
  const INTERDITES = [['ink-secondary', 'surface-active'], ['ink-secondary', 'surface-control'], ['added', 'surface-active'], ['removed', 'surface-active']];
  test('associations interdites : sous 4,5:1 dans au moins un thème', () => {
    for (const [texte, fond] of INTERDITES) assert.ok(Object.values(themes).some((j) => contraste(j[texte], j[fond]) < 4.5), `${texte} sur ${fond} n'est plus interdite`);
  });
  for (const [nom, jetons] of Object.entries(themes)) {
    for (const [texte, fond] of PAIRES) {
      test(`${nom} : ${texte} sur ${fond}`, () => {
        assert.ok(jetons[texte] && jetons[fond], `jetons ${texte} et ${fond} déclarés`);
        const c = contraste(jetons[texte], jetons[fond]);
        assert.ok(c >= 4.5, `${jetons[texte]} sur ${jetons[fond]} : ${c.toFixed(2)}:1`);
      });
    }
  }
});

describe('API servie à la page', () => {
  let temporaire;
  before(() => { temporaire = mkdtempSync(join(tmpdir(), 'defar-test-studio-interface-')); });
  after(() => { rmSync(temporaire, { recursive: true, force: true }); });

  async function ouvrir(nom, exemple = 'gestion-salles') {
    const dossier = join(temporaire, nom);
    cpSync(join(racine, 'examples', exemple), dossier, { recursive: true, filter: (s) => !/[\\/]\.defar($|[\\/])/.test(s) });
    const studio = await demarrerStudio(dossier, { catalogue: CATALOGUE });
    const appeler = async (methode, chemin, corps) => {
      const r = await fetch(studio.base + chemin, { method: methode, headers: { 'x-defar-jeton': studio.jeton, ...(corps !== undefined ? { 'content-type': 'application/json' } : {}) }, body: corps !== undefined ? JSON.stringify(corps) : undefined });
      return { status: r.status, corps: await r.json().catch(() => null) };
    };
    return { dossier, studio, appeler };
  }

  test('empreintes du registre : celles de lib/wf.js et lib/wf.css à l\'étiquette de la version, dans le clone de wf', (t) => {
    const wf = process.env.DEFAR_WF ?? join(racine, '..', 'wf');
    const { version, integrite } = JSON.parse(readFileSync(join(racine, 'src/wf-registre.json'), 'utf8'));
    const lire = (f) => { try { return execFileSync('git', ['-C', wf, 'show', `v${version}:lib/${f}`], { stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 64 * 1024 * 1024 }); } catch { return null; } };
    const js = lire('wf.js');
    if (!js) { t.skip(`clone de wf (${wf}) sans l'étiquette v${version}`); return; }
    assert.equal(integrite['wf.js'], `sha384-${createHash('sha384').update(js).digest('base64')}`);
    assert.equal(integrite['wf.css'], `sha384-${createHash('sha384').update(lire('wf.css')).digest('base64')}`);
  });

  test('résumé du projet : compteurs du besoin, étapes du brouillon, cycles de vie', async () => {
    const { studio, appeler } = await ouvrir('resume-conges', 'conges');
    try {
      const { corps } = await appeler('GET', '/api/projet');
      assert.deepEqual(corps.besoin, { exigences: 19, hypotheses: 23, aConfirmer: 22 });
      assert.equal(corps.brouillon, null);
      const cycles = elementsDeLIndex((await appeler('GET', '/api/modele/index')).corps).filter((e) => e.sorte === 'cycle');
      assert.ok(cycles.length >= 1);
      assert.ok(cycles.every((c) => c.fonctionnalite && c.label && c.etats > 0));
      const ouvert = await appeler('POST', '/api/brouillon/ouvrir', {});
      assert.equal(ouvert.status, 200);
      assert.equal((await appeler('GET', '/api/projet')).corps.brouillon.etapes, 0);
    } finally {
      await studio.fermer();
    }
    const sans = await ouvrir('resume-salles');
    try {
      assert.equal((await sans.appeler('GET', '/api/projet')).corps.besoin, null, 'sans requirements.json, pas de compteur');
    } finally {
      await sans.studio.fermer();
    }
  });

  test('vues et aperçu des lignes retenues (?indices=) ; liste vide, liste invalide, proposition décidée', async () => {
    const { dossier, studio, appeler } = await ouvrir('apercu');
    try {
      const assistant = ouvrirSession(dossier, { catalogue: CATALOGUE, enregistrer: true });
      const { id } = await assistant.proposer({ demande: DEMANDE, perimetre: PERIMETRE, operations: OPERATIONS });
      const liste = (await appeler('GET', '/api/propositions')).corps;
      assert.equal(liste.find((p) => p.id === id).aTrancher, 2, 'nombre de lignes à trancher dans la liste');

      // Vues : toutes les lignes (sans indices), ou seulement les retenues.
      const toutes = (await appeler('GET', `/api/propositions/${id}/vues`)).corps;
      const perimetre = (await appeler('GET', `/api/propositions/${id}/vues?indices=0,1,2,3`)).corps;
      const aide = (v) => JSON.stringify(v).includes('Obligatoire si le motif est « autre »');
      assert.equal(aide(toutes), true);
      assert.equal(aide(perimetre), false, 'l\'hypothèse non retenue n\'est pas dans les vues');
      assert.ok(perimetre.ecrans.some((e) => e.ecran === 'reservation-validation'));
      const rien = (await appeler('GET', `/api/propositions/${id}/vues?indices=`)).corps;
      assert.deepEqual([rien.entites.length, rien.ecrans.length], [0, 0]);
      assert.equal((await appeler('GET', `/api/propositions/${id}/vues?indices=0,x`)).status, 400);
      assert.equal((await appeler('GET', `/api/propositions/${id}/apercu?indices=-1`)).status, 400);

      // Aperçu : écrans modifiés rendus pour un persona, écrans touchés indirectement groupés par cause (rendus aussi,
      // insérés par la page à la demande), sans lien ni annotation.
      const a = (await appeler('GET', `/api/propositions/${id}/apercu?indices=0,1,2,3`)).corps;
      const rendus = (x) => [...x.ecrans, ...x.indirects.flatMap((g) => g.ecrans).filter((e) => e.rendu !== undefined)];
      assert.ok(a.personas.length >= 3);
      assert.ok(a.personas.every((p) => p.id && p.label && Array.isArray(p.roles) && Number.isInteger(p.visibles)));
      assert.equal(a.ecrans[0].ref, 'reservations:reservation-validation');
      assert.equal(a.ecrans[0].direct, true);
      assert.equal(a.ecrans[0].nature, 'modification');
      assert.ok(a.ecrans.every((e) => e.direct), 'les écrans montrés en entier sont les écrans modifiés');
      const indirect = a.indirects.flatMap((g) => g.ecrans).find((e) => e.ref === 'reservations:reservation-detail');
      assert.ok(indirect && !indirect.direct && indirect.nature === 'indirect', 'écran d\'une entité modifiée, touché indirectement');
      assert.ok(indirect.causes.length >= 1, 'ses causes en clair');
      assert.ok(a.indirects.every((g) => /^\d+ écrans? /.test(g.texte) && g.ecrans.length), 'groupes par cause, avec leur nombre');
      assert.ok(a.personas.find((p) => p.id === a.persona).visibles > 0, 'persona choisi : il voit un écran touché');
      assert.ok(a.horloge);
      for (const e of rendus(a)) {
        assert.doesNotMatch(e.rendu, /<a |href=/, `aucun lien (${e.ref})`);
        assert.doesNotMatch(e.rendu, /<wf-|w-marque/, `ni balise de wf, ni annotation (${e.ref})`);
        assert.doesNotMatch(e.rendu, /<script|javascript:/i);
        // Relecture : un écran rendu ne pose pas de titre de niveau 1 dans la page du studio (un seul h1 : la proposition).
        assert.doesNotMatch(e.rendu, /<h[1-6]\b/, `aucun titre de la page (${e.ref})`);
      }
      assert.match(rendus(a).find((e) => e.ref === 'reservations:reservation-detail').rendu, /Atelier budget/, 'données du jeu d\'essai');
      // Relecture : le jeu d'essai ne met rien dans la file « Réservations à valider » du gestionnaire ; la fiche
      // (où le champ est ajouté) n'y paraît donc pas. L'aperçu le dit au lieu de laisser croire que rien ne change.
      const validation = a.ecrans.find((e) => e.ref === 'reservations:reservation-validation');
      assert.equal(validation.sansEnregistrement, true, 'maître-détail sans ligne à montrer');
      assert.equal(rendus(a).find((e) => e.ref === 'reservations:reservation-detail').sansEnregistrement, false);
      // L'hypothèse gardée apparaît dans l'aperçu (aide du commentaire).
      const garde = (await appeler('GET', `/api/propositions/${id}/apercu?indices=0,1,2,3,4`)).corps;
      assert.equal(rendus(garde).some((e) => e.rendu.includes('Obligatoire si le motif est « autre »')), true);
      assert.equal(rendus(a).some((e) => e.rendu.includes('Obligatoire si le motif est « autre »')), false);
      // Persona demandé : un persona qui ne voit pas l'écran de validation ne l'a pas, et le sait.
      const autre = a.personas.find((p) => p.id !== a.persona);
      const vu = (await appeler('GET', `/api/propositions/${id}/apercu?indices=0,1,2,3&persona=${encodeURIComponent(autre.id)}`)).corps;
      assert.equal(vu.persona, autre.id);
      assert.equal(vu.caches.length, vu.touches - autre.visibles, 'les écrans touchés qu\'il ne voit pas sont nommés');
      // Chaque écran qu'il voit est rendu ou nommé (sans page à lui montrer).
      assert.equal(vu.vus, autre.visibles);
      assert.equal(rendus(vu).length + vu.nonMontres.length + vu.indirects.flatMap((g) => g.ecrans).filter((e) => e.rendu === undefined).length, autre.visibles);
      // Rien de retenu : aucun écran touché.
      const vide = (await appeler('GET', `/api/propositions/${id}/apercu?indices=`)).corps;
      assert.equal(vide.touches, 0);
      assert.deepEqual(vide.ecrans, []);

      // L'acceptation garde son contrat : la liste des lignes retenues.
      const acceptee = await appeler('POST', `/api/propositions/${id}/accepter`, { indices: [0, 1, 2, 3, 4] });
      assert.equal(acceptee.status, 200);
      assert.equal(acceptee.corps.acceptees, 5);
      const decidee = (await appeler('GET', `/api/propositions/${id}/apercu?indices=0`)).corps;
      assert.ok(decidee.indisponible, 'une proposition décidée n\'a plus d\'aperçu');
      // Ses vues restent celles figées à la décision, quels que soient les indices demandés.
      assert.equal(aide((await appeler('GET', `/api/propositions/${id}/vues?indices=`)).corps), true);
    } finally {
      await studio.fermer();
    }
  });
});
