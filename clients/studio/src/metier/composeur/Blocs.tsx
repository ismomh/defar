// Les blocs d'une règle : des lignes qu'on lit comme une phrase, faites d'étiquettes qu'on touche. À droite de chaque
// ligne, ce qu'elle vaut pour l'essai choisi.
import { useEffect, useState } from 'react';
import { champDe, changerLigne, comparaisonDe, comparaisonsDe, lireLigne, natureDe, objetDuBloc, placesDe, TROU, vierge } from '../../../../../src/studio/composeur-regle.js';
import { tableauDe } from '../../../../../src/studio/tableau-decision.js';
import { Bouton, BoutonIcone } from '../../atelier/base';
import { Icone } from '../../atelier/Icone';
import { useComposition, type AChoisir, type Noeud, type VocabulaireDeRegle } from './contexte';
import { Selon, Tableau } from './Tableau';

const MODES = { toutes: 'Toutes ces lignes sont vraies', une: 'Une de ces lignes suffit', aucune: 'Aucune de ces lignes n\'est vraie' };
const SIGNES: Record<string, string> = { '+': 'plus', '-': 'moins', '*': 'fois', '/': 'divisé par', '%': 'reste de', min: 'ou, plus petit,', max: 'ou, plus grand,' };
const RESUMES: Record<string, (champ: string, lignes: string) => string> = { nombre: (_, l) => `Nombre de ${l}`, somme: (c, l) => `Somme de ${c} des ${l}`, cumul: (c, l) => `Somme de ${c} des ${l}`, min: (c, l) => `Plus petit ${c} des ${l}`, max: (c, l) => `Plus grand ${c} des ${l}` };

/** Choix court au milieu d'une phrase. */
export function Court({ label, valeur, options, changer, lecture }: { label: string; valeur: string; options: { valeur: string; libelle: string }[]; changer: (v: string) => void; lecture?: boolean }) {
  return <select className="mot" aria-label={label} value={valeur} disabled={lecture} onChange={(e) => changer(e.target.value)}>{options.map((o) => <option key={o.valeur} value={o.valeur}>{o.libelle}</option>)}</select>;
}

/** Ce que dit une valeur, en mots. */
export function mots(n: Noeud, voc: VocabulaireDeRegle, objet: string | null, nature?: AChoisir['nature']): string {
  switch (n?.v) {
    case 'champ': return champDe(voc, objet, n.chemin).label;
    case 'constante': return n.valeur === null ? 'vide' : nature?.valeurs?.find((x) => x.code === n.valeur)?.label ?? (typeof n.valeur === 'boolean' ? (n.valeur ? 'oui' : 'non') : typeof n.valeur === 'number' ? n.valeur.toLocaleString('fr') : /^\d{4}-\d\d-\d\d$/.test(n.valeur) ? n.valeur.split('-').reverse().join('/') : String(n.valeur));
    case 'liste': return n.valeurs.map((x: Noeud) => mots(x, voc, objet, nature)).join(' ou ') || 'Choisir…';
    case 'today': return 'aujourd\'hui';
    case 'now': return 'maintenant';
    case 'currentUser': return 'la personne connectée';
    case 'reglage': return voc.reglages.find((r) => r.nom === n.nom)?.label ?? n.nom;
    case 'ecart': return n.op === 'daysBetween' ? 'jours' : 'heures';
    case 'resume': { const cible = objetDuBloc(voc, objet, n.relation); return RESUMES[n.mode](n.champ ? champDe(voc, cible, n.champ).label.toLowerCase() : '', champDe(voc, objet, n.relation).label.toLowerCase()); }
    case 'regle': return voc.regles.find((r) => r.ref === n.ref)?.label ?? n.ref;
    case 'trou': return 'Choisir…';
    default: return 'Écrit autrement';
  }
}

