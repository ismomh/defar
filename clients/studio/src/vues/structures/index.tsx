// « Structures » : l'arbre des structures du jeu d'essai, en lecture (docs/refonte-studio-defar.md, schéma 11). On y voit
// les rôles réservés à une structure et ce que voit chacune de ses personnes.
import { useQuery } from '@tanstack/react-query';
import { useMemo, useState, type ReactNode } from 'react';
import { adresseDe, avecVue } from '../../../../../src/studio/adresses.js';
import { appeler } from '../../api/client';
import type { Element } from '../../api/types';
import { Alerte, LienBouton, Ligne, pluriel, Vide } from '../../atelier/base';
import { ChampChoix } from '../../atelier/champs';
import { Panneau } from '../../cadre/Panneau';
import { adresseDePage, aller, ouvrirPanneau, useRoute } from '../../cadre/route';
import { Fiche, ListeEtFiche, PageSchema, Partie, SelonFiche, type GroupeListe } from '../../gabarits';
import { LienElement, useLibelleModule } from '../../metier/Liens';
import { DetailPersonne } from '../../metier/Personne';
import { Schema, useVueSchema } from '../../schema';
import { dessinDesStructures, enOrdre } from './dessin';

const elementStructure = (cle: string): Element => ({ sorte: 'structure', nom: cle });
export const useStructures = () => useQuery({ queryKey: ['structures'], queryFn: () => appeler<any>('GET', '/api/modele/structures') });
const Lien = ({ x }: { x: any }) => <LienElement element={elementStructure(x.cle)}>{x.libelle}</LienElement>;

/** « Voir en tant que » : ce que valent les rôles d'une personne, là où elle est rattachée. */
function VoirEnTantQue({ s, ids }: { s: any; ids: string[] }) {
  const [choisie, setChoisie] = useState<string | null>(null);
  const id = choisie && ids.includes(choisie) ? choisie : ids[0]!;
  return <>{ids.length > 1 && <ChampChoix label="Voir en tant que" valeur={id} options={ids.map((x) => ({ valeur: x, libelle: s.personas[x] ?? x }))} changer={setChoisie} />}<DetailPersonne key={id} p={s.personnes?.[id]} ouvert /></>;
}

function Contenu({ s, x }: { s: any; x: any }) {
  const module = useLibelleModule();
  const par = new Map<string, any>(s.structures.map((y: any) => [y.cle, y]));
  const parent = par.get(x.parent);
  const enfants = (x.enfants ?? []).map((c: string) => par.get(c)).filter(Boolean);
  const n = x.reserves.length + x.herites.length;
  const role = (r: any, detail: string) => <li key={`${r.module}:${r.nom}:${detail}`}><LienElement element={{ sorte: 'role', module: r.module, nom: r.nom }}>{r.label}</LienElement> <small>{module(r.module)} · {detail}</small></li>;
  return (
    <>
      <Partie id="place" titre="Sa place"><div>
        <Ligne label="Rattachée à"><p>{parent ? <Lien x={parent} /> : 'Aucune : elle est en tête de l\'arbre'}</p></Ligne>
        <Ligne label="En dessous"><p>{enfants.length ? enfants.map((y: any, i: number) => <span key={y.cle}>{i > 0 && ', '}<Lien x={y} /></span>) : 'Aucune structure'}</p></Ligne>
      </div></Partie>
      <Partie id="roles" titre="Rôles réservés" compte={n} estVide={!n} vide="Aucun rôle n'est réservé à cette structure."><ul className="lignes">{x.reserves.map((r: any) => role(r, r.descendants ? 'elle et les structures en dessous' : 'elle seule'))}{x.herites.map((r: any) => role(r, `réservé à ${par.get(r.depuis)?.libelle ?? r.depuis} et en dessous`))}</ul></Partie>
      <Partie id="personnes" titre="Personnes rattachées" compte={x.personas.length} estVide={!x.personas.length} vide="Aucune dans le jeu d'essai.">{x.personas.length > 0 && <VoirEnTantQue s={s} ids={x.personas} />}</Partie>
    </>
  );
}
const genre = (s: any, x: any) => [x.niveauLabel, s.organisation?.label].filter(Boolean).join(' · ') || 'Structure';

