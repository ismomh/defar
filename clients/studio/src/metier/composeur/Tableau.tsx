// Tableau de décision : le premier cas qui convient l'emporte. Il s'écrit dans le modèle en conditions ordinaires
// (src/studio/tableau-decision.js) ; la page dit les cas oubliés et les lignes qui ne servent jamais.
import { useMemo } from 'react';
import { comparaisonsDe, natureDe, objetDuBloc, TROU, vierge } from '../../../../../src/studio/composeur-regle.js';
import { analyserTableau, rangUtile, selonDe } from '../../../../../src/studio/tableau-decision.js';
import { Bouton, BoutonIcone } from '../../atelier/base';
import { useComposition, type AChoisir, type Noeud } from './contexte';
import { Condition, Court, mots, Valeur } from './Blocs';

type Case = any;
interface T { colonnes: Noeud[]; lignes: { cases: (Case | null)[]; alors: Noeud }[]; sinon: Noeud | null }
type Nature = NonNullable<AChoisir['nature']>;
const OPS: Record<string, string> = { '==': '=', '<': 'moins de', '<=': 'jusqu\'à', '>': 'plus de', '>=': 'à partir de', entre: 'de … à' };

const valeurEnMots = (v: any, nature: Nature): string => (v === null ? 'vide' : nature.valeurs?.find((x) => x.code === v)?.label ?? (typeof v === 'boolean' ? (v ? 'oui' : 'non') : nature.famille === 'date' ? String(v).split('-').reverse().join('/') : String(v)));
const caseEnMots = (c: Case | null, nature: Nature): string => (!c ? '' : c.op === 'entre' ? `de ${valeurEnMots(c.min, nature)} à ${valeurEnMots(c.max, nature)}` : c.op === 'parmi' ? c.valeurs.map((v: any) => valeurEnMots(v, nature)).join(' ou ') : c.op === '==' ? (c.valeur === null ? 'vide' : valeurEnMots(c.valeur, nature)) : `${OPS[c.op]} ${valeurEnMots(c.valeur, nature)}`);

