// Page pleine largeur d'une règle qu'on compose : où l'on est, le retour, annuler et enregistrer.
import { LienBouton } from '../../atelier/base';
import { Composeur, type ARegler } from './Composeur';

export function PageComposeur({ titre, sous, retour, ...p }: Omit<ARegler, 'children'> & { titre: string; sous: string; retour: { href: string; libelle: string } }) {
  return (
    <div className="page-composeur">
      <Composeur {...p}>{(gestes) => (
        <header className="atelier-barre">
          <LienBouton href={retour.href} variante="nu" icone="retour">{retour.libelle}</LienBouton>
          <div className="atelier-titre"><h1 tabIndex={-1}>{titre}</h1><p className="aide">{sous}</p></div>
          <div className="gestes">{gestes}</div>
        </header>
      )}</Composeur>
    </div>
  );
}
