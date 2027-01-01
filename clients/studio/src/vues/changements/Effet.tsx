// L'effet d'un changement, le même pour une proposition et pour un brouillon entier : les écrans tels qu'une personne les
// verra, les schémas marqués, puis le détail de chaque élément. Tout est calculé par le serveur sur les choix faits.
import { useQuery } from '@tanstack/react-query';
import { useMemo, useState, type ReactNode } from 'react';
import { horlogeEnClair, listeBornee, majuscule, phraseMasques, phraseVoientAussi } from '../../../../../src/studio/interface.js';
import { appeler } from '../../api/client';
import { Alerte, Marque, pluriel, Replie, Segmente, Silhouette, Tableau, Vide, type Colonne } from '../../atelier/base';
import { ChampChoix } from '../../atelier/champs';
import { cibleDuTrait, ciblesDuDessin, poserLesNotes } from '../../metier/annotations';
import { dessinDesObjetsChange, dessinDuCycleChange, type Lecture } from '../../metier/revue';
import { DetailPersonne } from '../../metier/Personne';
import { Rendu } from '../../metier/Rendu';
import { Schema } from '../../schema';
import { Conditions, Historique } from '../ecrans/Apercu';
import { libellePersonne } from '../ecrans/commun';
import { MarqueNature } from './commun';
import { Notes, type Annotable } from './Notes';

/** Ce que l'effet décrit : une proposition et ses lignes gardées, ou le brouillon ouvert. */
export interface Source { cle: readonly unknown[]; base: string; indices?: string; /** Rien à montrer : tout est écarté. */ vide?: boolean }
const adresse = (s: Source, quoi: string, plus: Record<string, string> = {}) => `${s.base}/${quoi}?${new URLSearchParams({ ...(s.indices !== undefined ? { indices: s.indices } : {}), ...plus })}`;
const requete = (s: Source, quoi: string, plus: Record<string, string> = {}) => ({ queryKey: [...s.cle, quoi, s.indices ?? '', plus], queryFn: () => appeler<any>('GET', adresse(s, quoi, plus)), placeholderData: (avant: any) => avant });
export const useVues = (s: Source) => useQuery(requete(s, 'vues'));
export const useApercuChangement = (s: Source, persona: string | null, enabled: boolean, avant = false) => useQuery({ ...requete(s, 'apercu', { ...(persona ? { persona } : {}), ...(avant ? { moment: 'avant' } : {}) }), enabled });

// ---- À l'écran ---------------------------------------------------------------------------------------------------

const NATURES: Record<string, ['ajoute' | 'modifie' | 'neutre', string]> = { ajout: ['ajoute', 'Nouvel écran'], modification: ['modifie', 'Écran modifié'], indirect: ['neutre', 'Touché indirectement'] };
const natureDe = (n: string) => NATURES[n] ?? NATURES.indirect!;