function Resume({ s }: { s: any }) {
  const module = useLibelleModule();
  const ids = Object.keys(s.personas ?? {});
  return (
    <Fiche element={{ sorte: 'structures' }} nom="Structures" sorte="Jeu d'essai" titre={pluriel(s.structures.length, 'structure')} phrase={<p>L'arbre vient du jeu d'essai. Il dit quelles fiches chaque rôle fait voir, selon la structure de la personne.</p>}>
      {s.clesInconnues?.length > 0 && <Alerte ton="attention" titre="Des rôles sont réservés à des structures absentes du jeu d'essai"><ul className="lignes">{s.clesInconnues.map((x: any) => <li key={`${x.module}:${x.nom}`}><LienElement element={{ sorte: 'role', module: x.module, nom: x.nom }}>{x.label}</LienElement> <small>{module(x.module)}, réservé à {x.structure}</small></li>)}</ul></Alerte>}
      {s.sansRattachement?.length > 0 && <Partie id="sans" titre="Sans rattachement" compte={s.sansRattachement.length}><ul className="lignes">{s.sansRattachement.map((id: string) => <li key={id}>{s.personas?.[id] ?? id}</li>)}</ul></Partie>}
      {ids.length > 0 && <Partie id="voir" titre="Ce que voit une personne"><VoirEnTantQue s={s} ids={ids} /></Partie>}
    </Fiche>
  );
}

function Organigramme({ s, panneau, choix }: { s: any; panneau: Element | null; choix: ReactNode }) {
  const actif = panneau?.sorte === 'structure' ? panneau.nom! : null;
  const d = useMemo(() => dessinDesStructures(s, actif), [s, actif]);
  return (
    <PageSchema titre="Structures" outils={choix}>
      <Schema nom="Organigramme du jeu d'essai" cle="structures" sens="TB" noeuds={d.noeuds} liens={d.liens} actif={actif} ouvrirNoeud={(id) => ouvrirPanneau(elementStructure(id))}
        legende={<><span>L'arbre vient du jeu d'essai</span>{d.caches > 0 && <span>{pluriel(d.caches, 'structure repliée', 'structures repliées')} : choisissez celle du dessus</span>}</>} />
    </PageSchema>
  );
}

export function PanneauStructure({ element }: { element: Element }) {
  const requete = useStructures();
  return <SelonFiche requete={requete}>{(s) => { const x = s.structures?.find((y: any) => y.cle === element.nom); return <Panneau sorte={x ? genre(s, x) : 'Structure'} titre={x?.libelle ?? element.nom!} element={element}>{x ? <Contenu s={s} x={x} /> : <p>Cette structure n'est pas dans le jeu d'essai.</p>}</Panneau>; }}</SelonFiche>;
}

export default function Structures() {
  const r = useRoute();
  const requete = useStructures();
  const e = r.element?.sorte === 'structure' ? r.element : null;
  const { vue, segmente } = useVueSchema('structures', 'liste', {
    demandee: r.schema,
    surChoix: (v) => aller(v === 'schema' ? '#/modele/structures?vue=schema' : r.panneau?.sorte === 'structure' ? adresseDe(r.panneau)! : avecVue(adresseDePage(r), null) as string),
  });
  return (
    <SelonFiche requete={requete}>{(s) => {
      if (s.indisponible) return <div className="page"><Alerte ton="attention" titre="L'arbre des structures ne se lit pas" actions={<LienBouton href="#/anomalies">Voir les anomalies</LienBouton>}><p>{s.indisponible}</p></Alerte></div>;
      if (!s.structures.length) return <div className="page"><Vide titre="Aucune structure" action={<LienBouton href="#/modele/essai">Ouvrir le jeu d'essai</LienBouton>}><p>Ajoutez des structures au jeu d'essai pour voir l'arbre et la portée des rôles.</p></Vide></div>;
      if (vue === 'schema' && !e && !r.invalide) return <Organigramme s={s} panneau={r.panneau} choix={segmente('schema')} />;
      const groupes: GroupeListe[] = s.racines.map((racine: string) => {
        const l = enOrdre(s, racine);
        return { cle: racine, titre: l[0]?.libelle ?? racine, lignes: l.map((x) => ({ element: elementStructure(x.cle), titre: x.libelle, retrait: x.profondeur, detail: [x.niveauLabel, x.personas.length && pluriel(x.personas.length, 'personne')].filter(Boolean).join(' · ') })) };
      });
      const x = e && s.structures.find((y: any) => y.cle === e.nom);
      return (
        <ListeEtFiche titre="Structures" groupes={groupes} actif={e} tete={<div className="liste-choix-vue">{segmente('liste')}</div>} vide={null}>
          {r.invalide || (e && !x) ? <Vide titre="Cette structure n'est pas dans le jeu d'essai"><p>Choisissez-en une dans la liste.</p></Vide>
            : x ? <Fiche key={x.cle} element={e!} nom={x.libelle} sorte={genre(s, x)} titre={x.libelle} phrase={<p>Clé dans le jeu d'essai : <code>{x.cle}</code></p>} liste={{ href: '#/modele/structures', libelle: 'Structures' }}><Contenu s={s} x={x} /></Fiche>
              : <Resume s={s} />}
        </ListeEtFiche>
      );
    }}</SelonFiche>
  );
}