/** Une valeur de l'arbre : une étiquette, ou un champ de saisie pour une valeur fixe. */
export function Valeur({ n, chemin, relation, titre, nature = null, avecValeur = true }: { n: Noeud; chemin: string; relation: string | null; titre: string; nature?: AChoisir['nature']; avecValeur?: boolean }) {
  const c = useComposition();
  const objet = objetDuBloc(c.voc, c.voc.objet, relation);
  const vu = relation === null && avecValeur ? c.vus[chemin] : undefined;
  const ouvrir = () => c.choisir({ titre, actuel: n, relation, nature, choisir: (x) => c.poser(chemin, x) });
  const mot = mots(n, c.voc, objet, nature);
  const Etiquette = ({ children }: { children?: any }) => (
    <button type="button" className={`mot est-${n.v}`} disabled={c.lecture} onClick={ouvrir} aria-label={`${titre} : ${mot}${vu?.texte ? `, vaut ${vu.texte}` : ''}`}>{children ?? mot}{vu?.texte !== undefined && n.v !== 'trou' && <small>{vu.texte}</small>}</button>
  );
  if (n.v === 'constante' && n.valeur !== null && !c.lecture) return <Constante n={n} titre={titre} nature={nature} poser={(x) => c.poser(chemin, x)} autre={ouvrir} />;
  if (n.v === 'ecart') return <span className="mots"><Etiquette /> de <Valeur n={n.de} chemin={`${chemin}/de`} relation={relation} titre="Du" nature={{ famille: 'date' }} avecValeur={false} /> à <Valeur n={n.a} chemin={`${chemin}/a`} relation={relation} titre="Au" nature={{ famille: 'date' }} avecValeur={false} /></span>;
  if (n.v === 'calcul') {
    return (
      <span className="mots est-calcul">
        {n.termes.map((t: Noeud, i: number) => (
          <span key={i} className="mots">{(i > 0 || n.termes.length === 1) && <Court label="Opération" valeur={n.op} lecture={c.lecture} options={Object.entries(SIGNES).filter(([o]) => o === n.op || !['%'].includes(o)).map(([valeur, libelle]) => ({ valeur, libelle }))} changer={(op) => c.poser(chemin, { ...n, op })} />}<Valeur n={t} chemin={`${chemin}/termes/${i}`} relation={relation} titre={`Terme ${i + 1}`} nature={{ famille: 'nombre' }} /></span>
        ))}
        {vu?.texte && <small className="resultat">= {vu.texte}</small>}
        {!c.lecture && <><BoutonIcone petit nom="Ajouter un terme" icone="plus" onPress={() => c.poser(chemin, { ...n, termes: [...n.termes, TROU] })} />
          {n.termes.length > 1 && <BoutonIcone petit nom="Retirer le dernier terme" icone="fermer" onPress={() => c.poser(chemin, n.termes.length === 2 ? n.termes[0] : { ...n, termes: n.termes.slice(0, -1) })} />}</>}
      </span>
    );
  }
  if (n.v === 'texte') return <span className="mots">{n.morceaux.map((t: Noeud, i: number) => <Valeur key={i} n={t} chemin={`${chemin}/morceaux/${i}`} relation={relation} titre={`Morceau ${i + 1}`} nature={{ famille: 'texte' }} />)}{!c.lecture && <BoutonIcone petit nom="Ajouter un morceau de texte" icone="plus" onPress={() => c.poser(chemin, { ...n, morceaux: [...n.morceaux, TROU] })} />}{vu?.texte && <small className="resultat">= {vu.texte}</small>}</span>;
  if (n.v === 'selon') { const t = tableauDe(n); return t ? <Tableau t={t} chemin={chemin} relation={relation} nature={nature} /> : <Selon n={n} chemin={chemin} relation={relation} nature={nature} />; }
  if (n.v === 'resume') {
    return (
      <span className="mots est-calcul"><Etiquette />{n.ou && <> où <span className="sr">chaque ligne vérifie :</span></>}
        {n.ou ? <span className="dedans"><Condition n={n.ou} chemin={`${chemin}/ou`} relation={relation ? `${relation}.${n.relation}` : n.relation} /></span> : !c.lecture && <Bouton petit variante="nu" onPress={() => c.poser(chemin, { ...n, ou: { c: 'compare', op: '==', a: TROU, b: TROU } })}>Seulement certaines…</Bouton>}
        {n.ou && !c.lecture && <BoutonIcone petit nom="Prendre toutes les lignes" icone="fermer" onPress={() => c.poser(chemin, { ...n, ou: null })} />}
      </span>
    );
  }
  if (n.v === 'regle') return <span className="mots"><Etiquette /><Parametres n={n} chemin={chemin} relation={relation} /></span>;
  if (n.v === 'condition') return <span className="dedans"><Condition n={n.de} chemin={`${chemin}/de`} relation={relation} /></span>;
  return <Etiquette />;
}

