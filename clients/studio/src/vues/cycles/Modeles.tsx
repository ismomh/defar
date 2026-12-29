// Modèles de cycle de vie : ceux du projet et ceux de l'organisation, les utiliser, les tenir à jour ; et « Garder ce
// cycle comme modèle » (docs/conception-generer-depuis-un-objet.md, maquette UX-GO).
import { useQuery } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { appeler } from '../../api/client';
import { useIndex } from '../../api/requetes';
import type { Element } from '../../api/types';
import { Alerte, Bouton, MenuActions, pluriel, Silhouette, Vide, type Action } from '../../atelier/base';
import { ChampChoix, ChampTexte, ChoixPhrases } from '../../atelier/champs';
import { confirmer, Fenetre, Formulaire, useLecture, useSaisie } from '../../atelier/saisie';
import { aller } from '../../cadre/route';
import { changerLOrganisation, MiniCycle, useModeles, type DefinitionModele, type Modele } from '../../metier/modelesDeCycle';
import { nomEnTirets } from '../../metier/noms';
import { adresseGenerer } from '../objets/Invitation';
import { fermerFenetre } from './commun';

const APPLICATION: Element = { sorte: 'application' };
const requis = (v: string) => (v.trim() ? null : 'Ce champ est obligatoire.');
type Geste = { sorte: 'utiliser' | 'modifier'; m: Modele } | null;

/** Page « Modèles » des cycles de vie. */
export function Modeles({ choix }: { choix: ReactNode }) {
  const { data, error } = useModeles();
  const fermee = useLecture();
  const { saisir } = useSaisie(APPLICATION);
  const [geste, setGeste] = useState<Geste>(null);
  const [refus, setRefus] = useState<string | null>(null);
  const fermer = () => setGeste(null);
  const organisation = async (g: Parameters<typeof changerLOrganisation>[0]) => { setRefus(null); try { await changerLOrganisation(g); } catch (e) { setRefus((e as Error).message); } };
  const gerer = (m: Modele): Action[] => {
    const nom = m.definition.label;
    if (m.niveau === 'projet') return fermee ? [] : [
      { libelle: 'Modifier le nom ou la description…', icone: 'crayon', faire: () => setGeste({ sorte: 'modifier', m }) },
      ...(data!.gere ? [{ libelle: 'Proposer à l\'organisation', icone: 'ouvrir' as const, faire: () => void confirmer({ titre: `Proposer « ${nom} » à l'organisation ?`, verbe: 'Proposer', danger: false, note: 'Tous les projets de ce studio pourront s\'en servir, tout de suite. Celui du projet reste.', faire: () => changerLOrganisation({ action: 'garder', modele: m.nom, definition: m.definition }) }) }] : []),
      { libelle: 'Supprimer…', icone: 'corbeille', danger: true, faire: () => void confirmer({ titre: `Supprimer le modèle « ${nom} » ?`, sansUtilise: true, element: APPLICATION, note: 'Les cycles déjà créés avec lui ne changent pas.', op: { op: 'supprimerModeleCycle', modele: m.nom } }) },
    ];
    return [
      ...(fermee ? [] : [{ libelle: 'Copier dans ce projet', icone: 'copier' as const, faire: () => void saisir({ op: 'enregistrerModeleCycle', modele: m.nom, definition: m.definition }) }]),
      ...(!data!.gere ? [] : m.fourni ? [{ libelle: 'Ne plus proposer', icone: 'fermer' as const, faire: () => void organisation({ action: 'masquer', modele: m.nom }) }] : [
        { libelle: 'Modifier le nom ou la description…', icone: 'crayon' as const, faire: () => setGeste({ sorte: 'modifier', m }) },
        { libelle: 'Supprimer…', icone: 'corbeille' as const, danger: true, faire: () => void confirmer({ titre: `Supprimer le modèle « ${nom} » de l'organisation ?`, note: 'Il disparaît de tous les projets de ce studio, sans retour possible. Les cycles déjà créés avec lui ne changent pas.', faire: () => changerLOrganisation({ action: 'supprimer', modele: m.nom }) }) },
      ]),
    ];
  };
  const groupe = (titre: string, modeles: Modele[], aide: string, vide: string) => (
    <section className="partie" aria-label={titre}>
      <h2>{titre}</h2><p className="aide">{modeles.length ? aide : vide}</p>
      <ul className="modeles-de-cycle">{modeles.map((m) => (
        <li key={m.nom}>
          <div className="modele-tete"><h3>{m.definition.label}</h3><MenuActions sujet={m.definition.label} actions={gerer(m)} /></div>
          {m.definition.description && <p className="aide">{m.definition.description}</p>}
          <MiniCycle definition={m.definition} />
          <div className="gestes"><Bouton empeche={fermee} onPress={() => setGeste({ sorte: 'utiliser', m })}>Utiliser…</Bouton><small>{pluriel(m.definition.states.length, 'état')}, {pluriel(m.definition.actors.length, 'rôle')}</small></div>
        </li>
      ))}</ul>
    </section>
  );
  return (
    <div className="page modeles-page">
      <header className="modeles-entete"><h1 tabIndex={-1}>Modèles de cycle de vie</h1>{choix}</header>
      <p>Un modèle sert de point de départ. Le cycle créé est une copie : il se modifie librement, et changer le modèle plus tard n'y touche pas.</p>
      {refus && <Alerte ton="erreur" titre="Rien n'a changé"><p>{refus}</p></Alerte>}
      {error ? <Alerte ton="erreur" titre="Les modèles ne se lisent pas"><p>{(error as Error).message}</p></Alerte> : !data ? <Silhouette annonce="Lecture des modèles…" /> : <>
        {groupe('Ce projet', data.modeles.filter((m) => m.niveau === 'projet'), 'Proposés dans ce projet seulement, avant ceux de l\'organisation.', 'Aucun. Ouvrez un cycle de vie, puis choisissez « Garder ce cycle comme modèle » dans ses actions.')}
        {groupe('Organisation', data.modeles.filter((m) => m.niveau === 'organisation'), data.gere ? 'Proposés dans tous les projets de ce studio. Ce que vous y changez vaut tout de suite, sans passer par le brouillon.' : 'Proposés dans tous les projets de ce studio, tenus par ses administrateurs.', 'Aucun.')}
        {data.gere && data.masques.length > 0 && <section className="partie" aria-label="Modèles qui ne sont plus proposés"><h2>Plus proposés</h2><ul className="lignes">{data.masques.map((x) => <li key={x.nom} className="ligne-regle"><p>{x.label}</p><Bouton onPress={() => void organisation({ action: 'retablir', modele: x.nom })}>Proposer de nouveau</Bouton></li>)}</ul></section>}
      </>}
      {geste?.sorte === 'utiliser' && <Fenetre titre={`Utiliser « ${geste.m.definition.label} »`} fermer={fermer}><Utiliser m={geste.m} fermer={fermer} /></Fenetre>}
      {geste?.sorte === 'modifier' && <Fenetre titre="Modifier le modèle" fermer={fermer}><Modifier m={geste.m} fermer={fermer} /></Fenetre>}
    </div>
  );
}