function Ecran({ e, a, qui, vues, source, titre = true }: { e: any; a: any; qui: string; vues: any; source: Source; titre?: boolean }) {
  const composants: any[] = (vues?.ecrans ?? []).find((x: any) => `${x.module}:${x.ecran}` === e.ref)?.composants ?? [];
  const masques = phraseMasques(e.masques);
  const nature = natureDe(e.nature);
  const proposition = source.indices !== undefined ? { proposition: String(source.cle[1]), indices: source.indices } : undefined;
  return (
    <section className="effet-ecran" aria-label={`Écran « ${e.titre} »`}>
      {titre && <h3>{e.titre} <Marque ton={nature[0]}>{nature[1]}</Marque></h3>}
      {composants.length > 0 && <ul className="lignes">{composants.map((c, i) => <li key={i}><MarqueNature nature={c.nature} /> {c.resume}</li>)}</ul>}
      {e.neMontrePas && <p className="aide">{qui} ne voit pas l'élément touché : il est dans des composants réservés à d'autres rôles.</p>}
      <Rendu html={e.rendu} titre={e.titre} />
      <Conditions conditions={e.conditions} />
      {masques && <p className="aide">{masques}.</p>}
      {e.sansEnregistrement && <p className="aide">Pour {qui}, le jeu d'essai n'a aucune ligne ici : la fiche, et ce qui y change, n'apparaît pas. Essayez une autre personne, ou lisez le détail.</p>}
      {e.historique && <Historique h={e.historique} persona={a.persona} qui={qui} source={proposition} />}
    </section>
  );
}

/** Un écran touché indirectement n'est dessiné que déplié : un champ très employé en touche des dizaines. */
function Indirect({ e, ...p }: { e: any; a: any; qui: string; vues: any; source: Source }) {
  const [ouvert, setOuvert] = useState(false);
  return (
    <div onToggle={(ev) => { ev.stopPropagation(); setOuvert((ev.target as HTMLDetailsElement).open); }}>
      <Replie titre={e.titre} niveau={4} resume={[...e.causes, e.neMontrePas && 'ne montre pas l\'élément touché à cette personne', e.rendu === undefined && 'pas de page à montrer'].filter(Boolean).join(' · ')}>
        {ouvert && (e.rendu === undefined ? <p className="aide">{majuscule(e.raison ?? 'pas de page à montrer')}.</p> : <Ecran e={e} titre={false} {...p} />)}
      </Replie>
    </div>
  );
}

export function EffetEcrans({ source, vues, persona, choisirPersonne }: { source: Source; vues: any; persona: string | null; choisirPersonne: (id: string) => void }) {
  // Avant et après, pour une proposition : la relecture d'un brouillon n'a que l'après.
  const compare = source.indices !== undefined;
  const [moment, setMoment] = useState<'avant' | 'apres'>('apres');
  const { data: a, error, isPending, isFetching } = useApercuChangement(source, persona, !source.vide, moment === 'avant');
  if (source.vide) return <Vide titre="Vous écartez tous les changements"><p>Gardez au moins une ligne pour voir ce qu'elle change.</p></Vide>;
  if (error) return <Alerte ton="erreur" titre="Les écrans ne peuvent pas être montrés"><p>{(error as Error).message}</p></Alerte>;
  if (isPending || !a) return <Silhouette annonce="Les écrans se préparent avec le jeu d'essai…" />;
  const choixDuMoment = compare && <Segmente label="Moment, à l'écran" valeur={moment} changer={setMoment} options={[{ valeur: 'avant', libelle: 'Avant' }, { valeur: 'apres', libelle: 'Après' }]} />;
  if (moment === 'avant' && (a.indisponible || !a.touches)) return <>{choixDuMoment}<Vide titre="Rien à montrer avant ce changement"><p>Les écrans qu'il touche n'existaient pas encore.</p></Vide></>;
  if (a.indisponible) return <Alerte ton="attention" titre="Pas d'aperçu avec le jeu d'essai"><p>{majuscule(a.indisponible)}. Les schémas et le détail restent lisibles.</p></Alerte>;
  if (!a.touches) return <Vide titre="Aucun écran touché"><p>Ce changement ne modifie aucun écran, ni aucun élément qu'un écran affiche.</p></Vide>;
  const personne = a.personas.find((p: any) => p.id === a.persona);
  const qui = personne?.label ?? a.persona ?? '';
  const commun = { a, qui, vues: moment === 'avant' ? null : vues, source };
  return (
    <div className="apercu" aria-busy={isFetching || undefined}>
      {choixDuMoment}
      <ChampChoix label="Vu par" valeur={a.persona} options={a.personas.map((p: any) => ({ valeur: p.id, libelle: libellePersonne(p), detail: p.visibles ? pluriel(p.visibles, 'écran touché', 'écrans touchés') : 'Ne voit aucun écran touché' }))} changer={choisirPersonne} />
      <DetailPersonne p={a.personne} />
      <p className="aide">{a.vus ? `${qui} voit ${pluriel(a.vus, 'écran touché', 'écrans touchés')} sur ${a.touches}.` : `${qui} ne voit aucun des ${a.touches} écrans touchés : choisissez une autre personne.`}{a.caches?.length ? ` Ses droits ne lui ouvrent pas : ${listeBornee(a.caches, 8)}.` : ''}</p>
      {a.ecrans.map((e: any) => <Ecran key={e.ref} e={e} {...commun} />)}
      {a.nonMontres?.length > 0 && <ul className="lignes">{a.nonMontres.map((e: any) => <li key={e.ref}><strong>{e.titre}</strong> <Marque ton={natureDe(e.nature)[0]}>{natureDe(e.nature)[1]}</Marque> <small>{qui} y a accès, sans page à lui montrer : {e.raison}.{e.autres?.length ? ` ${phraseVoientAussi(e)}` : ''}</small></li>)}</ul>}
      {a.indirects?.length > 0 && (
        <section className="effet-indirects"><h3>Touchés indirectement</h3>
          {a.indirects.map((g: any) => <Replie key={g.cause} titre={g.texte} niveau={4}>{g.ecrans.map((e: any) => <Indirect key={e.ref} e={e} {...commun} />)}</Replie>)}</section>
      )}
      <p className="aide">Rempli avec le jeu d'essai{a.horloge ? `, au ${horlogeEnClair(a.horloge)}` : ''}. L'application aura son propre habillage.</p>
    </div>
  );
}

// ---- Schémas ------------------------------------------------------------------------------------------------------

const BLOCS_AU_PLUS = 40;
interface Sujet { cle: string; libelle: string; objets?: any[]; cycle?: any }
/** Un schéma par module pour les objets, un par cycle de vie touché. */
export function sujetsDesSchemas(v: any): Sujet[] {
  const modules = [...new Set((v?.entites ?? []).map((e: any) => e.module))] as string[];
  return [
    ...(v?.workflows ?? []).map((w: any): Sujet => ({ cle: `cycle:${w.fichier}`, libelle: w.label, cycle: w })),
    ...modules.map((m): Sujet => { const objets = v.entites.filter((e: any) => e.module === m); return { cle: `objets:${m}`, libelle: modules.length > 1 ? `Objets de ${objets[0].moduleLabel ?? m}` : 'Objets', objets }; }),
  ];
}

export function EffetSchemas({ vues, cle, annotable }: { vues: any; cle: string; annotable: Annotable }) {
  const sujets = useMemo(() => sujetsDesSchemas(vues), [vues]);
  const [choisi, setChoisi] = useState<string | null>(null);
  const [lecture, setLecture] = useState<Lecture>('ensemble');
  const [actif, setActif] = useState<string | null>(null);
  const s = sujets.find((x) => x.cle === choisi) ?? sujets[0];
  const d = useMemo(() => (!s ? null : poserLesNotes(s.cycle ? dessinDuCycleChange(s.cycle, lecture) : dessinDesObjetsChange(s.objets!, lecture), annotable.notes.filter((n) => n.schema === s.cle))), [s, lecture, annotable.notes]);
  // Une note dont le schéma ne change plus (ligne écartée, proposition recalculée) reste lisible, et se retire.
  const perdues = [...new Set(annotable.notes.map((n) => n.schema))].filter((x) => !sujets.some((y) => y.cle === x));
  const ailleurs = perdues.map((x) => <Notes key={x} a={annotable} schema={x} titre={annotable.notes.find((n) => n.schema === x)!.titre} cibles={[]} actif={null} choisir={() => undefined} perdu />);
  if (!s || !d) return <><Vide titre="Aucun schéma ne change"><p>Ni les objets, ni les cycles de vie ne sont touchés.</p></Vide>{ailleurs}</>;
  const trop = d.noeuds.length > BLOCS_AU_PLUS;
  return (
    <div className="effet-schemas">
      <div className="filtres">
        {sujets.length > 1 && <ChampChoix label="Schéma" valeur={s.cle} options={sujets.map((x) => ({ valeur: x.cle, libelle: x.libelle }))} changer={(c) => { setChoisi(c); setActif(null); }} />}
        <Segmente label="Moment" valeur={lecture} changer={setLecture} options={[{ valeur: 'ensemble', libelle: 'Ce qui change' }, { valeur: 'avant', libelle: 'Avant' }, { valeur: 'apres', libelle: 'Après' }]} />
      </div>
      {trop ? <Vide titre="Trop d'objets changent pour un seul schéma"><p>{pluriel(d.noeuds.length, 'objet')} sont touchés : lisez-les dans l'onglet « Détail ».</p></Vide>
        : !d.noeuds.length ? <Vide titre={lecture === 'avant' ? 'Rien n\'existait avant ce changement' : 'Il n\'en reste rien après ce changement'} />
          : (
            <Schema key={`${s.cle}:${lecture}`} nom={`${s.libelle}, ${{ ensemble: 'ce qui change', avant: 'avant', apres: 'après' }[lecture]}`} cle={`${cle}:${s.cle}:${lecture}`} noeuds={d.noeuds} liens={d.liens} actif={actif} ouvrirNoeud={setActif} ouvrirLien={(id) => setActif(cibleDuTrait(d.liens, id))} sens={s.cycle ? 'TB' : 'LR'} hauteur={s.cycle ? 'clamp(420px, 62vh, 640px)' : 460}
              legende={lecture === 'ensemble' ? <><span>Vert : ajouté</span><span>Orange : modifié</span><span>Rouge : retiré</span></> : undefined} />
          )}
      {!trop && <Notes key={s.cle} a={annotable} schema={s.cle} titre={s.libelle} cibles={ciblesDuDessin(d.noeuds, d.liens)} actif={actif} choisir={setActif} />}
      {ailleurs}
    </div>
  );
}

// ---- Détail -------------------------------------------------------------------------------------------------------

const Changee = ({ apres, avant, vide }: { apres: ReactNode; avant?: ReactNode; vide: string }) => <><strong>{apres ?? vide}</strong> <Marque ton="modifie">Modifié</Marque><small className="sous-ligne">Avant : {avant ?? vide}</small></>;

function ObjetChange({ e }: { e: any }) {
  const membres = [...e.attributs, ...e.relations];
  const changes = membres.filter((m) => m.marque);
  const autres = membres.length - changes.length;
  return (
    <section className="sous-partie">
      <h3>{e.label} <MarqueNature nature={e.nature === 'modification' ? null : e.nature} />{e.ancien && <small>s'appelait {e.ancien}</small>}</h3>
      {changes.length > 0 && <Tableau legende={`Ce qui change dans ${e.label}`} lignes={changes} cle={(m) => m.nom} colonnes={[
        { cle: 'champ', titre: 'Champ', cellule: (m) => m.label ?? m.nom }, { cle: 'type', titre: 'Type', cellule: (m) => <>{m.type}{m.obligatoire && <small className="sous-ligne">Obligatoire</small>}</> },
        { cle: 'changement', titre: 'Changement', cellule: (m) => <><MarqueNature nature={m.marque} />{m.details?.length > 0 && <small className="sous-ligne">{m.details.join(' ; ')}</small>}</> }]} />}
      {e.proprietes?.length > 0 && <p>{e.proprietes.join(' ; ')}</p>}
      {autres > 0 && <p className="aide">{pluriel(autres, 'autre champ ne change', 'autres champs ne changent')} pas.</p>}
    </section>
  );
}

function CycleChange({ w }: { w: any }) {
  const changees = w.transitions.filter((t: any) => t.marque);
  return (
    <section className="sous-partie">
      <h3>{w.label}{w.nature !== 'modification' && <> <MarqueNature nature={w.nature} /></>}</h3>
      <ul className="lignes">
        {w.etatsAjoutes?.length > 0 && <li><Marque ton="ajoute">Ajouté</Marque> {w.etatsAjoutes.length > 1 ? 'États' : 'État'} : {w.etatsAjoutes.join(', ')}</li>}
        {w.etatsRetires?.length > 0 && <li><Marque ton="retire">Retiré</Marque> {w.etatsRetires.length > 1 ? 'États' : 'État'} : {w.etatsRetires.join(', ')}</li>}
        {changees.map((t: any) => <li key={t.id}><MarqueNature nature={t.marque} /> {t.label ?? t.id} : {t.deLibelles.join(', ')} → {t.versLibelle}{t.details?.length > 0 && <small className="sous-ligne">{t.details.join(' ; ')}</small>}</li>)}
        {(w.autres ?? []).map((x: string) => <li key={x}>{x}</li>)}
      </ul>
    </section>
  );
}

function EcranChange({ e }: { e: any }) {
  const [moment, setMoment] = useState<'apres' | 'avant'>('apres');
  const html = e.avant && e.apres ? e[moment] : e.apres ?? e.avant;
  return (
    <section className="sous-partie">
      <h3>{e.titre} <small>{e.fonctionnaliteLabel ?? e.fonctionnalite}</small>{e.nature !== 'modification' && <> <MarqueNature nature={e.nature} /></>}</h3>
      {e.composants.length > 0 && <ol className="lignes reperes">{e.composants.map((c: any, i: number) => <li key={i}><MarqueNature nature={c.nature} /> {c.resume}</li>)}</ol>}
      {e.proprietes?.length > 0 && <p>{e.proprietes.join(' ; ')}</p>}
      {e.avant && e.apres && <Segmente label={`Moment, écran ${e.titre}`} valeur={moment} changer={setMoment} options={[{ valeur: 'apres', libelle: 'Après' }, { valeur: 'avant', libelle: 'Avant' }]} />}
      {html ? <Rendu html={html} titre={e.titre} /> : <p className="aide">Le dessin de cet écran n'a pas été gardé à la décision : la liste ci-dessus dit ce qui a changé.</p>}
      <Conditions conditions={e.conditions} />
    </section>
  );
}

const COLONNES: [string, string][] = [['acces', 'Accès'], ['modifications', 'Lit les modifications'], ['operations', 'Opérations'], ['filtre', 'Données visibles'], ['masques', 'Attributs masqués'], ['exceptions', 'Autres exceptions']];
const EN_PLUS: [string, string, string, string][] = [['avecPortee', 'portee', 'Portée', 'aucune'], ['avecParametres', 'parametres', 'Paramètres', 'aucun'], ['avecReprises', 'reprises', 'Reprises', 'aucune'], ['avecRemplacements', 'remplacements', 'Remplacements', 'non']];
/** Dans la matrice d'un module, une ligne modifiée est un rôle renommé ; dans les droits sur un objet, ses droits changent. */
const NomDuRole = ({ l, droits = false }: { l: any; droits?: boolean }) => <>{l.label}{l.marque && <> <MarqueNature nature={l.marque === 'modification' && !droits ? 'renommage' : l.marque} /></>}{l.reserve?.apres ? <small className="sous-ligne">{l.reserve.apres}</small> : l.reserve?.avant ? <small className="sous-ligne">plus {l.reserve.avant}</small> : null}</>;

/** Droits d'un module : les rôles dont quelque chose change, et seulement les fonctionnalités et colonnes concernées. */
function DroitsChanges({ d }: { d: any }) {
  const m = d.fonctionnalites;
  const roles = (m?.lignes ?? []).filter((l: any) => l.marque || l.reserve?.marque || l.cases.some((c: any) => c.marque) || EN_PLUS.some(([, k]) => l[k]?.marque));
  const colonnes: Colonne<any>[] = m ? [
    { cle: 'role', titre: 'Rôle', cellule: (l) => <NomDuRole l={l} /> },
    ...EN_PLUS.filter(([a, k]) => m[a] && roles.some((l: any) => l[k]?.marque)).map(([, k, titre, vide]) => ({ cle: k, titre, cellule: (l: any) => (l[k]?.marque ? <Changee apres={l[k].apres} avant={l[k].avant} vide={vide} /> : l[k]?.apres ?? l[k]?.avant ?? vide) })),
    ...m.colonnes.flatMap((c: any, i: number): Colonne<any>[] => (c.marque || roles.some((l: any) => l.cases[i]?.marque) ? [{ cle: `f${i}`, titre: `${c.label}${c.marque === 'ajout' ? ' (nouvelle)' : c.marque === 'suppression' ? ' (retirée)' : ''}`, cellule: (l) => { const x = l.cases[i]; return x.marque ? <><strong>{x.apres ? 'Oui' : 'Non'}</strong> <Marque ton={x.marque === 'accorde' ? 'ajoute' : 'retire'}>{x.marque === 'accorde' ? 'Accordé' : 'Retiré'}</Marque></> : x.apres ? 'Oui' : 'Non'; } }] : [])),
  ] : [];
  return (
    <section className="sous-partie">
      <h3>Droits de {d.label}</h3>
      {roles.length > 0 && <><h4>Fonctionnalités ouvertes</h4><Tableau legende={`Fonctionnalités ouvertes, ${d.label}`} lignes={roles} cle={(l) => l.label} colonnes={colonnes} /></>}
      {d.entites.map((e: any) => {
        const changees = e.lignes.filter((l: any) => l.marque || l.changees.length || !l.apres || !l.avant);
        const vues = COLONNES.filter(([k]) => (k !== 'modifications' || e.suivie) && (k === 'acces' || changees.some((l: any) => l.changees.includes(k) || !l.avant || !l.apres)));
        return (
          <div key={`${e.module}:${e.entite}`}><h4>{e.label}</h4>
            <Tableau legende={`Droits sur ${e.label}`} lignes={changees} cle={(l: any) => l.role} colonnes={[{ cle: 'role', titre: 'Rôle', cellule: (l: any) => <NomDuRole l={l} droits /> }, ...vues.map(([k, titre]) => ({ cle: k, titre, cellule: (l: any) => (!l.apres ? <s>{l.avant?.[k]}</s> : l.changees.includes(k) ? <Changee apres={l.apres[k]} avant={l.avant?.[k]} vide="aucun droit" /> : l.apres[k]) }))]} />
            {e.lignes.length > changees.length && <p className="aide">Inchangés : {listeBornee(e.lignes.filter((l: any) => !changees.includes(l)).map((l: any) => l.label), 6)}.</p>}</div>
        );
      })}
    </section>
  );
}

export function EffetDetail({ vues: v }: { vues: any }) {
  if (v.indisponible) return <Alerte titre="Détail indisponible"><p>{v.indisponible}</p></Alerte>;
  const [ecrans, droits] = [v.ecrans ?? [], v.droits ?? []];
  if (![v.entites, v.workflows, ecrans, droits].some((x) => x?.length)) return <Vide titre="Rien à montrer ici"><p>Ce changement ne touche ni objet, ni cycle de vie, ni écran, ni droit : ses lignes disent tout.</p></Vide>;
  const reperes = ecrans.some((e: any) => e.composants.length);
  return (
    <div className="effet-detail">
      {v.entites.map((e: any) => <ObjetChange key={`${e.module}:${e.entite}`} e={e} />)}
      {v.workflows.map((w: any) => <CycleChange key={w.fichier} w={w} />)}
      {ecrans.map((e: any) => <EcranChange key={`${e.module}:${e.ecran}`} e={e} />)}
      {reperes && <p className="aide">Les écrans sont dessinés tels qu'ils sont écrits, sans données ; chaque pastille porte le numéro d'un changement de leur liste.</p>}
      {droits.map((d: any) => <DroitsChanges key={d.module} d={d} />)}
    </div>
  );
}

// ---- Les onglets ensemble -----------------------------------------------------------------------------------------

type Onglet = 'ecran' | 'schemas' | 'scenarios' | 'donnees' | 'detail';
/**
 * Volets de l'effet. Le premier montré est ce que verront les gens ; sans écran ni objet touché, le schéma, puis le détail.
 * `fige` : la proposition est décidée, on ne rejoue plus rien.
 */
export function Effet({ source, cle, persona, choisirPersonne, scenarios, donnees, annotable, fige, sur }: { source: Source; cle: string; persona: string | null; choisirPersonne: (id: string) => void; scenarios?: { contenu: ReactNode; echecs: number }; donnees?: { contenu: ReactNode; attente: number } | null; annotable: Annotable; fige?: boolean; sur: string }) {
  const { data: v, error, isPending } = useVues(source);
  const [choisi, setChoisi] = useState<Onglet | null>(null);
  const defaut: Onglet = !v || v.indisponible ? (fige ? 'detail' : 'ecran') : !fige && (v.ecrans?.length || v.entites?.length) ? 'ecran' : v.entites?.length || v.workflows?.length ? 'schemas' : 'detail';
  const options = [
    ...(fige ? [] : [{ valeur: 'ecran' as const, libelle: 'À l\'écran' }]), { valeur: 'schemas' as const, libelle: `Schémas${annotable.notes.length ? ` (${pluriel(annotable.notes.length, 'note')})` : ''}` },
    ...(scenarios ? [{ valeur: 'scenarios' as const, libelle: `Scénarios${scenarios.echecs ? ` (${pluriel(scenarios.echecs, 'échec')})` : ''}` }] : []),
    ...(donnees ? [{ valeur: 'donnees' as const, libelle: `Données${donnees.attente ? ` (${donnees.attente} à décider)` : ''}` }] : []), { valeur: 'detail' as const, libelle: 'Détail' },
  ];
  const onglet = choisi && options.some((o) => o.valeur === choisi) ? choisi : defaut;
  return (
    <>
      <div className="effet-tete"><Segmente label="Ce que donne le changement" valeur={onglet} options={options} changer={setChoisi} /><p className="aide">{sur}</p></div>
      {onglet === 'ecran' ? <EffetEcrans source={source} vues={v} persona={persona} choisirPersonne={choisirPersonne} />
        : onglet === 'scenarios' ? scenarios!.contenu
          : onglet === 'donnees' ? donnees!.contenu
            : error ? <Alerte ton="erreur" titre="L'effet ne peut pas être calculé"><p>{(error as Error).message}</p></Alerte>
              : isPending || !v ? <Silhouette annonce="Calcul de ce qui change…" /> : onglet === 'schemas' ? <EffetSchemas vues={v} cle={cle} annotable={annotable} /> : <EffetDetail vues={v} />}
    </>
  );
}