const TYPES: Record<string, string> = { nombre: 'number', date: 'date', heure: 'time' };
/** Une valeur fixe se tape sur place ; le bouton d'à côté la remplace par un champ, une date du jour, un calcul. */
function Constante({ n, titre, nature, poser, autre }: { n: Noeud; titre: string; nature: AChoisir['nature']; poser: (n: Noeud) => void; autre: () => void }) {
  const [texte, setTexte] = useState(String(n.valeur));
  useEffect(() => setTexte(String(n.valeur)), [n.valeur]);
  const bouton = <button type="button" className="mot-autre" aria-label={`${titre} : prendre autre chose qu'une valeur fixe`} title="Prendre un champ, une date, un calcul…" onClick={autre}><Icone nom="bas" taille={12} /></button>;
  if (nature?.valeurs) return <span className="mot-saisi"><Court label={titre} valeur={String(n.valeur)} options={[...(nature.valeurs.some((x) => x.code === n.valeur) ? [] : [{ valeur: String(n.valeur), libelle: String(n.valeur) }]), ...nature.valeurs.map((x) => ({ valeur: x.code, libelle: x.label }))]} changer={(valeur) => poser({ v: 'constante', valeur })} />{bouton}</span>;
  if (typeof n.valeur === 'boolean') return <Court label={titre} valeur={String(n.valeur)} options={[{ valeur: 'true', libelle: 'oui' }, { valeur: 'false', libelle: 'non' }]} changer={(v) => poser({ v: 'constante', valeur: v === 'true' })} />;
  const type = typeof n.valeur === 'number' ? 'number' : TYPES[nature?.famille ?? ''] ?? 'text';
  const lu = type === 'number' ? (texte.trim() === '' || !Number.isFinite(Number(texte)) ? null : Number(texte)) : texte;
  const donner = (t: string) => { setTexte(t); const v = type === 'number' ? (t.trim() === '' ? null : Number(t)) : t; if (v !== null && v !== '' && !(typeof v === 'number' && Number.isNaN(v))) poser({ v: 'constante', valeur: v }); };
  return <span className="mot-saisi"><input className="mot" type={type} step="any" aria-label={titre} aria-invalid={lu === null || lu === '' || undefined} value={texte} style={type === 'text' || type === 'number' ? { width: `${Math.max(type === 'number' ? 6 : 8, texte.length + 4)}ch` } : undefined} onChange={(e) => donner(e.target.value)} onBlur={() => { if (lu === null || lu === '') setTexte(String(n.valeur)); }} />{bouton}</span>;
}