/** Choix de l'objet ; la page « Générer » prend la suite, avec les rôles et l'aperçu. */
function Utiliser({ m, fermer }: { m: Modele; fermer: () => void }) {
  const { data: index } = useIndex();
  const [objet, setObjet] = useState<{ module: string; nom: string } | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const modules = index?.modules ?? [];
  const options = modules.flatMap((x) => (x.entites ?? []).map((o) => ({ valeur: { module: x.nom, nom: o.nom }, libelle: o.label, ...(modules.length > 1 ? { detail: x.label } : {}) })));
  if (!options.length) return <Vide titre="Ce projet n'a pas encore d'objet"><p>Un cycle de vie suit les états d'un objet. Créez-le d'abord sur la page <a href="#/modele/objets" onClick={fermer}>Objets gérés</a>.</p></Vide>;
  return (
    <form className="formulaire" noValidate onSubmit={(e) => { e.preventDefault(); if (!objet) { setErreur('Choisissez l\'objet qui suivra ce cycle.'); return; } fermer(); aller(adresseGenerer(objet.module, objet.nom, { modele: m.nom, sansEcrans: true })); }}>
      <ChampChoix label="Objet qui suivra ce cycle" requis valeur={objet} options={options} erreur={erreur} changer={(v) => { setObjet(v); setErreur(null); }} aide="Vous verrez ensuite qui tient chaque rôle, avant d'écrire quoi que ce soit." />
      <div className="gestes"><Bouton type="submit" variante="principal">Continuer</Bouton><Bouton variante="nu" onPress={fermer}>Annuler</Bouton></div>
    </form>
  );
}

const enregistrer = (modele: string, definition: DefinitionModele) => ({ op: 'enregistrerModeleCycle', modele, definition });
const decrire = (d: DefinitionModele, v: { label: string; description: string }): DefinitionModele => { const { description: _, ...reste } = d; return { ...reste, label: v.label.trim(), ...(v.description.trim() ? { description: v.description.trim() } : {}) }; };

