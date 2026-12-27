// « Droits » : la matrice de l'application, celle d'un module, la fiche d'un rôle, et l'explication d'un droit.
import { adresseDe } from '../../../../../src/studio/adresses.js';
import { useIndex } from '../../api/requetes';
import type { Element } from '../../api/types';
import { LienBouton, pluriel, Silhouette, Vide } from '../../atelier/base';
import { useRoute } from '../../cadre/route';
import { ListeEtFiche, type GroupeListe } from '../../gabarits';
import { elementRole } from '../../metier/droits';
import { fenetre } from './commun';
import { Explication } from './Explication';
import { Fenetres } from './Fenetres';
import { MatriceApplication, MatriceModule } from './Matrices';
import { FicheRole, FicheRoleApplicatif } from './Role';

export default function Droits() {
  const r = useRoute();
  const { data: index } = useIndex();
  const e = r.element;
  if (e?.sorte === 'explication') return <Explication demande={e} />;
  if (!index) return <div className="page"><Silhouette annonce="Lecture des droits…" /></div>;
  const app = index.rolesApplicatifs;
  const module = e?.module ?? index.modules[0]?.nom;
  if (!module) return <div className="page"><Vide titre="Ce projet n'a pas encore de module" action={<LienBouton href="#/modele/application">Créer un module</LienBouton>}><p>Un rôle appartient à un module, qu'il ouvre en tout ou partie.</p></Vide></div>;
  const groupes: GroupeListe[] = [
    { cle: '@application', titre: 'Rôles de l\'application', lien: '#/modele/droits', lignes: app.map((x) => ({ element: { sorte: 'roleApplicatif', nom: x.nom }, titre: x.label })) },
    ...index.modules.map((m) => ({ cle: m.nom, titre: m.label, lien: adresseDe({ sorte: 'droits', module: m.nom })!, lignes: (m.roles ?? []).map((x) => ({ element: elementRole(m.nom, x.nom), titre: x.label, detail: pluriel(x.fonctionnalites?.length ?? 0, 'fonctionnalité') })) })),
  ];
  // Sans rôle de l'application, la page s'ouvre sur les droits du premier module qui a des rôles.
  const defaut: Element = app.length ? { sorte: 'droitsApplication' } : { sorte: 'droits', module: (index.modules.find((m) => m.roles?.length) ?? index.modules[0]!).nom };
  const ouvert = e ?? (r.invalide ? null : defaut);
  const telephone = matchMedia('(max-width: 720px)').matches;
  return (
    <>
      <ListeEtFiche titre="Droits" groupes={groupes} actif={telephone ? e : ouvert} ajouter={{ libelle: 'Créer un rôle', faire: () => fenetre.poser({ sorte: 'role', module }) }}
        tete={<div className="liste-choix-vue"><a href={adresseDe({ sorte: 'explication' })!}>Expliquer un droit</a></div>}
        vide={<Vide titre="Aucun rôle"><p>Un rôle dit ce qu'une personne peut voir et faire.</p></Vide>}>
        {!ouvert ? <Vide titre="Cette adresse ne désigne aucun rôle"><p>Choisissez-en un dans la liste.</p></Vide>
          : ouvert.sorte === 'role' ? <FicheRole key={`${ouvert.module}:${ouvert.nom}`} element={ouvert} />
            : ouvert.sorte === 'roleApplicatif' ? <FicheRoleApplicatif key={ouvert.nom} element={ouvert} />
              : ouvert.sorte === 'droits' ? <MatriceModule key={ouvert.module} element={ouvert} />
                : <MatriceApplication element={ouvert} />}
      </ListeEtFiche>
      <Fenetres />
    </>
  );
}
