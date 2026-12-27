// « Documents » : les PDF que l'application remplit depuis un objet (docs/conception-documents.md).
import { useIndex, useProjet } from '../../api/requetes';
import { LienBouton, Silhouette, Vide } from '../../atelier/base';
import { useRoute } from '../../cadre/route';
import { ListeEtFiche, type GroupeListe } from '../../gabarits';
import { fenetre } from './commun';
import { DocumentsNonActives, Fenetres } from './Fenetres';
import { DocumentsDuModule, FicheDocument } from './Fiche';

export default function Documents() {
  const r = useRoute();
  const { data: index } = useIndex();
  const { data: projet } = useProjet();
  const e = r.element;
  if (!index || !projet) return <div className="page"><Silhouette annonce="Lecture des documents…" /></div>;
  const module = e?.module ?? (index.modules.find((m) => m.documents?.length) ?? index.modules[0])?.nom;
  if (!module) return <div className="page"><Vide titre="Ce projet n'a pas encore de module" action={<LienBouton href="#/modele/application">Créer un module</LienBouton>} /></div>;
  const active = Boolean(projet.vues.documents);
  const groupes: GroupeListe[] = index.modules.filter((m) => m.documents?.length || m.nom === e?.module).map((m) => ({ cle: m.nom, titre: m.label, lien: `#/modele/documents/${m.nom}`, lignes: (m.documents ?? []).map((d) => ({ element: { sorte: 'document', module: m.nom, nom: d.nom }, titre: d.label })) }));
  return (
    <>
      <ListeEtFiche titre="Documents" groupes={groupes} actif={e} ajouter={{ libelle: 'Ajouter un document', faire: () => fenetre.poser({ sorte: 'creer', module }) }}
        vide={<Vide titre="Aucun document"><p>Un bon, une attestation, un reçu : un PDF que l'application remplit depuis un objet.</p></Vide>}>
        {r.invalide ? <Vide titre="Cette adresse ne désigne aucun document"><p>Choisissez-en un dans la liste.</p></Vide>
          : e?.sorte === 'document' ? <FicheDocument key={`${e.module}:${e.nom}`} element={e} />
            : <DocumentsDuModule key={module} element={{ sorte: 'module', module }} documents={index.modules.find((m) => m.nom === module)?.documents ?? []} active={!active && <DocumentsNonActives module={module} />} />}
      </ListeEtFiche>
      <Fenetres active={active} />
    </>
  );
}