/** Paramètres d'une règle appelée : un champ de l'objet, un rôle, ou une valeur. */
function Parametres({ n, chemin, relation }: { n: Noeud; chemin: string; relation: string | null }) {
  const c = useComposition();
  const r = c.voc.regles.find((x) => x.ref === n.ref);
  const objet = objetDuBloc(c.voc, c.voc.objet, relation)!;
  const noms = [...new Set([...(r?.params ?? []).map((p) => p.nom), ...Object.keys(n.avec ?? {})])];
  return <>{noms.map((nom) => {
    const p = r?.params.find((x) => x.nom === nom);
    const role = n.ref === 'roleMembers' && nom === 'role';
    const v = n.avec?.[nom] ?? TROU;
    if (!p?.champ && !role) return v.v === 'trou' && !p?.requis ? null : <Valeur key={nom} n={v} chemin={`${chemin}/avec/${nom}`} relation={relation} titre={p?.nom ?? nom} />;
    const options = role ? c.voc.roles.map((x) => ({ valeur: x.nom, libelle: x.label })) : (c.voc.objets[objet]?.champs ?? []).filter((x) => x.cible && !x.plusieurs).map((x) => ({ valeur: x.nom, libelle: x.label }));
    const actuel = v.v === 'constante' ? String(v.valeur) : '';
    return <Court key={nom} label={role ? 'Rôle' : 'Champ'} valeur={actuel} lecture={c.lecture} options={[...(options.some((o) => o.valeur === actuel) ? [] : [{ valeur: actuel, libelle: actuel || 'Choisir…' }]), ...options]} changer={(valeur) => c.poser(chemin, { ...n, avec: { ...n.avec, [nom]: { v: 'constante', valeur } } })} />;
  })}</>;
}

const VERITE = [{ valeur: 'oui', libelle: 'est vraie' }, { valeur: 'non', libelle: 'n\'est pas vraie' }];
const DES_LIGNES = [{ valeur: 'some', libelle: 'Au moins une ligne de' }, { valeur: 'all', libelle: 'Toutes les lignes de' }, { valeur: 'none', libelle: 'Aucune ligne de' }];

