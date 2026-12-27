// Revue à l'échelle (docs/conception-studio-echelle.md, étape 6, décisions 6, 9 et 11) : phrase d'une expression
// (lireExpression étendue : `setting`, phrase de repli sans JSON ; reprise par texteCondition) ; étiquettes « Réservé
// à » et « Affiché sous condition » dans le rendu des écrans, légende liée, décompte des composants masqués pour un
// persona ; écrans touchés indirectement groupés par cause (index « où est utilisé ») ; écran modifié vu sans page à
// montrer, nommé ; revue exportée par écran, chacun une fois, persona ajouté à la demande. Sans navigateur.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { clonerEspace, ouvrirEspace } from '../src/espace.js';
import { appliquerOperations } from '../src/edition.js';
import { lireExpression, REPLI_EXPRESSION, REPLI_MAQUETTES } from '../src/maquettes/lecture.js';
import { etiqueter } from '../src/maquettes/html.js';
import { rendusEcrans } from '../src/studio/vues-ecrans.js';
import { texteCondition, vuesEtat } from '../src/studio/vues.js';
import { ficheElement } from '../src/studio/fiches.js';
import { indexDesUtilisations } from '../src/utilisations.js';
import { apercuEcran, apercuUtilisateur, modeleResolu, revueParEcran } from '../src/studio/apercu.js';
import { reservesAAutrui } from '../src/studio/etiquettes.js';
import { CAUSES, ecransTouchesParCause, phraseDuGroupe } from '../src/studio/touches.js';
import { pageDeRevue } from '../src/studio/revue.js';
import * as S from '../src/studio/interface.js';
import { PROPOSITIONS } from './studio-echelle/banc.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const CATALOGUE = join(racine, 'examples/catalogue');
const ouvrir = (exemple) => ouvrirEspace(join(racine, 'examples', exemple), { catalogue: CATALOGUE });
const sansPourquoi = (ops) => ops.map(({ pourquoi, ...o }) => o);
const tousLesTextes = (x) => JSON.stringify(x);