function Modifier({ m, fermer }: { m: Modele; fermer: () => void }) {
  return (
    <Formulaire sujet="Modèle de cycle de vie" element={APPLICATION} depart={{ label: m.definition.label, description: m.definition.description ?? '' }} bouton="Enregistrer" fermer={fermer} controler={(v) => ({ label: requis(v.label) })}
      envoyer={m.niveau === 'organisation' ? async (v) => { await changerLOrganisation({ action: 'garder', modele: m.nom, definition: decrire(m.definition, v) }); return true; } : undefined}
      op={(v) => enregistrer(m.nom, decrire(m.definition, v))}>
      {({ v, poser, erreurs }) => <NomEtDescription v={v} poser={poser} erreur={erreurs.label} aide="Pour changer ses étapes, réglez un cycle comme vous le voulez, puis gardez-le comme modèle à la place de celui-ci." />}
    </Formulaire>
  );
}
const NomEtDescription = ({ v, poser, erreur, aide }: { v: { label: string; description: string }; poser: (p: { label?: string; description?: string }) => void; erreur?: string; aide?: string }) => (
  <>
    <ChampTexte label="Nom du modèle" requis valeur={v.label} erreur={erreur} changer={(label) => poser({ label })} />
    <ChampTexte label="Quand s'en servir" type="zone" valeur={v.description} invite="Une demande visée par le chef de service, puis par la direction." changer={(description) => poser({ description })} aide={aide} />
  </>
);

/** « Garder ce cycle comme modèle » : ce qui est repris, ce qui est laissé, où il se range. */
export function GarderCommeModele({ cycle }: { cycle: Element }) {
  const adresse = `/api/modeles-de-cycle/extrait?${new URLSearchParams({ module: cycle.module!, fonctionnalite: cycle.fonctionnalite! })}`;
  const { data: extrait, error } = useQuery({ queryKey: ['modeles-de-cycle', 'extrait', cycle.module, cycle.fonctionnalite], queryFn: () => appeler<{ definition: DefinitionModele; laisses: string[] }>('GET', adresse), staleTime: 0 });
  const { data } = useModeles();
  if (error) return <Alerte ton="erreur" titre="Ce cycle ne peut pas devenir un modèle"><p>{(error as Error).message}</p></Alerte>;
  if (!extrait || !data) return <Silhouette lignes={4} annonce="Lecture du cycle…" />;
  const d = extrait.definition;
  type Portee = 'projet' | 'organisation';
  type V = { label: string; description: string; portee: Portee; remplace: string | null };
  const siens = (p: Portee) => data.modeles.filter((m) => m.niveau === p && !m.fourni);
  const nomDe = (v: V) => v.remplace ?? nomEnTirets(v.label, data.modeles.map((m) => m.nom));
  return (
    <Formulaire<V> sujet="Nouveau modèle de cycle de vie" element={APPLICATION} depart={{ label: d.label, description: d.description ?? '', portee: 'projet', remplace: null }} fermer={fermerFenetre} bouton={(v) => (v.remplace ? 'Remplacer le modèle' : 'Garder comme modèle')}
      controler={(v) => ({ label: requis(v.label) })}
      envoyer={async (v) => { if (v.portee !== 'organisation') return false; await changerLOrganisation({ action: 'garder', modele: nomDe(v), definition: decrire(d, v) }); aller('#/modele/cycles?vue=modeles'); return true; }}
      op={(v) => enregistrer(nomDe(v), decrire(d, v))} apres={() => requestAnimationFrame(() => aller('#/modele/cycles?vue=modeles'))}>
      {({ v, poser, erreurs }) => (
        <>
          <MiniCycle definition={d} />
          <p className="aide">Repris : {pluriel(d.states.length, 'état')}, {pluriel(d.transitions.length, 'bouton')}, {d.actors.length ? `les rôles ${d.actors.map((a) => `« ${a.label} »`).join(', ')}` : 'aucun rôle'}{d.fields?.length ? `, et ce qu'il demande de saisir : ${d.fields.map((x) => `« ${x.label} »`).join(', ')}` : ''}.</p>
          {extrait.laisses.length > 0 && <Alerte ton="attention" titre="Laissé de côté, propre à cet objet"><ul>{extrait.laisses.map((x) => <li key={x}>{x}</li>)}</ul></Alerte>}
          <NomEtDescription v={v} poser={poser} erreur={erreurs.label} />
          {data.gere && <ChoixPhrases label="Où le proposer" valeur={v.portee} changer={(portee) => poser({ portee, remplace: null })} options={[{ valeur: 'projet' as Portee, phrase: 'Dans ce projet' }, { valeur: 'organisation' as Portee, phrase: 'Dans tous les projets de l\'organisation, tout de suite' }]} />}
          {siens(v.portee).length > 0 && <ChampChoix label="À la place de" valeur={v.remplace} vide="Aucun : c'est un nouveau modèle" options={siens(v.portee).map((m) => ({ valeur: m.nom, libelle: m.definition.label }))} changer={(remplace) => { const m = siens(v.portee).find((x) => x.nom === remplace); poser({ remplace: remplace ?? null, ...(m ? { label: m.definition.label, description: m.definition.description ?? '' } : {}) }); }} />}
        </>
      )}
    </Formulaire>
  );
}