/** Une condition de l'arbre : un groupe de lignes, ou une seule ligne. */
export function Condition({ n, chemin, relation }: { n: Noeud; chemin: string; relation: string | null }) {
  const c = useComposition();
  const objet = objetDuBloc(c.voc, c.voc.objet, relation);
  if (n.c === 'groupe') return <Groupe n={n} chemin={chemin} relation={relation} />;
  const l = comparaisonDe(n);
  if (l) {
    const places = placesDe(l.choix) as Record<string, string>;
    const nature = natureDe(l.a, c.voc, objet) as AChoisir['nature'];
    const changer = (x: Record<string, Noeud>) => c.poser(chemin, changerLigne(n, x, c.voc, objet));
    const cote = (cle: 'b' | 'min' | 'max', titre: string) => (l as any)[cle] && (l.choix === 'parmi' || l.choix === 'nonparmi' ? <Plusieurs n={(l as any)[cle]} chemin={`${chemin}${places[cle]}`} nature={nature} /> : <Valeur n={(l as any)[cle]} chemin={`${chemin}${places[cle]}`} relation={relation} titre={titre} nature={nature} />);
    return (
      <div className="phrase-de-regle">
        <ValeurDeGauche n={l.a} chemin={`${chemin}${places.a}`} relation={relation} changer={(a) => changer({ a })} />
        {l.a.v !== 'trou' && <Court label="Comparaison" valeur={l.choix} lecture={c.lecture} options={comparaisonsDe(nature!.famille).filter((x) => c.usage !== 'filter' || nature!.famille !== 'lignes' || x.valeur === l.choix)} changer={(choix) => changer({ choix: choix as any })} />}
        {l.a.v !== 'trou' && (l.choix === 'entre' ? <>{cote('min', 'Plus petite valeur')} et {cote('max', 'Plus grande valeur')}</> : cote('b', 'Valeur comparée'))}
      </div>
    );
  }
  if (n.c === 'quand') {
    return (
      <div className="quand">
        <p className="phrase-de-regle">Quand {n.renseignes.map((x: Noeud, i: number) => <span key={i} className="mots">{i > 0 && 'et '}<Valeur n={x} chemin={`${chemin}/renseignes/${i}`} relation={relation} titre="Champ renseigné" /></span>)} {n.renseignes.length > 1 ? 'sont renseignés' : 'est renseigné'}, alors :
          {!c.lecture && <BoutonIcone petit nom="Ne plus attendre que ces champs soient renseignés" icone="fermer" onPress={() => c.poser(chemin, n.alors)} />}</p>
        <Condition n={n.alors.c === 'groupe' ? n.alors : n.alors} chemin={`${chemin}/alors`} relation={relation} />
      </div>
    );
  }
  if (n.c === 'lignes') {
    const dedans = relation ? `${relation}.${n.relation}` : n.relation;
    return (
      <div className="quand">
        <p className="phrase-de-regle"><Court label="Combien de lignes" valeur={n.mode} lecture={c.lecture} options={DES_LIGNES} changer={(mode) => c.poser(chemin, { ...n, mode })} /><b>{champDe(c.voc, objet, n.relation).label}</b> {n.mode === 'none' ? 'ne vérifie' : n.mode === 'all' ? 'vérifient' : 'vérifie'} :</p>
        <Groupe n={n.ou.c === 'groupe' ? n.ou : { c: 'groupe', mode: 'toutes', lignes: [n.ou] }} chemin={`${chemin}/ou`} relation={dedans} seul={n.ou.c === 'groupe' ? null : n.ou} />
      </div>
    );
  }
  const neg = n.c === 'non';
  const x = neg ? n.de : n;
  const ici = neg ? `${chemin}/de` : chemin;
  if (x.c === 'regle') return <div className="phrase-de-regle">La règle <Regle n={x} chemin={ici} relation={relation} /> <Court label="Vraie ou non" valeur={neg ? 'non' : 'oui'} options={VERITE} lecture={c.lecture} changer={(v) => c.poser(chemin, v === 'non' ? { c: 'non', de: x } : x)} /></div>;
  if (x.c === 'role') return <div className="phrase-de-regle">La personne connectée <Court label="A le rôle ou non" valeur={neg ? 'non' : 'oui'} lecture={c.lecture} options={[{ valeur: 'oui', libelle: 'a le rôle' }, { valeur: 'non', libelle: 'n\'a pas le rôle' }]} changer={(v) => c.poser(chemin, v === 'non' ? { c: 'non', de: x } : x)} /><Court label="Rôle" valeur={x.role} lecture={c.lecture} options={[...(c.voc.roles.some((r) => r.nom === x.role) ? [] : [{ valeur: x.role, libelle: x.role }]), ...c.voc.roles.map((r) => ({ valeur: r.nom, libelle: r.label }))]} changer={(role) => c.poser(ici, { ...x, role })} /></div>;
  if (x.c === 'oui') return <div className="phrase-de-regle">{neg && 'Ce n\'est pas le cas que '}<Valeur n={x.a} chemin={`${ici}/a`} relation={relation} titre="Champ" nature={{ famille: 'oui' }} />{x.a.v !== 'selon' && (neg ? '' : 'est oui')}</div>;
  if (neg) return <div className="quand"><p className="phrase-de-regle">Ce qui suit n'est pas vrai :</p><Condition n={x} chemin={ici} relation={relation} /></div>;
  if (n.c === 'vrai') return <Condition n={n.de} chemin={`${chemin}/de`} relation={relation} />;
  if (n.c === 'fixe') return <p className="phrase-de-regle">{n.valeur ? 'Toujours vrai' : 'Jamais vrai'}</p>;
  return <p className="phrase-de-regle"><span className="mot est-brut">Une condition écrite autrement</span> <small>Elle est gardée telle quelle ; retirez-la pour la remplacer.</small></p>;
}

function Regle({ n, chemin, relation }: { n: Noeud; chemin: string; relation: string | null }) {
  const c = useComposition();
  return <><b title={c.voc.regles.find((r) => r.ref === n.ref)?.description ?? undefined}>{mots({ ...n, v: 'regle' }, c.voc, null)}</b> <Parametres n={n} chemin={chemin} relation={relation} /></>;
}

