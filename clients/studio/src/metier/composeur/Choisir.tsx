// « Que comparer ? », « Valeur comparée » : ce qu'une étiquette peut porter, réduit à ce qui a un sens à cette place.
import { useState } from 'react';
import { champDe, cheminsLisibles, familleDe, natureDe, nomCourt, objetDuBloc, objetIci, TROU, vierge } from '../../../../../src/studio/composeur-regle.js';
import { sansAccents } from '../../atelier/base';
import { Fenetre } from '../../atelier/saisie';
import { AUTRE_FICHE } from './Blocs';
import { useComposition, type AChoisir, type Champ, type Noeud } from './contexte';

const DEPARTS: Record<string, any> = { nombre: 0, date: null, oui: true, texte: null, heure: '08:00' };
const NOMBRE = 'nombre';

interface Choix { cle: string; label: string; detail?: string; n: Noeud }

export function Choisir({ c: demande, fermer }: { c: AChoisir; fermer: () => void }) {
  const c = useComposition();
  const { voc } = c;
  const [cherche, setCherche] = useState('');
  const objet = objetDuBloc(voc, voc.objet, demande.relation)!;
  const ici = objetIci(voc, voc.objet, demande.relation);
  const { nature, premier, actuel } = demande;
  const famille = nature?.famille ?? null;
  const filtre = c.usage === 'filter';
  const convient = (n: Noeud) => {
    if (!famille) return true;
    const x = natureDe(n, voc, objet, ici) as { famille: string | null; valeurs?: Champ['valeurs']; cible?: string };
    if (famille === 'date' && x.famille === 'instant' && !nature!.cible) return !premier && nature!.valeurs === undefined && actuel?.v !== 'constante';
    return x.famille === famille && (famille !== 'objet' || !nature!.cible || x.cible === nature!.cible) && (famille !== 'liste' || JSON.stringify(x.valeurs) === JSON.stringify(nature!.valeurs));
  };
  const champs: Choix[] = (cheminsLisibles(voc, objet, { plusieurs: Boolean(premier) && !demande.colonne && !filtre }) as { chemin: string; label: string; champ: Champ }[])
    .map((x) => ({ cle: `c:${x.chemin}`, label: x.label, detail: x.champ.plusieurs ? 'plusieurs lignes' : x.champ.calcule ? 'calculé' : undefined, n: { v: 'champ', chemin: x.chemin } })).filter((x) => convient(x.n) && !(demande.colonne && familleDe(champDe(voc, objet, (x.n as { chemin: string }).chemin).type) === 'fichier'));
  const fixes: Choix[] = [];
  if (!premier) {
    const v = nature?.valeurs?.[0]?.code ?? (famille === 'date' ? new Date().toISOString().slice(0, 10) : famille ? DEPARTS[famille] ?? null : null);
    if (nature?.valeurs || v !== null) fixes.push({ cle: 'fixe', label: 'Une valeur fixe', detail: 'à taper ou à choisir ensuite', n: { v: 'constante', valeur: v } });
    if (famille === 'texte' || !famille) fixes.push({ cle: 'texte', label: 'Un texte fixe', n: { v: 'constante', valeur: 'Texte' } });
    if (!famille) fixes.push({ cle: 'nombre', label: 'Un nombre fixe', n: { v: 'constante', valeur: 0 } });
    if (c.resultat && !nature?.valeurs && actuel?.v !== 'constante') fixes.push({ cle: 'rien', label: 'Rien', detail: 'la valeur reste vide', n: { v: 'constante', valeur: null } });
  }
  if (!famille || famille === 'date' || famille === 'instant') fixes.push(...[{ cle: 'today', label: 'Aujourd\'hui', n: { v: 'today' } }, { cle: 'now', label: 'Maintenant', n: { v: 'now' } }].filter((x) => !famille || (famille === 'date') === (x.cle === 'today')));
  if ((!famille || famille === 'objet') && voc.personnes && (!nature?.cible || nature.cible === voc.personnes)) fixes.push({ cle: 'moi', label: 'La personne connectée', n: { v: 'currentUser' } });
  // Dans la condition d'une mesure, ce qu'on lit sur la fiche jugée.
  const jugee: Choix[] = !ici ? [] : [{ cle: 'i:id', label: `La fiche jugée (${voc.objets[ici]?.label ?? ''})`, n: { v: 'ici', chemin: 'id' } }, ...(cheminsLisibles(voc, ici) as { chemin: string; label: string }[]).map((x) => ({ cle: `i:${x.chemin}`, label: `${x.label} de la fiche jugée`, n: { v: 'ici', chemin: x.chemin } }))].filter((x) => convient(x.n));
  const reglages: Choix[] = voc.reglages.filter((r) => !famille || familleDe(r.type) === famille).map((r) => ({ cle: `r:${r.nom}`, label: r.label, detail: 'paramètre', n: { v: 'reglage', nom: r.nom } }));
  // Calculs : un nombre, ou ce que donnent des lignes liées. Un filtre se joue dans la base, qui ne les connaît pas.
  const calculs: Choix[] = [];
  const debutDe = (op: string, unite: string) => ({ v: 'date', op, unite, de: actuel && ['date', 'instant'].includes(String(natureDe(actuel, voc, objet, ici).famille)) && actuel.v !== 'date' && !filtre ? actuel : { v: 'today' } });
  if (!famille || famille === 'date') calculs.push(...[['startOf', 'month', 'Le premier jour d\'un mois'], ['endOf', 'month', 'Le dernier jour d\'un mois'], ['startOf', 'year', 'Le premier jour d\'une année'], ['endOf', 'year', 'Le dernier jour d\'une année']].map(([op, unite, label]) => ({ cle: `${op}:${unite}`, label: label!, detail: 'celui d\'une date, ou d\'aujourd\'hui', n: debutDe(op!, unite!) })));
  const dates = (cheminsLisibles(voc, objet, { profondeur: 1 }) as { chemin: string; champ: Champ }[]).filter((x) => ['date', 'datetime'].includes(x.champ.type ?? '')).map((x) => ({ v: 'champ', chemin: x.chemin }));
  // Le seul calcul que la base sait faire dans un filtre : des jours entre deux dates, le plus souvent jusqu'à aujourd'hui.
  if (filtre && (!famille || famille === NOMBRE) && !demande.jours) calculs.push({ cle: 'jours', label: 'Le nombre de jours entre deux dates', detail: 'depuis une date, ou jusqu\'à elle', n: { v: 'ecart', op: 'daysBetween', de: dates[0] ?? TROU, a: { v: 'today' } } });
  if (!filtre) {
    const garde = actuel && actuel.v !== 'trou' && natureDe(actuel, voc, objet).famille === NOMBRE ? actuel : TROU;
    if (!famille || famille === NOMBRE) {
      calculs.push({ cle: 'mois', label: 'Le mois d\'une date', detail: 'de 1 à 12', n: debutDe('datePart', 'month') }, { cle: 'annee', label: 'L\'année d\'une date', n: debutDe('datePart', 'year') });
      calculs.push({ cle: 'calcul', label: garde.v === 'trou' ? 'Un calcul' : 'Ajouter un calcul à cette valeur', detail: 'plus, moins, fois, divisé par', n: { v: 'calcul', op: '+', termes: [garde, TROU] } });
      calculs.push({ cle: 'jours', label: 'Le nombre de jours entre deux dates', n: { v: 'ecart', op: 'daysBetween', de: dates[0] ?? TROU, a: dates[1] ?? { v: 'today' } } });
      calculs.push({ cle: 'ouvres', label: 'Le nombre de jours ouvrés entre deux dates', detail: 'du lundi au vendredi, les deux jours compris', n: { v: 'ecart', op: 'workingDays', de: dates[0] ?? TROU, a: dates[1] ?? { v: 'today' } } });
      const instants = dates.filter((x) => champDe(voc, objet, x.chemin).type === 'datetime');
      if (instants.length) calculs.push({ cle: 'heures', label: 'Le nombre d\'heures entre deux moments', n: { v: 'ecart', op: 'hoursBetween', de: instants[0], a: instants[1] ?? { v: 'now' } } });
    }
    for (const l of (voc.objets[objet]?.champs ?? []).filter((x) => x.plusieurs)) {
      const resume = (mode: string, champ: string | null) => ({ v: 'resume', mode, champ, relation: l.nom, ou: null });
      if (!famille || famille === NOMBRE) calculs.push({ cle: `n:${l.nom}`, label: `Le nombre de lignes de « ${l.label} »`, n: resume('nombre', null) });
      for (const x of voc.objets[l.cible ?? '']?.champs ?? []) {
        const f = familleDe(x.type);
        if (famille && f !== famille) continue;
        if (f === NOMBRE) calculs.push({ cle: `s:${l.nom}.${x.nom}`, label: `La somme de « ${x.label} » des lignes de « ${l.label} »`, n: resume('somme', x.nom) });
        if (f === NOMBRE || f === 'date' || f === 'instant') calculs.push(...(['min', 'max'] as const).map((m) => ({ cle: `${m}:${l.nom}.${x.nom}`, label: `${m === 'min' ? 'Le plus petit' : 'Le plus grand'} « ${x.label} » des lignes de « ${l.label} »`, n: resume(m, x.nom) })));
      }
    }
    if (famille === 'texte' || !famille) calculs.push({ cle: 'normalise', label: 'Un texte, sans tenir compte des majuscules ni des accents', n: { v: 'normalise', de: actuel && actuel.v !== 'trou' && natureDe(actuel, voc, objet, ici).famille === 'texte' ? actuel : TROU } });
    if (!premier) {
      calculs.push({ cle: 'tableau', label: 'Un tableau de décision', detail: 'le premier cas qui convient l\'emporte', n: { v: 'selon', cas: [], sinon: { v: 'constante', valeur: null }, colonnes: [] } });
      calculs.push({ cle: 'selon', label: 'Une valeur si une condition est vraie, une autre sinon', n: { v: 'selon', cas: [{ si: { ...vierge('condition'), mode: 'une' }, alors: actuel ?? TROU }], sinon: TROU } });
      if (famille === 'texte' || !famille) calculs.push({ cle: 'cat', label: 'Un texte fait de plusieurs morceaux', n: { v: 'texte', morceaux: [actuel && actuel.v !== 'trou' ? actuel : TROU, TROU] } });
    }
  }
  const regles: Choix[] = premier ? [] : voc.regles.filter((r) => (c.usage === 'approver' ? r.usage === 'approver' : r.usage === 'computation')).map((r) => ({ cle: `g:${r.ref}`, label: r.label, detail: r.description ?? undefined, n: { v: 'regle', ref: r.ref, avec: r.params.length ? Object.fromEntries(r.params.filter((p) => p.requis).map((p) => [p.nom, TROU])) : null } }));
  // Autres fiches : compter, additionner… Une mesure n'en contient pas une autre. Les fiches de l'objet jugé excluent
  // d'office celle qu'on juge, sauf à retirer la ligne.
  const mesures: Choix[] = [];
  if (!filtre && !ici) {
    for (const ref of [...(voc.mesurables ?? [])].sort((x, y) => Number(y === voc.objet) - Number(x === voc.objet))) {
      const o = voc.objets[ref]!;
      const mesure = (mode: string, champ: string | null) => ({ v: 'autres', mode, champ, objet: nomCourt(voc, ref), filtre: ref === objet ? { c: 'groupe', mode: 'toutes', lignes: [AUTRE_FICHE] } : null });
      const nom = ref === objet ? `autres ${o.pluriel.toLowerCase()}` : o.pluriel.toLowerCase();
      if (demande.jours) { for (const x of o.champs.filter((y) => y.type === 'date')) mesures.push({ cle: `l:${ref}.${x.nom}`, label: `« ${x.label} » des ${o.pluriel.toLowerCase()}`, n: { ...mesure('list', x.nom), filtre: null } }); continue; }
      if (!famille || famille === NOMBRE) mesures.push({ cle: `m:${ref}`, label: `Le nombre d${/^[aeiouyéèêh]/i.test(nom) ? '\'' : 'e '}${nom}`, n: mesure('count', null) });
      for (const x of o.champs) {
        const f = familleDe(x.type);
        if ((famille && f !== famille) || x.plusieurs) continue;
        if (f === NOMBRE) mesures.push({ cle: `ms:${ref}.${x.nom}`, label: `La somme de « ${x.label} » des ${nom}`, n: mesure('sum', x.nom) });
        if (f === NOMBRE || f === 'date' || f === 'instant') mesures.push(...(['min', 'max'] as const).map((m) => ({ cle: `m${m}:${ref}.${x.nom}`, label: `${m === 'min' ? 'Le plus petit' : 'Le plus grand'} « ${x.label} » des ${nom}`, n: mesure(m, x.nom) })));
      }
    }
  }
  const sections: [string, Choix[]][] = demande.jours ? [['Dates du projet', mesures]] : [['Champs', champs], ['La fiche jugée', jugee], ['Autres valeurs', fixes], ['Règles', regles], ['Paramètres de l\'application', reglages], ['Calculs', calculs], ['Toutes les fiches d\'un objet', mesures]];
  const groupes = sections.map(([titre, l]) => [titre, l.filter((x) => sansAccents(x.label).includes(sansAccents(cherche)))] as const).filter(([, l]) => l.length);
  const total = sections.reduce((n, [, l]) => n + l.length, 0);
  return (
    <Fenetre titre={demande.titre} fermer={fermer}>
      <div className="choisir">
        {total > 8 && <input className="champ-controle" autoFocus aria-label="Chercher" placeholder="Chercher un champ, un calcul…" value={cherche} onChange={(e) => setCherche(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && groupes[0]?.[1][0]) { e.preventDefault(); demande.choisir(groupes[0][1][0].n); fermer(); } }} />}
        {groupes.map(([titre, l]) => <section key={titre} aria-label={titre}><h3>{titre}</h3><ul>{l.map((x) => <li key={x.cle}><button type="button" onClick={() => { demande.choisir(x.n); fermer(); }}>{x.label}{x.detail && <small>{x.detail}</small>}</button></li>)}</ul></section>)}
        {!groupes.length && <p className="aide">{cherche ? 'Rien ne correspond.' : demande.jours ? 'Aucun objet du projet ne porte de date : créez d\'abord un objet « Jours fériés », avec une date.' : 'Aucun champ ne convient à cette place.'}</p>}
      </div>
    </Fenetre>
  );
}
