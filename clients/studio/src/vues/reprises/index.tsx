// « Reprises de données » : remplir un objet depuis un fichier de l'ancien outil (docs/conception-reprise.md).
import { useIndex, useProjet } from '../../api/requetes';
import { LienBouton, Silhouette, Vide } from '../../atelier/base';
import { useRoute } from '../../cadre/route';
import { ListeEtFiche, type GroupeListe } from '../../gabarits';
import { fenetre } from './commun';
import { ReprisesNonActivees, Fenetres } from './Fenetres';
import { ReprisesDuModule, FicheReprise } from './Fiche';

export default function Reprises() {
  const r = useRoute();
  const { data: index } = useIndex();
  const { data: projet } = useProjet();
  const e = r.element;
  if (!index || !projet) return <div className="page"><Silhouette annonce="Lecture des reprises…" /></div>;
  const module = e?.module ?? (index.modules.find((m) => m.reprises?.length) ?? index.modules[0])?.nom;
  if (!module) return <div className="page"><Vide titre="Ce projet n'a pas encore de module" action={<LienBouton href="#/modele/application">Créer un module</LienBouton>} /></div>;
  const active = Boolean(projet.vues.reprises);
  const groupes: GroupeListe[] = index.modules.filter((m) => m.reprises?.length || m.nom === e?.module).map((m) => ({ cle: m.nom, titre: m.label, lien: `#/modele/reprises/${m.nom}`, lignes: (m.reprises ?? []).map((d) => ({ element: { sorte: 'reprise', module: m.nom, nom: d.nom }, titre: d.label })) }));
  return (
    <>
      <ListeEtFiche titre="Reprises de données" groupes={groupes} actif={e} ajouter={{ libelle: 'Ajouter une reprise', faire: () => fenetre.poser({ sorte: 'creer', module }) }}
        vide={<Vide titre="Aucune reprise"><p>Pour démarrer avec les données de l'ancien outil : un fichier CSV, contrôlé puis repris en une fois.</p></Vide>}>
        {r.invalide ? <Vide titre="Cette adresse ne désigne aucune reprise"><p>Choisissez-en une dans la liste.</p></Vide>
          : e?.sorte === 'reprise' ? <FicheReprise key={`${e.module}:${e.nom}`} element={e} />
            : <ReprisesDuModule key={module} element={{ sorte: 'module', module }} reprises={index.modules.find((m) => m.nom === module)?.reprises ?? []} active={!active && <ReprisesNonActivees module={module} />} />}
      </ListeEtFiche>
      <Fenetres active={active} />
    </>
  );
}
