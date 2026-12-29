// « Cycles de vie » : le schéma d'un cycle en grand, ou la liste et la fiche, au choix retenu de la personne
// (docs/refonte-studio-defar.md, section 6).
import { useEffect } from 'react';
import { adresseDe, avecVue } from '../../../../../src/studio/adresses.js';
import { useIndex } from '../../api/requetes';
import type { Element } from '../../api/types';
import { Bouton, pluriel, Silhouette, Vide } from '../../atelier/base';
import { aller, useRoute } from '../../cadre/route';
import { ListeEtFiche, type GroupeListe } from '../../gabarits';
import { useVueSchema } from '../../schema';
import { fenetre } from './commun';
import { FicheCycle } from './Fiche';
import { Fenetres } from './Formulaires';
import { Modeles } from './Modeles';
import { SchemaDuCycle } from './SchemaCycle';

export default function Cycles() {
  const r = useRoute();
  const { data: index } = useIndex();
  const e = r.element?.sorte === 'cycle' ? r.element : null;
  const modules = index?.modules ?? [];
  const groupes: GroupeListe[] = modules.map((m) => ({ cle: m.nom, titre: m.label, lignes: (m.fonctionnalites ?? []).flatMap((f) => (f.cycles ?? []).map((c) => ({ element: { sorte: 'cycle', module: m.nom, fonctionnalite: f.nom, nom: c.nom }, titre: c.label, detail: `${f.label} · ${pluriel(c.etats ?? 0, 'état')}` }))) })).filter((g) => g.lignes.length);
  const tous = groupes.flatMap((g) => g.lignes);
  const modeles = r.requete.get('vue') === 'modeles';
  const { vue, segmente } = useVueSchema('cycles', matchMedia('(max-width: 720px)').matches ? 'liste' : 'schema', {
    demandee: r.schema, autres: [{ valeur: 'modeles', libelle: 'Modèles', icone: 'copier', faire: () => aller('#/modele/cycles?vue=modeles') }],
    surChoix: (v) => { if (modeles || (v === 'liste' && r.schema)) aller(avecVue(modeles ? '#/modele/cycles' : r.adresse, null) as string); },
  });
  // Sans cycle dans l'adresse, le schéma s'ouvre sur le premier, du module demandé s'il y en a un.
  const duModule = r.element?.module ? tous.find((l) => l.element.module === r.element!.module) : undefined;
  const premier = !modeles && vue === 'schema' && !e && !r.invalide && index ? (duModule ?? (r.element ? undefined : tous[0]))?.element ?? null : null;
  const vers = premier ? adresseDe(premier) : null;
  useEffect(() => { if (vers) aller(vers, { remplacer: true }); }, [vers]);
  if (modeles) return <Modeles choix={segmente('modeles')} />;
  if (!index || vers) return <div className="page"><Silhouette annonce="Lecture des cycles de vie…" /></div>;
  const module = r.element?.module ?? modules[0]?.nom;
  const creer = () => (module ? fenetre.poser({ sorte: 'cycle', module }) : aller('#/modele/application'));
  if (vue === 'schema' && e) {
    const options = groupes.flatMap((g) => g.lignes.map((l) => ({ valeur: adresseDe(l.element), libelle: l.titre, ...(groupes.length > 1 ? { detail: g.titre } : {}) })));
    return <><SchemaDuCycle key={adresseDe(e)} element={e as Element} panneau={r.panneau} choix={segmente('schema')} cycles={options} /><Fenetres /></>;
  }
  return (
    <>
      <ListeEtFiche titre="Cycles de vie" groupes={groupes} actif={e} tete={<div className="liste-choix-vue">{segmente('liste')}</div>} ajouter={{ libelle: 'Créer un cycle de vie', faire: creer }}
        vide={<Vide titre="Aucun cycle de vie"><p>Un cycle dit par quels états passe une fiche, et qui la fait avancer : brouillon, soumise, validée.</p></Vide>}>
        {e ? <FicheCycle key={adresseDe(e)} element={e} />
          : r.invalide ? <Vide titre="Cette adresse ne désigne aucun cycle de vie"><p>Choisissez-en un dans la liste.</p></Vide>
            : <Vide titre={tous.length ? 'Choisissez un cycle de vie' : 'Faites suivre des étapes à une demande'} action={<Bouton variante="principal" icone="plus" onPress={creer}>Créer un cycle de vie</Bouton>}><p>{tous.length ? 'Sa fiche s\'ouvre ici : ses transitions, ses états, ses approbations et qui y a droit.' : 'Un cycle de vie dit par quels états passe un objet, qui le fait avancer et qui l\'approuve.'}</p></Vide>}
      </ListeEtFiche>
      <Fenetres />
    </>
  );
}