/** Le premier membre d'une ligne : en changer revoit la comparaison et la valeur. */
function ValeurDeGauche({ n, chemin, relation, changer }: { n: Noeud; chemin: string; relation: string | null; changer: (n: Noeud) => void }) {
  const c = useComposition();
  if (!['champ', 'trou', 'today', 'now', 'reglage', 'currentUser'].includes(n.v)) return <Valeur n={n} chemin={chemin} relation={relation} titre="Ce qu'on compare" />;
  const mot = mots(n, c.voc, objetDuBloc(c.voc, c.voc.objet, relation));
  const vu = relation === null ? c.vus[chemin] : undefined;
  return <button type="button" className={`mot est-${n.v}`} disabled={c.lecture} aria-label={`Ce qu'on compare : ${mot}${vu?.texte ? `, vaut ${vu.texte}` : ''}`} onClick={() => c.choisir({ titre: 'Que comparer ?', actuel: n, relation, nature: null, premier: true, choisir: changer })}>{mot}{vu?.texte !== undefined && n.v !== 'trou' && <small>{vu.texte}</small>}</button>;
}

/** Plusieurs valeurs d'une liste : des cases à cocher, à la suite. */
function Plusieurs({ n, chemin, nature }: { n: Noeud; chemin: string; nature: AChoisir['nature'] }) {
  const c = useComposition();
  if (!nature?.valeurs || !n.valeurs.every((x: Noeud) => x.v === 'constante')) return <span className="mot">{mots(n, c.voc, null, nature)}</span>;
  const pris = new Set(n.valeurs.map((x: Noeud) => x.valeur));
  return <span className="plusieurs" role="group" aria-label="Valeurs admises">{nature.valeurs.map((x) => <button key={x.code} type="button" className="mot" aria-pressed={pris.has(x.code)} disabled={c.lecture} onClick={() => c.poser(chemin, { v: 'liste', valeurs: nature.valeurs!.filter((y) => (y.code === x.code ? !pris.has(y.code) : pris.has(y.code))).map((y) => ({ v: 'constante', valeur: y.code })) })}>{x.label}</button>)}</span>;
}

/** Vrai, faux, ou pas encore jugé, pour l'essai choisi. */
function Vu({ chemin, relation }: { chemin: string; relation: string | null }) {
  const { vus } = useComposition();
  if (relation !== null) return null;
  const v = vus[chemin]?.vrai;
  return <span className={`vu ${v === undefined ? 'est-attente' : v ? 'est-vrai' : 'est-faux'}`} role="img" aria-label={v === undefined ? 'pas encore jugée' : v ? 'vraie pour cet essai' : 'fausse pour cet essai'}>{v === undefined ? '–' : v ? '✓' : '✕'}</span>;
}

