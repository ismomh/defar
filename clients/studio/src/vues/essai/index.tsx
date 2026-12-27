// « Jeu d'essai » : qui essaie l'application, à quelle date, et avec quels enregistrements. Rien n'en part en
// production, sauf les données de référence, dites comme telles.
import { useFiche } from '../../api/requetes';
import type { Element } from '../../api/types';
import { pluriel, Vide } from '../../atelier/base';
import { useRoute } from '../../cadre/route';
import { ListeEtFiche, SelonFiche, type GroupeListe } from '../../gabarits';
import { Donnees } from './Donnees';
import { ESSAI, Personnes } from './Personnes';

export default function Essai() {
  const r = useRoute();
  const requete = useFiche(ESSAI);
  return (
    <SelonFiche requete={requete}>{(f) => {
      const groupes: GroupeListe[] = [{ cle: '@personnes', titre: 'Personnes', lignes: [{ element: ESSAI, titre: 'Personnes et date', detail: pluriel(f.personas.length, 'personne') }] }];
      for (const o of f.objets) {
        let g = groupes.find((x) => x.cle === o.module);
        if (!g) { g = { cle: o.module, titre: o.moduleLabel, lignes: [] }; groupes.push(g); }
        g.lignes.push({ element: { sorte: 'donnees', module: o.module, nom: o.nom }, titre: o.label, detail: o.nombre ? pluriel(o.nombre, 'enregistrement') : 'Vide' });
      }
      return (
        <ListeEtFiche resume titre="Jeu d'essai" groupes={groupes} actif={r.element} vide={null}>
          {r.invalide ? <Vide titre="Cette adresse ne désigne aucun objet"><p>Choisissez-en un dans la liste.</p></Vide>
            : r.element?.sorte === 'donnees' ? <Donnees key={r.adresse} element={r.element as Element} /> : <Personnes f={f} />}
        </ListeEtFiche>
      );
    }}</SelonFiche>
  );
}
