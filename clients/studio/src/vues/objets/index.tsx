// « Objets gérés » : le schéma des objets d'un module, ou la liste et la fiche, au choix retenu de la personne
// (docs/refonte-studio-defar.md, section 6).
import { lazy, Suspense, useEffect, useState } from 'react';
import { avecPanneau, avecVue } from '../../../../../src/studio/adresses.js';
import { useFiche, useIndex } from '../../api/requetes';
import type { Element } from '../../api/types';
import { LienBouton, Silhouette, Tableau, Vide } from '../../atelier/base';
import { Propriete, useLecture } from '../../atelier/saisie';
import { adresseDePage, aller, useRoute } from '../../cadre/route';
import { Fiche, ListeEtFiche, Partie, SelonFiche, type GroupeListe } from '../../gabarits';
import { useActionsAide, useLibelleModule, UtilisePar } from '../../metier/Liens';
import { useVueSchema } from '../../schema';
import { creerDepuis, fenetre } from './commun';
import DepuisExistant, { type Source } from './DepuisExistant';
import Generer from './Generer';
import { FicheObjet } from './Fiche';
import { CreerListe, Fenetres } from './Formulaires';
import { actionsDeLaListe, Valeurs } from './Panneaux';
import { SchemaDesObjets } from './SchemaObjets';

const Composer = lazy(() => import('./Composer'));

function FicheListe({ element }: { element: Element }) {
  const requete = useFiche(element);
  const module = useLibelleModule();
  const assistant = useActionsAide();
  return (
    <SelonFiche requete={requete} retour="#/modele/objets">{(f) => {
      const op = (changements: Record<string, unknown>) => ({ op: 'modifierEnumeration', module: f.module, enumeration: f.nom, changements });
      return (
        <Fiche element={element} nom={f.label!} sorte={`Liste de valeurs · ${module(f.module)}`} liste={{ href: `#/modele/objets/${f.module}`, libelle: module(f.module) }}
          titre={<Propriete seul type="titre" label="Nom de la liste" valeur={f.label} requis op={(label) => op({ label })} />}
          phrase={<Propriete seul type="zone" label="Description" valeur={f.description} invite="Dire à quoi sert cette liste" op={(description) => op({ description })} />}
          actions={actionsDeLaListe(f, assistant(element, f.label!), `#/modele/objets/${f.module}`)}>
          <Valeurs f={f} />
          <Partie id="utilise" titre="Utilisée par" compte={f.utilisePar?.length ?? 0} estVide={!f.utilisePar?.length} vide="Aucun attribut ne s'en sert encore."><UtilisePar lignes={f.utilisePar ?? []} module={f.module} sujet={{ sorte: 'Liste de valeurs', titre: f.label! }} /></Partie>
        </Fiche>
      );
    }}</SelonFiche>
  );
}

function FicheModule({ element }: { element: Element }) {
  const requete = useFiche(element);
  const { data: index } = useIndex();
  const module = useLibelleModule();
  const fermee = useLecture();
  const [ajoute, setAjoute] = useState(false);
  const nom = element.module!;
  const objets = index?.modules.find((m) => m.nom === nom)?.entites ?? [];
  const creer = () => fenetre.poser({ sorte: 'objet', module: nom });
  return (
    <SelonFiche requete={requete} retour="#/modele/objets">{(f) => {
      const listes: any[] = f.enumerations ?? [];
      return (
        <Fiche element={element} nom={f.label!} sorte="Module" titre={f.label} phrase={f.description && <p>{f.description}</p>} liste={{ href: '#/modele/objets', libelle: 'Objets gérés' }} principale={<LienBouton href={avecVue(`#/modele/objets/${nom}`, 'schema')} icone="schema">Voir le schéma</LienBouton>}>
          <Partie id="objets" titre="Objets" compte={objets.length} estVide={!objets.length} vide="Aucun objet." ajouter={{ libelle: 'Créer un objet', faire: creer }}>
            <ul className="lignes">{objets.map((o) => <li key={o.nom}><a href={`#/modele/objets/${nom}/${o.nom}`}>{o.label}</a></li>)}</ul>
          </Partie>
          <Partie id="listes" titre="Listes de valeurs" compte={listes.length} estVide={!listes.length && !ajoute} vide="Aucune. Une liste se crée ici, ou avec l'attribut qui s'en sert." ajouter={{ libelle: 'Créer une liste de valeurs', faire: () => setAjoute(true) }}>
            {listes.length > 0 && <Tableau legende={`Listes de valeurs de ${f.label}`} lignes={listes} cle={(l) => l.nom} colonnes={[{ cle: 'nom', titre: 'Liste', cellule: (l) => <a href={`#/modele/objets/${nom}/listes/${l.nom}`}>{l.label}</a> }, { cle: 'valeurs', titre: 'Valeurs', large: true, cellule: (l) => l.valeurs }]} />}
            {ajoute && <CreerListe element={element} module={nom} pris={listes.map((l) => l.nom)} fermer={() => setAjoute(false)} ouvrir />}
          </Partie>
          <Partie id="depend" titre="S'appuie sur" compte={f.dependances?.length ?? 0} estVide={!f.dependances?.length} vide="Aucun autre module."><ul className="lignes">{(f.dependances ?? []).map((d: any) => <li key={d.module}>{index?.modules.some((m) => m.nom === d.module) ? <a href={`#/modele/objets/${d.module}`}>{module(d.module)}</a> : d.module}{d.version && <small> version {d.version}</small>}</li>)}</ul></Partie>
          <Partie id="utilise" titre="Utilisé par" compte={f.utilisePar?.length ?? 0} estVide={!f.utilisePar?.length} vide="Aucun autre module."><UtilisePar lignes={f.utilisePar ?? []} module={nom} /></Partie>
          {!fermee && <p className="aide">Les modules, leurs versions et leurs capacités se règlent sur la page <a href="#/modele/application">Application</a>.</p>}
        </Fiche>
      );
    }}</SelonFiche>
  );
}