export function Tableau({ t, chemin, relation, nature }: { t: T; chemin: string; relation: string | null; nature: AChoisir['nature'] }) {
  const c = useComposition();
  const objet = objetDuBloc(c.voc, c.voc.objet, relation)!;
  const natures = t.colonnes.map((x) => natureDe(x, c.voc, objet) as Nature);
  const analyse = useMemo(() => (t.lignes.length && t.colonnes.length ? analyserTableau(t, c.voc, objet) : null), [t, c.voc, objet]);
  const gagne = relation === null ? t.lignes.findIndex((_, i) => c.vus[`${chemin}/cas/${i}/si`]?.vrai) : -1;
  const poser = (x: Partial<T>) => c.poser(chemin, selonDe({ ...t, ...x }));
  const surLigne = (i: number, x: Partial<T['lignes'][0]>) => poser({ lignes: t.lignes.map((l, k) => (k === i ? { ...l, ...x } : l)) });
  const surCase = (i: number, j: number, x: Case | null) => surLigne(i, { cases: t.lignes[i].cases.map((y, k) => (k === j ? x : y)) });
  const deplacer = (i: number, r: number) => { const lignes = [...t.lignes]; lignes.splice(r, 0, ...lignes.splice(i, 1)); poser({ lignes }); };
  // Un nouveau cas reprend le résultat du précédent : le plus souvent, un seul des deux change.
  const depart = (): Noeud => t.lignes.at(-1)?.alors ?? (nature?.valeurs ? { v: 'constante', valeur: nature.valeurs[0].code } : nature?.famille === 'oui' ? { v: 'constante', valeur: true } : nature?.famille === 'nombre' ? { v: 'constante', valeur: 0 } : TROU);
  const ajouterColonne = () => c.choisir({ titre: 'Selon quoi décider ?', actuel: TROU, relation, nature: null, premier: true, colonne: true, choisir: (x) => {
    if (t.colonnes.some((y) => JSON.stringify(y) === JSON.stringify(x))) return;
    poser({ colonnes: [...t.colonnes, x], lignes: t.lignes.length ? t.lignes.map((l) => ({ ...l, cases: [...l.cases, null] })) : [{ cases: [null], alors: depart() }] });
  } });
  const dire = (cases: (Case | null)[]) => cases.map((x, j) => (x ? `${mots(t.colonnes[j], c.voc, objet)} : ${caseEnMots(x, natures[j])}` : '')).filter(Boolean).join(', ') || 'tous les autres cas';
  return (
    <div className="tableau-decision">
      <div className="tableau-defile"><table>
        <caption className="sr">Tableau de décision, lu de haut en bas : le premier cas qui convient l'emporte</caption>
        <thead><tr>{t.colonnes.map((x, j) => <th key={j} scope="col"><span>{mots(x, c.voc, objet)}</span>{!c.lecture && <BoutonIcone petit nom={`Retirer la colonne ${mots(x, c.voc, objet)}`} icone="fermer" onPress={() => poser({ colonnes: t.colonnes.filter((_, k) => k !== j), lignes: t.lignes.map((l) => ({ ...l, cases: l.cases.filter((_, k) => k !== j) })) })} />}</th>)}
          {!c.lecture && <th><Bouton petit variante="nu" icone="plus" onPress={ajouterColonne}>Une colonne</Bouton></th>}<th scope="col">Alors</th><th><span className="sr">Gestes</span></th></tr></thead>
        <tbody>
          {t.lignes.map((l, i) => (
            <tr key={i} className={i === gagne ? 'est-gagnante' : analyse?.jamais.includes(i) ? 'est-inutile' : undefined} aria-current={i === gagne || undefined}>
              {l.cases.map((x, j) => <td key={j}><Cellule x={x} nature={natures[j]} nom={`${mots(t.colonnes[j], c.voc, objet)}, cas ${i + 1}`} changer={(y) => surCase(i, j, y)} /></td>)}
              {!c.lecture && <td />}
              <td><Valeur n={l.alors} chemin={`${chemin}/cas/${i}/alors`} relation={relation} titre={`Résultat, cas ${i + 1}`} nature={nature} avecValeur={false} /></td>
              <td className="gestes-de-cas">{!c.lecture && <><BoutonIcone petit nom={`Monter le cas ${i + 1}`} icone="haut" isDisabled={i === 0} onPress={() => deplacer(i, i - 1)} /><BoutonIcone petit nom={`Retirer le cas ${i + 1}`} icone="corbeille" onPress={() => poser({ lignes: t.lignes.filter((_, k) => k !== i) })} /></>}</td>
            </tr>
          ))}
          {t.lignes.length > 0 && <tr className={gagne < 0 && relation === null && c.vus[chemin] ? 'est-gagnante' : undefined}><th scope="row" colSpan={t.colonnes.length + (c.lecture ? 0 : 1)}>Sinon</th><td>{t.sinon && t.sinon.v !== 'trou' && !(t.sinon.v === 'constante' && t.sinon.valeur === null) ? <Valeur n={t.sinon} chemin={`${chemin}/sinon`} relation={relation} titre="Résultat pour les autres cas" nature={nature} avecValeur={false} /> : <button type="button" className="mot est-trou" disabled={c.lecture} onClick={() => c.choisir({ titre: 'Résultat pour les autres cas', actuel: TROU, relation, nature, choisir: (sinon) => poser({ sinon }) })}>Rien</button>}</td><td>{!c.lecture && t.sinon?.v === 'constante' && t.sinon.valeur !== null && <BoutonIcone petit nom="Ne rien donner aux autres cas" icone="fermer" onPress={() => poser({ sinon: { v: 'constante', valeur: null } })} />}</td></tr>}
        </tbody>
      </table></div>
      {!t.colonnes.length && <p className="aide">Choisissez d'abord selon quoi décider : ajoutez une colonne.</p>}
      {!c.lecture && t.colonnes.length > 0 && <Bouton petit variante="nu" icone="plus" onPress={() => poser({ lignes: [...t.lignes, { cases: t.colonnes.map(() => null), alors: depart() }] })}>Un cas</Bouton>}
      {analyse && (
        <ul className="signaux" aria-label="Relecture du tableau">
          {analyse.trous.map((x: { cases: (Case | null)[] }, k: number) => <li key={`t${k}`} className="est-attention">Aucun cas ne répond pour {dire(x.cases)}. {!c.lecture && <button type="button" className="lien-bouton" onClick={() => poser({ lignes: [...t.lignes, { cases: x.cases, alors: depart() }] })}>Ajouter ce cas</button>}</li>)}
          {analyse.reste && <li className="est-attention">D'autres cas n'ont pas de réponse. Remplissez « Sinon » pour y répondre d'un coup.</li>}
          {analyse.jamais.map((i: number) => { const r = rangUtile(t, i, c.voc, objet); return <li key={`j${i}`} className="est-attention">Le cas {i + 1} ne sert jamais : un cas au-dessus prend tous les siens. {r !== null && !c.lecture && <button type="button" className="lien-bouton" onClick={() => deplacer(i, r)}>Le monter en {r + 1}</button>}</li>; })}
          {!analyse.trop && !analyse.trous.length && !analyse.jamais.length && <li className="est-bon">Tous les cas ont une réponse, et chaque ligne sert.</li>}
          {analyse.trop && <li>Ce tableau est trop grand pour être relu d'office : essayez-le sur vos exemples.</li>}
        </ul>
      )}
    </div>
  );
}

/** Une case : vide, elle accepte tout. */
function Cellule({ x, nature, nom, changer }: { x: Case | null; nature: Nature; nom: string; changer: (x: Case | null) => void }) {
  const { lecture } = useComposition();
  if (lecture) return <>{caseEnMots(x, nature) || '–'}</>;
  if (nature.valeurs || nature.famille === 'oui') {
    const options = nature.valeurs?.map((v) => ({ valeur: v.code as any, libelle: v.label })) ?? [{ valeur: true as any, libelle: 'oui' }, { valeur: false as any, libelle: 'non' }];
    const cle = !x ? '' : x.op === '==' ? JSON.stringify(x.valeur) : '@plusieurs';
    return (
      <div className="cellule">
        <Court label={nom} valeur={cle} options={[{ valeur: '', libelle: 'Tous' }, ...options.map((o) => ({ valeur: JSON.stringify(o.valeur), libelle: o.libelle })), ...(x?.op === '==' && x.valeur === null ? [{ valeur: 'null', libelle: 'vide' }] : []), ...(nature.valeurs ? [{ valeur: '@plusieurs', libelle: 'Plusieurs…' }] : [])]} changer={(v) => changer(v === '' ? null : v === '@plusieurs' ? { op: 'parmi', valeurs: x?.op === '==' && x.valeur !== null ? [x.valeur] : [options[0].valeur] } : { op: '==', valeur: JSON.parse(v) })} />
        {x?.op === 'parmi' && <span className="plusieurs" role="group" aria-label={nom}>{options.map((o) => <button key={String(o.valeur)} type="button" className="mot" aria-pressed={x.valeurs.includes(o.valeur)} onClick={() => { const suite = options.map((y) => y.valeur).filter((v) => (v === o.valeur ? !x.valeurs.includes(v) : x.valeurs.includes(v))); changer(suite.length ? { op: 'parmi', valeurs: suite } : null); }}>{o.libelle}</button>)}</span>}
      </div>
    );
  }
  const ordonnee = comparaisonsDe(nature.famille).some((o: { valeur: string }) => o.valeur === 'entre');
  const type = nature.famille === 'nombre' ? 'number' : nature.famille === 'date' ? 'date' : 'text';
  const neuf = nature.famille === 'nombre' ? 0 : nature.famille === 'date' ? new Date().toISOString().slice(0, 10) : 'Texte';
  const lire = (t: string) => (type === 'number' ? (t === '' || !Number.isFinite(Number(t)) ? null : Number(t)) : t || null);
  const champ = (cle: 'valeur' | 'min' | 'max', libelle: string) => <input className="mot" type={type} step="any" aria-label={`${nom}, ${libelle}`} value={x[cle] ?? ''} onChange={(e) => { const v = lire(e.target.value); if (v !== null) changer({ ...x, [cle]: v }); }} />;
  return (
    <div className="cellule">
      <Court label={nom} valeur={x?.op ?? ''} options={[{ valeur: '', libelle: 'Tous' }, ...Object.entries(OPS).filter(([o]) => ordonnee || o === '==').map(([valeur, libelle]) => ({ valeur, libelle }))]} changer={(op) => { const v = x?.valeur ?? x?.min ?? neuf; changer(op === '' ? null : op === 'entre' ? { op, min: v, max: x?.max ?? v } : { op, valeur: v }); }} />
      {x && (x.op === 'entre' ? <>{champ('min', 'de')} à {champ('max', 'à')}</> : x.valeur !== null && champ('valeur', 'valeur'))}
    </div>
  );
}

/** Des cas que des cases ne savent pas dire : « si… alors… », l'un après l'autre. */
export function Selon({ n, chemin, relation, nature }: { n: Noeud; chemin: string; relation: string | null; nature: AChoisir['nature'] }) {
  const c = useComposition();
  return (
    <div className="selon">
      {n.cas.map((x: Noeud, i: number) => (
        <section key={i} aria-label={`Cas ${i + 1}`}>
          <p className="phrase-de-regle"><b>{i ? 'Sinon, si' : 'Si'}</b>{!c.lecture && n.cas.length > 1 && <BoutonIcone petit nom={`Retirer le cas ${i + 1}`} icone="corbeille" onPress={() => c.poser(chemin, { ...n, cas: n.cas.filter((_: Noeud, k: number) => k !== i) })} />}</p>
          <Condition n={x.si} chemin={`${chemin}/cas/${i}/si`} relation={relation} />
          <p className="phrase-de-regle"><b>alors</b> <Valeur n={x.alors} chemin={`${chemin}/cas/${i}/alors`} relation={relation} titre={`Résultat, cas ${i + 1}`} nature={nature} avecValeur={false} /></p>
        </section>
      ))}
      <p className="phrase-de-regle"><b>Sinon</b> <Valeur n={n.sinon ?? { v: 'constante', valeur: null }} chemin={`${chemin}/sinon`} relation={relation} titre="Résultat pour les autres cas" nature={nature} avecValeur={false} /></p>
      {!c.lecture && <Bouton petit variante="nu" icone="plus" onPress={() => c.poser(chemin, { ...n, cas: [...n.cas, { si: vierge('condition'), alors: TROU }] })}>Un cas</Bouton>}
    </div>
  );
}
