// « Écrans » : le parcours des écrans d'un module, ou la liste et la fiche, au choix retenu de la personne
// (docs/refonte-studio-defar.md, section 6).
import { lazy, Suspense, useEffect } from 'react';
import { avecPanneau, avecVue } from '../../../../../src/studio/adresses.js';
import { useFiche, useIndex } from '../../api/requetes';
import type { Element } from '../../api/types';
import { LienBouton, pluriel, Silhouette, Vide } from '../../atelier/base';
import { useLecture } from '../../atelier/saisie';
import { adresseDePage, aller, useRoute } from '../../cadre/route';
import { Fiche, ListeEtFiche, Partie, SelonFiche, type GroupeListe } from '../../gabarits';
import { useVueSchema } from '../../schema';
import { adresseCreation, elementDuSchema, fenetre, useSchemaEcrans } from './commun';
import { creerUnEcran, Fenetres } from './Fenetres';
import { FicheEcran } from './Fiche';
import { SchemaDesEcrans } from './SchemaEcrans';

const Creation = lazy(() => import('./Creation'));

function EcransDuModule({ element }: { element: Element }) {
  const requete = useFiche(element);
  const { data: index } = useIndex();
  const { data: parcours } = useSchemaEcrans(element.module!);
  const fermee = useLecture();
  const module = element.module!;
  const fonctionnalites = index?.modules.find((m) => m.nom === module)?.fonctionnalites ?? [];
  const isoles = (parcours?.noeuds ?? []).filter((n) => n.isole);
  return (
    <SelonFiche requete={requete} retour="#/modele/ecrans">{(f) => (
      <Fiche element={element} nom={f.label!} sorte="Module" titre={f.label} phrase={f.description && <p>{f.description}</p>} liste={{ href: '#/modele/ecrans', libelle: 'Écrans' }} principale={<LienBouton href={avecVue(`#/modele/ecrans/${module}`, 'schema')!} icone="schema">Voir le parcours</LienBouton>}>
        {fonctionnalites.map((x) => (
          <Partie key={x.nom} id={`f-${x.nom}`} titre={x.label} compte={x.ecrans?.length ?? 0} estVide={!x.ecrans?.length} vide="Aucun écran." ajouter={{ libelle: `Créer un écran dans « ${x.label} »`, faire: () => aller(adresseCreation(module, x.nom)) }}>
            <ul className="lignes">{(x.ecrans ?? []).map((e) => <li key={e.nom}><a href={`#/modele/ecrans/${module}/${x.nom}/${e.nom}`}>{e.label}</a></li>)}</ul>
          </Partie>
        ))}
        {!fonctionnalites.length && <Vide titre="Il faut d'abord une fonctionnalité" action={!fermee && <LienBouton href={`#/modele/regles/${module}`}>Créer une fonctionnalité</LienBouton>}><p>Un écran appartient à une fonctionnalité, que les droits ouvrent.</p></Vide>}
        {isoles.length > 0 && <Partie id="isoles" titre="Sans chemin" compte={isoles.length}><p className="aide">Aucun menu ni aucun écran ne mène ici.</p><ul className="lignes">{isoles.map((n) => { const e = elementDuSchema(n); return <li key={n.id}><a href={`#/modele/ecrans/${e.module}/${e.fonctionnalite}/${e.nom}`}>{n.label}</a></li>; })}</ul></Partie>}
      </Fiche>
    )}</SelonFiche>
  );
}

export default function Ecrans() {
  const r = useRoute();
  const { data: index } = useIndex();
  const e = r.element;
  const modules = (index?.modules ?? []).filter((m) => m.fonctionnalites?.length);
  const module = e?.module ?? r.panneau?.module ?? modules[0]?.nom ?? null;
  const deModule = !e || e.sorte === 'module';
  const { vue, segmente } = useVueSchema('ecrans', matchMedia('(max-width: 720px)').matches ? 'liste' : 'schema', {
    demandee: r.schema,
    surChoix: (v) => {
      if (v === 'schema') aller(avecPanneau(`#/modele/ecrans/${module}?vue=schema`, e?.sorte === 'ecran' ? e : null) as string);
      else aller(r.panneau?.sorte === 'ecran' ? `#/modele/ecrans/${r.panneau.module}/${r.panneau.fonctionnalite}/${r.panneau.nom}` : avecVue(adresseDePage(r), null) as string);
    },
  });
  // L'adresse d'une fiche avec ?vue=schema : le parcours de son module, la fiche dans le panneau.
  const versSchema = r.schema && e && !deModule ? avecPanneau(`#/modele/ecrans/${e.module}?vue=schema`, r.panneau ?? e) as string : null;
  useEffect(() => { if (versSchema) aller(versSchema, { remplacer: true }); }, [versSchema]);
  if (!index || versSchema) return <div className="page"><Silhouette annonce="Lecture des écrans…" /></div>;
  if (r.creation) return <Suspense fallback={<div className="page"><Silhouette /></div>}><Creation key={`${r.creation.module}/${r.creation.fonctionnalite}`} {...r.creation} /></Suspense>;
  if (!module) return <div className="page"><Vide titre="Aucun écran" action={<LienBouton href="#/modele/regles">Créer une fonctionnalité</LienBouton>}><p>Un écran appartient à une fonctionnalité, qui réunit les écrans, les règles et le cycle de vie d'un même travail. Créez-en une d'abord.</p></Vide></div>;
  if (vue === 'schema' && deModule && !r.invalide) return <><SchemaDesEcrans key={module} module={module} panneau={r.panneau} choix={segmente('schema')} /><Fenetres /></>;
  const groupes: GroupeListe[] = modules.map((m) => ({ cle: m.nom, titre: m.label, lien: `#/modele/ecrans/${m.nom}`, lignes: (m.fonctionnalites ?? []).flatMap((f) => (f.ecrans ?? []).map((x) => ({ element: { sorte: 'ecran', module: m.nom, fonctionnalite: f.nom, nom: x.nom }, titre: x.label, detail: f.label }))) }));
  const total = groupes.reduce((n, g) => n + g.lignes.length, 0);
  return (
    <>
      <ListeEtFiche titre="Écrans" groupes={groupes} actif={e} ajouter={{ libelle: 'Créer un écran', faire: () => creerUnEcran(module) }}
        tete={<div className="liste-choix-vue">{segmente('liste')}{total > 0 && <button type="button" className="lien-bouton" onClick={() => fenetre.poser({ sorte: 'maquettes' })}>Maquettes à montrer</button>}</div>}
        vide={<Vide titre="Aucun écran"><p>Partez d'un modèle : une liste, un formulaire, un tableau de bord.</p></Vide>}>
        {r.invalide ? <Vide titre="Cette adresse ne désigne aucun écran"><p>Choisissez-en un dans la liste.</p></Vide>
          : !e ? <Vide titre="Choisissez un écran"><p>{pluriel(total, 'écran')} dans ce projet. Sa fiche s'ouvre ici : l'écran tel qu'il sera vu, son plan, et comment on y arrive.</p></Vide>
            : e.sorte === 'module' ? <EcransDuModule key={module} element={e} /> : <FicheEcran key={`${e.module}:${e.fonctionnalite}:${e.nom}`} element={e} />}
      </ListeEtFiche>
      <Fenetres />
    </>
  );
}