export default function Objets() {
  const r = useRoute();
  const e = r.element;
  const { data: index } = useIndex();
  const module = e?.module ?? r.panneau?.module ?? index?.modules[0]?.nom ?? null;
  const deModule = !e || e.sorte === 'module';
  // Une fiche s'ouvre toujours en liste ; le choix retenu ne vaut que pour la page et pour un module.
  const { vue, segmente } = useVueSchema('objets', matchMedia('(max-width: 720px)').matches ? 'liste' : 'schema', {
    demandee: r.schema,
    surChoix: (v) => {
      if (v === 'schema') aller(avecPanneau(`#/modele/objets/${module}?vue=schema`, e?.sorte === 'entite' ? e : null) as string);
      else aller(r.panneau?.sorte === 'entite' ? `#/modele/objets/${r.panneau.module}/${r.panneau.nom}` : avecVue(adresseDePage(r), null));
    },
  });
  // L'adresse d'une fiche avec ?vue=schema : le schéma de son module, la fiche dans le panneau.
  const versSchema = r.schema && e && !deModule ? avecPanneau(`#/modele/objets/${e.module}?vue=schema`, r.panneau ?? e) as string : null;
  useEffect(() => { if (versSchema) aller(versSchema, { remplacer: true }); }, [versSchema]);
  if (!index || versSchema) return <div className="page"><Silhouette annonce="Lecture des objets…" /></div>;
  if (!module) return <div className="page"><Vide titre="Ce projet n'a pas encore de module"><p>Un module regroupe les objets, les écrans et les droits d'un même sujet. Créez le premier sur la page <a href="#/modele/application">Application</a>.</p></Vide></div>;
  if (e?.sorte === 'entite' && r.requete.get('vue') === 'composer') return <Suspense fallback={<div className="page"><Silhouette /></div>}><Composer key={r.adresse} element={e} calcul={r.requete.get('calcul')} contrainte={r.requete.get('contrainte')} /></Suspense>;
  const depuis = r.requete.get('depuis');
  if (deModule && (depuis === 'tableau' || depuis === 'formulaire')) return <DepuisExistant key={`${module}:${depuis}`} module={module} source={depuis as Source} />;
  const objet = r.requete.get('generer');
  if (deModule && objet) return <Generer key={r.adresse} module={module} entite={objet} modele={r.requete.get('modele')} sansEcrans={r.requete.get('sans') === 'ecrans'} />;
  const schema = vue === 'schema' && deModule;
  if (schema) return <><SchemaDesObjets key={module} module={module} panneau={r.panneau} choix={segmente('schema')} /><Fenetres schema /></>;
  const groupes: GroupeListe[] = index.modules.map((m) => ({ cle: m.nom, titre: m.label, lien: `#/modele/objets/${m.nom}`, lignes: (m.entites ?? []).map((o) => ({ element: { sorte: 'entite', module: m.nom, nom: o.nom }, titre: o.label })) }));
  const catalogue = new Map<string, any[]>();
  for (const o of index.entitesCatalogue ?? []) catalogue.set(o.module, [...(catalogue.get(o.module) ?? []), o]);
  for (const [m, l] of catalogue) groupes.push({ cle: `catalogue:${m}`, titre: `Catalogue : ${l[0].moduleLabel ?? m}`, lignes: l.map((o) => ({ element: { sorte: 'entite', module: m, nom: o.nom }, titre: o.label, detail: 'En lecture' })) });
  return (
    <>
      <ListeEtFiche titre="Objets gérés" groupes={groupes} actif={e} tete={<div className="liste-choix-vue">{segmente('liste')}</div>} ajouter={{ libelle: 'Créer un objet', faire: () => fenetre.poser({ sorte: 'objet', module }), autres: creerDepuis(module) }}
        vide={<Vide titre="Aucun objet"><p>Un objet est ce que l'application gère : une demande, un agent, un équipement.</p></Vide>}>
        {!e ? <Vide titre="Choisissez un objet"><p>Sa fiche s'ouvre ici : ses attributs, ses relations, ses règles et qui y a droit.</p></Vide>
          : e.sorte === 'module' ? <FicheModule key={module} element={e} /> : e.sorte === 'enumeration' ? <FicheListe key={e.nom} element={e} /> : <FicheObjet key={`${e.module}:${e.nom}`} element={e} />}
      </ListeEtFiche>
      <Fenetres schema={false} />
    </>
  );
}
