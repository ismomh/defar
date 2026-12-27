// « Automatismes » : la chaîne « quand ceci arrive, cela se fait » d'un module, ou la liste et la fiche, au choix retenu
// de la personne (docs/refonte-studio-defar.md, section 6).
import { useEffect } from 'react';
import { avecPanneau, avecVue } from '../../../../../src/studio/adresses.js';
import { useIndex } from '../../api/requetes';
import type { Element, ModuleIndex } from '../../api/types';
import { LienBouton, pluriel, Silhouette, Vide } from '../../atelier/base';
import { adresseDePage, aller, useRoute } from '../../cadre/route';
import { ListeEtFiche, type GroupeListe } from '../../gabarits';
import { useVueSchema } from '../../schema';
import { adresseNouveau } from './commun';
import { CreerAutomatisme } from './Creation';
import { Fenetres } from './Fenetres';
import { AutomatismesDuModule, FicheSelon } from './Fiche';
import { SchemaDesAutomatismes } from './SchemaAutomatismes';

const GROUPES: [string, string][] = [['job', 'Traitements planifiés'], ['service', 'Services externes'], ['autre', 'Autres automatismes'], ['numero', 'Numéros automatiques'], ['reaction', 'Réactions']];
const enA = (m: ModuleIndex) => Boolean(m.numeros?.length || m.fonctionnalites?.some((f) => f.automatismes?.length || f.reactions?.length));
/** Un numéro ne s'enchaîne à rien : un projet qui n'a que des numéros s'ouvre en liste. */
const enchaine = (m: ModuleIndex) => Boolean(m.fonctionnalites?.some((f) => f.automatismes?.length || f.reactions?.length));
const DANS_LA_CHAINE = new Set(['reaction', 'evenement', 'automatisme']);

function groupesDe(modules: ModuleIndex[]): GroupeListe[] {
  const plusieurs = modules.filter(enA).length > 1;
  const detail = (texte: string, m: ModuleIndex) => (plusieurs ? `${texte} · ${m.label}` : texte);
  const lignes: Record<string, GroupeListe['lignes']> = Object.fromEntries(GROUPES.map(([k]) => [k, []]));
  for (const m of modules) {
    for (const f of m.fonctionnalites ?? []) {
      for (const a of f.automatismes ?? []) lignes[a.type in lignes ? a.type : 'autre']!.push({ element: { sorte: 'automatisme', module: m.nom, fonctionnalite: f.nom, nom: a.nom }, titre: a.label, detail: detail(f.label, m) });
      for (const x of f.reactions ?? []) lignes.reaction!.push({ element: { sorte: 'reaction', module: m.nom, fonctionnalite: f.nom, nom: x.nom }, titre: x.label, detail: detail(f.label, m) });
    }
    for (const n of m.numeros ?? []) lignes.numero!.push({ element: { sorte: 'numero', module: m.nom, entite: n.entite, nom: n.nom }, titre: n.label, detail: detail(`Par exemple ${n.exemple}`, m) });
  }
  return GROUPES.filter(([k]) => lignes[k]!.length).map(([cle, titre]) => ({ cle, titre, lignes: lignes[cle]! }));
}

export default function Automatismes() {
  const r = useRoute();
  const { data: index } = useIndex();
  const e = r.element;
  const modules = index?.modules ?? [];
  const nouveau = e?.sorte === 'nouvelAutomatisme';
  const module = e?.module ?? r.panneau?.module ?? (modules.find(enchaine) ?? modules.find(enA) ?? modules[0])?.nom ?? null;
  const deModule = !e || e.sorte === 'module';
  const { vue: retenue, segmente } = useVueSchema('automatismes', matchMedia('(max-width: 720px)').matches ? 'liste' : 'schema', {
    demandee: r.schema,
    surChoix: (v) => {
      if (v === 'schema') aller(avecPanneau(`#/modele/automatismes/${module}?vue=schema`, e && DANS_LA_CHAINE.has(e.sorte) ? e : null) as string);
      else aller(avecVue(adresseDePage(r), null) as string);
    },
  });
  const vue = r.schema || modules.some(enchaine) || !modules.some(enA) ? retenue : 'liste';
  // L'adresse d'une fiche avec ?vue=schema : la chaîne de son module, la fiche dans le panneau.
  const versSchema = r.schema && e && !deModule && !nouveau ? avecPanneau(`#/modele/automatismes/${e.module}?vue=schema`, r.panneau ?? e) as string : null;
  useEffect(() => { if (versSchema) aller(versSchema, { remplacer: true }); }, [versSchema]);
  if (!index || versSchema) return <div className="page"><Silhouette annonce="Lecture des automatismes…" /></div>;
  if (!module) return <div className="page"><Vide titre="Ce projet n'a pas encore de module" action={<LienBouton href="#/modele/application">Créer un module</LienBouton>} /></div>;
  if (vue === 'schema' && deModule && !r.invalide) return <><SchemaDesAutomatismes key={module} module={module} panneau={r.panneau} choix={segmente('schema')} /><Fenetres /></>;
  const groupes = groupesDe(modules);
  const total = groupes.reduce((n, g) => n + g.lignes.length, 0);
  return (
    <>
      <ListeEtFiche titre="Automatismes" groupes={groupes} actif={e as Element | null} ajouter={{ libelle: 'Ajouter un automatisme', faire: () => aller(adresseNouveau(e?.module ?? module)) }}
        tete={<div className="liste-choix-vue">{segmente('liste')}{modules.length > 1 ? modules.filter(enA).map((m) => <a key={m.nom} href={`#/modele/automatismes/${m.nom}`} aria-current={deModule && e?.module === m.nom ? 'page' : undefined}>{m.label}</a>) : null}</div>}
        vide={<Vide titre="Rien n'est automatique"><p>L'application peut agir à date fixe, appeler un autre système, ou numéroter des enregistrements.</p></Vide>}>
        {nouveau ? <CreerAutomatisme key={module} module={module} />
          : r.invalide ? <Vide titre="Cette adresse ne désigne aucun automatisme"><p>Choisissez-en un dans la liste.</p></Vide>
            : e && !deModule ? <FicheSelon key={r.adresse} element={e as Element} />
              : !e && modules.filter(enA).length > 1 ? <Vide titre="Choisissez un automatisme"><p>{pluriel(total, 'automatisme')} dans ce projet. Sa fiche s'ouvre ici : ce qui le déclenche, ce qu'il fait, et ses réglages.</p></Vide>
                : <AutomatismesDuModule key={module} element={{ sorte: 'module', module }} />}
      </ListeEtFiche>
      <Fenetres />
    </>
  );
}