describe('phrase d\'une expression (lireExpression, texteCondition)', () => {
  test('forme setting, règle et ses paramètres, phrase de repli à la place du JSON', async () => {
    const conges = ouvrir('conges');
    const modele = await modeleResolu(conges, CATALOGUE);
    assert.ok(modele, 'conges se résout');
    // Un paramètre applicatif est dit par son libellé.
    const [ref] = Object.keys(modele.settings ?? {});
    assert.ok(ref, 'conges déclare un paramètre');
    assert.equal(lireExpression({ setting: ref.split(':')[1] }, { modele, module: ref.split(':')[0] }), `la valeur du paramètre « ${modele.settings[ref].label} »`);
    // Une expression que le studio ne sait pas dire : la phrase de repli, jamais le JSON.
    for (const x of [{ inconnu: [1, 2] }, { '+': [{ var: 'a' }, { foo: 1 }] }]) {
      const t = lireExpression(x, { modele, module: 'conges' });
      assert.doesNotMatch(t, /[{}[\]"]/, t);
    }
    // Repli des maquettes par défaut (il ne nomme pas le studio) ; le studio passe le sien.
    assert.equal(lireExpression({ inconnu: [1] }, { modele }), REPLI_MAQUETTES);
    assert.equal(REPLI_MAQUETTES, 'une condition qui ne se dit pas encore en phrase');
    assert.equal(lireExpression({ inconnu: [1] }, { modele, repli: REPLI_EXPRESSION }), REPLI_EXPRESSION);
    assert.equal(REPLI_EXPRESSION, 'une condition que le studio ne sait pas encore dire');
    // Les conditions des cycles de vie de conges : aucune n'est du JSON ni « expression ».
    const v = vuesEtat(conges, { modele });
    const conditions = v.workflows.flatMap((w) => w.transitions.flatMap((t) => [t.garde, ...(t.approbation?.etapes ?? []).flatMap((e) => [e.condition, e.approbateur])])).filter(Boolean);
    assert.ok(conditions.length > 0);
    for (const c of conditions) {
      assert.doesNotMatch(c, /^expression$|[{}"]/, c);
    }
    assert.ok(conditions.some((c) => c.includes('la valeur du paramètre « ')), `une condition dit la valeur d'un paramètre : ${conditions.join(' | ')}`);
  });

  test('garde et condition d\'étape de gestion-salles en phrase ; sans modèle résolu, la phrase de repli', async () => {
    const salles = ouvrir('gestion-salles');
    const modele = await modeleResolu(salles, CATALOGUE);
    const valider = (v) => v.workflows[0].transitions.find((t) => t.id === 'valider');
    const etape = valider(vuesEtat(salles, { modele })).approbation.etapes.find((e) => e.label === 'Directeur');
    assert.match(etape.condition, /Participants/);
    assert.doesNotMatch(etape.condition, /[{}"]/);
    assert.equal(valider(vuesEtat(salles)).approbation.etapes.find((e) => e.label === 'Directeur').condition, REPLI_EXPRESSION);
    // texteCondition : une règle seule est dite par son libellé ; une expression, par lireExpression ou le repli.
    const lire = (f) => salles.fichiers.get(f);
    const L = (await import('../src/lieux.js')).libelles(lire);
    assert.equal(texteCondition(L, 'reservations', { rule: 'capaciteMax' }, { modele }), 'règle « Capacité de la salle respectée »');
    assert.equal(texteCondition(L, 'reservations', { '>': [{ var: 'participants' }, 50] }, {}), REPLI_EXPRESSION);
  });

  test('fiche d\'une règle : « Ce qu\'elle vérifie » en phrase', async () => {
    const salles = ouvrir('gestion-salles');
    const modele = await modeleResolu(salles, CATALOGUE);
    const fiche = ficheElement(salles, { sorte: 'regle', module: 'reservations', fonctionnalite: 'reserver-salle', nom: 'capaciteMax' }, { index: indexDesUtilisations(salles), modele });
    assert.match(fiche.phrase, /Participants/);
    assert.doesNotMatch(fiche.phrase, /[{}"]/);
    const sans = ficheElement(salles, { sorte: 'regle', module: 'reservations', fonctionnalite: 'reserver-salle', nom: 'capaciteMax' }, { index: indexDesUtilisations(salles) });
    assert.equal(sans.phrase, REPLI_EXPRESSION);
  });
});

describe('étiquettes « Réservé à » et « Affiché sous condition » dans le rendu', () => {
  test('étape devisExige de demande-assistant : étiquette dans l\'étape, libellé de la règle, légende liée', () => {
    const achats = ouvrir('suivi-achats');
    const [e] = rendusEcrans(achats, achats, [], { tout: true, filtre: (f) => f.endsWith('/demande-assistant.json') });
    assert.match(e.apres, /<div class="w-pile"[^>]*>(?:<p class="w-sous-titre">[^<]*<\/p>)?<span class="w-etiquette">Affiché sous condition : Devis exigé<\/span>/);
    assert.match(e.apres, /<div class="w-conditionne"[^>]*><span class="w-etiquette">Affiché sous condition : Devis à joindre<\/span><div class="w-alerte/);
    assert.deepEqual(e.conditions.map((c) => [c.sorte, c.regle.label, c.regle.fonctionnalite]), [['when', 'Devis exigé', 'demander-achat'], ['when', 'Devis à joindre', 'demander-achat']]);
  });

  test('rôles et règle décrite : « Réservé à » avec les libellés des rôles, description en info-bulle', () => {
    const cloison = ouvrir('epreuve-cloisonnement');
    const [e] = rendusEcrans(cloison, cloison, [], { tout: true, filtre: (f) => f.endsWith('demander-acces/screens/demande-detail.json') });
    assert.match(e.apres, /<div class="w-conditionne"[^>]*><span class="w-etiquette">Réservé à : Responsable du site Nord<\/span>/);
    assert.match(e.apres, /<span class="w-etiquette" title="Vrai pour le chef sécurité du site Nord[^"]*">Affiché sous condition : Vue du chef sécurité du site Nord<\/span>/);
    const roles = e.conditions.find((c) => c.sorte === 'roles');
    assert.deepEqual(roles.roles, [{ module: 'acces', nom: 'responsable-nord', label: 'Responsable du site Nord' }]);
    // Une condition une seule fois dans la légende, même si deux composants la portent.
    assert.equal(e.conditions.filter((c) => c.sorte === 'roles').length, 1);
  });

  test('règle sans libellé : désignée par son nom', () => {
    const achats = clonerEspace(ouvrir('suivi-achats'));
    const f = 'modules/achats/features/demander-achat/rules.json';
    const doc = structuredClone(achats.fichiers.get(f));
    delete doc.rules.devisExige.label;
    achats.fichiers.set(f, doc);
    const [e] = rendusEcrans(achats, achats, [], { tout: true, filtre: (x) => x.endsWith('/demande-assistant.json') });
    assert.match(e.apres, /<span class="w-etiquette">Affiché sous condition : devisExige<\/span>/);
    assert.equal(e.conditions[0].regle.label, 'devisExige');
  });

  test('un changement de rôles porte la pastille du composant, et son étiquette', () => {
    const avant = ouvrir('suivi-achats');
    const apres = clonerEspace(avant);
    const f = 'modules/achats/features/demander-achat/screens/demande-detail.json';
    const doc = structuredClone(apres.fichiers.get(f));
    let change = null;
    const visiter = (x) => {
      if (change || !x || typeof x !== 'object') return;
      if (Array.isArray(x)) { x.forEach(visiter); return; }
      for (const v of Object.values(x)) {
        if (v && typeof v === 'object' && !Array.isArray(v) && Array.isArray(v.roles)) { v.roles = [...v.roles, 'demandeur']; change = v; return; }
        visiter(v);
      }
    };
    visiter(doc);
    apres.fichiers.set(f, doc);
    const [e] = rendusEcrans(avant, apres, [], { filtre: (x) => x === f });
    assert.equal(e.composants.length, 1);
    assert.match(e.composants[0].resume, /rôles autorisés : ajout de « Demandeur »/);
    assert.match(e.apres, /<div class="w-marque est-modification"[^>]*><span class="w-numero"[^>]*>1<\/span><div class="w-conditionne"[^>]*><span class="w-etiquette">Réservé à : [^<]*Demandeur<\/span>/);
  });

  test('etiqueter : dedans pour un onglet ou une étape, autour sinon', () => {
    assert.deepEqual(etiqueter('tab', { tab: { label: 'A', content: ['x'] } }, [{ texte: 'Réservé à : R' }]), { tab: { label: 'A', content: [{ 'defar-etiquette': { content: 'Réservé à : R' } }, 'x'] } });
    assert.deepEqual(etiqueter('card', { card: { title: 'B' } }, [{ texte: 'T', info: 'I' }]), { 'defar-conditionne': { content: [{ 'defar-etiquette': { title: 'I', content: 'T' } }, { card: { title: 'B' } }] } });
    assert.deepEqual(etiqueter('card', { card: {} }, []), { card: {} });
  });

  test('aperçu d\'un persona : étiquettes, légende, composants masqués (sous condition, réservés à un autre rôle)', async () => {
    // suivi-achats : l'étape « Devis » d'une demande neuve est masquée (devisExige est faux pour elle).
    const achats = ouvrir('suivi-achats');
    const a = await apercuEcran(achats, { module: 'achats', fonctionnalite: 'demander-achat', ecran: 'demande-assistant' }, { catalogue: CATALOGUE });
    const [e] = a.ecrans;
    assert.ok(e, `écran rendu pour ${a.persona}`);
    assert.ok(e.masques.condition >= 1, JSON.stringify(e.masques));
    assert.ok(e.conditions.some((c) => c.sorte === 'when' && c.regle.nom === 'devisExige' && c.masque), 'la condition fausse est dans la légende, notée masquée');
    assert.doesNotMatch(e.rendu, /w-marque/, 'pas de pastille de maquette pour une condition');
    assert.match(S.phraseMasques(e.masques), /pour cette personne : .*sous condition$/);
    // epreuve-cloisonnement : un persona qui n'est pas responsable du site Nord ne voit pas les composants réservés.
    const cloison = ouvrir('epreuve-cloisonnement');
    const tous = await apercuEcran(cloison, { module: 'acces', fonctionnalite: 'demander-acces', ecran: 'demande-detail' }, { catalogue: CATALOGUE });
    const sansRole = tous.personas.find((p) => p.visibles && !(p.roles ?? []).some((r) => /responsable/.test(r)));
    assert.ok(sansRole, 'un persona voit l\'écran sans être responsable');
    const vu = await apercuEcran(cloison, { module: 'acces', fonctionnalite: 'demander-acces', ecran: 'demande-detail' }, { catalogue: CATALOGUE, persona: sansRole.id });
    const r = vu.ecrans[0] ?? vu.nonMontres[0];
    assert.ok(r, 'écran rendu ou nommé');
    if (vu.ecrans[0]) {
      assert.ok(r.masques.roles >= 1, JSON.stringify(r.masques));
      assert.doesNotMatch(r.rendu, /Réservé à : Responsable du site Nord/);
    }
    assert.equal(S.phraseMasques({ roles: 2, condition: 1 }), '3 composants ne sont pas affichés pour cette personne : 2 réservés à un autre rôle, 1 sous condition');
    assert.equal(S.phraseMasques({ roles: 0, condition: 1 }), '1 composant n\'est pas affiché pour cette personne : 1 sous condition');
    assert.equal(S.phraseMasques({ roles: 0, condition: 0 }), '');
  });

  test('reservesAAutrui : un composant retiré emporte ses enfants', () => {
    const contenu = [{ card: { roles: ['m:a'], content: [{ button: { roles: ['m:b'] } }] } }, { tabs: { content: [{ tab: { content: [{ table: { roles: ['m:b'] } }] } }] } }];
    assert.equal(reservesAAutrui(contenu, ['m:x']), 2);
    assert.equal(reservesAAutrui(contenu, ['m:a']), 2);
    assert.equal(reservesAAutrui(contenu, ['m:a', 'm:b']), 0);
  });
});

describe('écrans touchés par cause, écran non montré, revue par écran (guichet-epreuve)', () => {
  const guichet = ouvrir('guichet-epreuve');
  const appliquer = (q) => appliquerOperations(guichet, sansPourquoi(PROPOSITIONS['guichet-epreuve'][q].operations)).espace;

  test('renommage de FicheAgent : 4 écrans modifiés, 26 touchés indirectement, rangés par cause, chacun une fois', () => {
    const { directs, indirects } = ecransTouchesParCause(guichet, appliquer('renommage'));
    assert.deepEqual(directs.map((d) => d.ecran).sort(), ['fiche-agent-detail', 'fiche-agent-list', 'mon-dossier', 'tableau-de-bord-guichet']);
    assert.equal(indirects.length, 26);
    assert.equal(new Set(indirects.map((e) => e.fichier)).size, 26, 'chaque écran une fois');
    const rangs = indirects.map((e) => CAUSES.findIndex((c) => c.cause === e.cause));
    assert.deepEqual(rangs, [...rangs].sort((a, b) => a - b), 'rangés par cause');
    assert.deepEqual([...new Set(indirects.map((e) => e.cause))], ['champ', 'objet']);
    for (const e of indirects) {
      assert.equal(e.cause, e.causes[0].cause, 'la cause du groupe est la première de l\'écran');
      assert.equal(new Set(e.causes.map((c) => JSON.stringify(c.element))).size, e.causes.length, 'un élément une fois par écran');
      for (const c of e.causes) assert.doesNotMatch(c.texte, /[{}"]|undefined/, c.texte);
    }
    assert.equal(phraseDuGroupe('champ', 13), '13 écrans affichent un champ modifié');
    assert.equal(phraseDuGroupe('objet', 1), '1 écran affiche un objet modifié');
  });

  test('aperçu du renommage : 27 écrans vus par le persona par défaut, tous rendus ou nommés ; indirects groupés', async () => {
    const a = await apercuUtilisateur(guichet, appliquer('renommage'), { catalogue: CATALOGUE });
    assert.equal(a.persona, 'directeur-general');
    assert.equal(a.touches, 30);
    assert.equal(a.vus, 27);
    const indirects = a.indirects.flatMap((g) => g.ecrans);
    const rendus = a.ecrans.length + indirects.filter((e) => e.rendu !== undefined).length;
    const nommes = a.nonMontres.length + indirects.filter((e) => e.rendu === undefined).length;
    assert.equal(rendus + nommes, 27, 'tous rendus ou nommés');
    assert.equal(a.caches.length, 3, 'les trois autres sont nommés comme non vus');
    for (const e of indirects.filter((x) => x.rendu === undefined)) assert.match(e.raison, /\S/, 'raison dite');
    assert.deepEqual(a.indirects.map((g) => g.texte), a.indirects.map((g) => phraseDuGroupe(g.cause, g.ecrans.length)));
    assert.ok(a.ecrans.every((e) => e.direct) && indirects.every((e) => !e.direct && e.causes.length));
  });

  test('deux lignes sur niveau-acces-detail : l\'écran modifié vu sans page est nommé, avec les personas qui le voient', async () => {
    // Persona par défaut : le premier pour qui l'écran modifié se rend (relecture de l'étape 9, remarque 2).
    const a = await apercuUtilisateur(guichet, appliquer('deuxLignes'), { catalogue: CATALOGUE });
    assert.equal(a.persona, 'chef-logistique');
    assert.deepEqual(a.ecrans.map((e) => [e.ref, e.direct]), [['acces:niveau-acces-detail', true]]);
    assert.deepEqual(a.nonMontres, []);
    assert.deepEqual(a.indirects.flatMap((g) => g.ecrans.map((e) => e.ref)), ['acces:niveau-acces-list']);
    // Choisi à la main, un persona sans page : l'écran est nommé, et d'abord les personas pour qui il se rend.
    const dg = await apercuUtilisateur(guichet, appliquer('deuxLignes'), { catalogue: CATALOGUE, persona: 'directeur-general' });
    const nm = dg.nonMontres.find((e) => e.ref === 'acces:niveau-acces-detail');
    assert.ok(nm, 'niveau-acces-detail nommé');
    assert.equal(nm.direct, true);
    assert.match(nm.raison, /aucun enregistrement/);
    assert.ok(nm.rendus.length > 0 && nm.rendus.includes('Chef du Service logistique et moyens'));
    assert.deepEqual(nm.autres.slice(0, nm.rendus.length), nm.rendus, 'les personas pour qui il se rend d\'abord');
    assert.ok(!nm.autres.includes('Directeur général'));
  });

  test('revue exportée du renommage : chaque écran une fois, les autres personas nommés ; persona ajouté à la demande', async () => {
    const apres = appliquer('renommage');
    const r = await revueParEcran(guichet, apres, { catalogue: CATALOGUE });
    const montres = [...r.ecrans, ...r.indirects.flatMap((g) => g.ecrans)];
    const refs = [...montres, ...r.nonMontres].map((e) => e.ref);
    assert.equal(new Set(refs).size, refs.length, 'chaque écran une fois');
    assert.equal(refs.length + r.caches.length, r.touches, 'chaque écran touché montré, nommé, ou dit non vu');
    for (const e of montres) {
      assert.ok(e.vuPar?.label && Array.isArray(e.aussi), e.ref);
      assert.ok(!e.aussi.includes(e.vuPar.label));
    }
    const html = pageDeRevue({ app: { label: 'Guichet' }, proposition: { id: 'p1', statut: 'en attente', lignes: [], perimetre: [], valide: true, introduites: [], corrigees: [] }, vues: null, apercu: r, date: '2026-12-09T12:00:00.000Z' });
    assert.doesNotMatch(html, /data-noeud/, 'les repères de la page « Organiser » ne sortent pas du studio');
    assert.ok(Buffer.byteLength(html) < 400 * 1024, `${Buffer.byteLength(html)} octets`);
    assert.doesNotMatch(html, /<script|<wf-/i);
    const titres = [...html.matchAll(/<h4>Écran « ([^<]*) »/g)].map((m) => m[1]);
    assert.equal(titres.length, montres.length);
    // Un persona demandé en plus : tout ce qu'il voit, à la suite.
    const choisi = r.personas.find((p) => p.visibles && !montres.some((e) => e.vuPar.id === p.id));
    const r2 = await revueParEcran(guichet, apres, { catalogue: CATALOGUE, personasEnPlus: [choisi.id, 'inconnu'] });
    assert.equal(r2.personasEnPlus.length, 1);
    assert.equal(r2.personasEnPlus[0].persona.id, choisi.id);
    assert.equal(r2.personasEnPlus[0].ecrans.length, choisi.visibles);
    const html2 = pageDeRevue({ app: {}, proposition: { id: 'p1', statut: 'en attente', lignes: [], perimetre: [], valide: true, introduites: [], corrigees: [] }, vues: null, apercu: r2, date: '2026-12-09T12:00:00.000Z' });
    assert.ok(html2.includes(`Vu aussi par ${choisi.label.replace(/'/g, '&#39;')}`));
  });
});

test('listeBornee : libellés bornés', () => {
  assert.equal(S.listeBornee(['A']), 'A');
  assert.equal(S.listeBornee(['A', 'B', 'C']), 'A, B et C');
  assert.equal(S.listeBornee(['A', 'B', 'C', 'D'], 2), 'A, B et 2 autres');
  assert.equal(tousLesTextes([]), '[]');
});
