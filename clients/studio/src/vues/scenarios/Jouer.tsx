// « Jouer », « Rejouer », et ce qui empêche ou a arrêté un passage : les mêmes sur la page, la fiche et le besoin.
import { useProjet } from '../../api/requetes';
import { Alerte, Bouton, LienBouton, pluriel } from '../../atelier/base';
import { useMagasin } from '../../magasin';
import { jeu, jouer, TOUS, useScenarios } from './commun';

export function BoutonJouer({ id, deja, simple }: { id: string; deja: boolean; simple?: boolean }) {
  const { enCours } = useMagasin(jeu);
  const erreurs = useProjet().data?.validation.erreurs ?? 0;
  const texte = id === TOUS ? (deja ? 'Tout rejouer' : 'Tout jouer') : deja ? 'Rejouer' : 'Jouer';
  return <Bouton variante={simple ? 'simple' : 'principal'} icone="jouer" isPending={enCours === id} empeche={erreurs ? `Le modèle a ${pluriel(erreurs, 'erreur')} : aucun scénario ne peut se jouer.` : enCours && enCours !== id ? 'Un passage est en cours.' : null} onPress={() => void jouer(id)}>{enCours === id ? 'En cours…' : texte}</Bouton>;
}

export function AlertesDuJeu({ id }: { id: string }) {
  const { arret } = useMagasin(jeu);
  const { data: liste } = useScenarios();
  const n = useProjet().data?.validation.erreurs ?? 0;
  return (
    <>
      {n > 0 && <Alerte ton="attention" titre={`Le modèle a ${pluriel(n, 'erreur')}`} actions={<LienBouton href="#/anomalies?gravite=erreur">{n > 1 ? `Voir les ${n} erreurs` : 'Voir l\'erreur'}</LienBouton>}>Aucun scénario ne peut se jouer tant qu'{n > 1 ? 'elles restent' : 'elle reste'}.</Alerte>}
      {liste?.personnes === 0 && <SansPersonne />}
      {arret && (arret.id === id || arret.id === TOUS || id === TOUS) && <Alerte ton="erreur" titre="Le passage s'est arrêté" fermer={() => jeu.poser((j) => ({ ...j, arret: null }))}>{arret.message}. Vos étapes sont enregistrées, et aucun résultat n'a été gardé.</Alerte>}
    </>
  );
}
export const SansPersonne = () => <Alerte titre="Le jeu d'essai n'a encore personne" actions={<LienBouton href="#/modele/essai">Ajouter une personne et son rôle</LienBouton>}>Un scénario a besoin de quelqu'un qui agit.</Alerte>;