/** `seul` : la condition unique d'une liste, qu'une seconde ligne transforme en groupe. */
function Groupe({ n, chemin, relation, seul = null }: { n: Noeud; chemin: string; relation: string | null; seul?: Noeud }) {
  const c = useComposition();
  const objet = objetDuBloc(c.voc, c.voc.objet, relation)!;
  const [saisie, setSaisie] = useState(false);
  const listes = (c.voc.objets[objet]?.champs ?? []).filter((x) => x.plusieurs);
  const poser = (lignes: Noeud[]) => c.poser(chemin, { c: 'groupe', mode: n.mode, lignes });
  const ajouter = (l: Noeud) => poser([...n.lignes, l]);
  const nouvelle = () => c.choisir({ titre: 'Que comparer ?', actuel: TROU, relation, nature: null, premier: true, choisir: (a) => ajouter(changerLigne({ c: 'compare', op: '==', a: TROU, b: TROU }, { a }, c.voc, objet)) });
  const regles = c.voc.regles.filter((r) => ['condition', 'validation', 'filter'].includes(r.usage ?? ''));
  return (
    <div className="groupe-de-regle" role="group" aria-label={MODES[n.mode as keyof typeof MODES]}>
      {(n.lignes.length > 1 || n.mode === 'aucune') && <Court label="Combien de lignes doivent être vraies" valeur={n.mode} lecture={c.lecture} options={Object.entries(MODES).map(([valeur, libelle]) => ({ valeur, libelle }))} changer={(mode) => c.poser(chemin, { ...n, mode })} />}
      {n.lignes.length > 0 && <ol>{n.lignes.map((l: Noeud, i: number) => {
        const ici = seul ? chemin : `${chemin}/lignes/${i}`;
        return <li key={i} className="ligne-de-regle"><span className="et" aria-hidden="true">{i > 0 && (n.mode === 'toutes' ? 'et' : 'ou')}</span><div><Condition n={l} chemin={ici} relation={relation} /></div><Vu chemin={ici} relation={relation} />{!c.lecture && <BoutonIcone petit nom={`Retirer la ligne ${i + 1}`} icone="corbeille" onPress={() => poser(n.lignes.filter((_: Noeud, k: number) => k !== i))} />}</li>;
      })}</ol>}
      {!c.lecture && (
        <div className="ajouts">
          <Bouton petit variante="nu" icone="plus" onPress={nouvelle}>Une ligne</Bouton>
          <Bouton petit variante="nu" icone="plus" onPress={() => ajouter({ c: 'groupe', mode: n.mode === 'toutes' ? 'une' : 'toutes', lignes: [] })}>Un groupe</Bouton>
          {c.usage !== 'filter' && listes.map((x) => <Bouton key={x.nom} petit variante="nu" icone="plus" onPress={() => ajouter({ c: 'lignes', mode: 'some', relation: x.nom, ou: vierge('condition') })}>Les lignes de « {x.label} »</Bouton>)}
          {regles.length > 0 && relation === null && <select className="mot est-ajout" aria-label="Ajouter une règle déjà écrite" value="" onChange={(e) => { const r = regles.find((x) => x.ref === e.target.value); if (r) ajouter({ c: 'regle', ref: r.ref, avec: r.params.some((p) => p.requis) ? Object.fromEntries(r.params.filter((p) => p.requis).map((p) => [p.nom, TROU])) : null }); }}><option value="">+ Une règle…</option>{regles.map((r) => <option key={r.ref} value={r.ref}>{r.label}</option>)}</select>}
          {c.voc.roles.length > 0 && relation === null && <Bouton petit variante="nu" icone="plus" onPress={() => ajouter({ c: 'role', role: c.voc.roles[0].nom })}>Un rôle</Bouton>}
          <Bouton petit variante="nu" icone="crayon" onPress={() => setSaisie((x) => !x)} aria-expanded={saisie}>Écrire</Bouton>
        </div>
      )}
      {saisie && !c.lecture && <AuClavier objet={objet} ajouter={ajouter} />}
    </div>
  );
}

/** « fin est après début », tapé d'un trait : la ligne se range en blocs, ou dit ce qu'elle n'a pas compris. */
function AuClavier({ objet, ajouter }: { objet: string; ajouter: (l: Noeud) => void }) {
  const { voc } = useComposition();
  const [texte, setTexte] = useState('');
  const [erreur, setErreur] = useState<string | null>(null);
  const champs = voc.objets[objet]?.champs ?? [];
  const envoyer = () => { const r = lireLigne(texte, voc, objet) as { ligne?: Noeud; erreur?: string }; if (r.erreur) { setErreur(r.erreur); return; } ajouter(r.ligne); setTexte(''); setErreur(null); };
  const exemple = champs.find((x) => x.valeurs?.length);
  return (
    <div className="au-clavier">
      <input className="champ-controle" autoFocus aria-label="Écrire une ligne" aria-invalid={erreur ? true : undefined} aria-describedby="au-clavier-aide" value={texte} placeholder={exemple ? `${exemple.label} est ${exemple.valeurs![0].label}` : `${champs[0]?.label ?? 'Champ'} est renseigné`} onChange={(e) => { setTexte(e.target.value); setErreur(null); }} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); envoyer(); } }} />
      <Bouton petit onPress={envoyer}>Ajouter la ligne</Bouton>
      <p id="au-clavier-aide" className={erreur ? 'champ-erreur' : 'aide'} role={erreur ? 'alert' : undefined}>{erreur ?? 'Un champ, une comparaison, une valeur ou un autre champ. Entrée ajoute la ligne.'}</p>
    </div>
  );
}
