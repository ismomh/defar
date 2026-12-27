// Onglet « Connexion et courriels » : l'objet qui décrit les personnes, le service qui les reconnaît, et ce que dit
// un courriel.
import { useState } from 'react';
import { adresseDe } from '../../../../../src/studio/adresses.js';
import type { Fiche as TypeFiche } from '../../api/types';
import { Bouton, Ligne, Marque } from '../../atelier/base';
import { ChoixPhrases } from '../../atelier/champs';
import { useLecture, useSaisie } from '../../atelier/saisie';
import { Partie } from '../../gabarits';
import { APPLICATION, fenetre } from './commun';

const SERVICES: Record<string, string> = { keycloak: 'Keycloak', oidc: 'Un autre service OpenID Connect', ldap: 'Un annuaire LDAP', database: 'Des comptes en base' };

function SansPersonnes({ f }: { f: TypeFiche }) {
  const fermee = useLecture();
  const catalogue = f.catalogue.some((c: any) => !c.capacite && c.version);
  if (!f.modules.length) return <><p>Aucun objet ne décrit encore les personnes. Créez d'abord un module.</p>{!fermee && <div className="gestes"><Bouton onPress={() => fenetre.poser({ sorte: 'module' })}>Créer un module</Bouton></div>}</>;
  return (
    <><p>Aucun objet ne décrit encore les personnes. Utilisez un module du catalogue qui les apporte, ou créez un objet avec un identifiant unique et obligatoire et un courriel.</p>
      {catalogue && !fermee && <div className="gestes"><Bouton onPress={() => fenetre.poser({ sorte: 'catalogue' })}>Utiliser un module du catalogue…</Bouton></div>}</>
  );
}

function QuiSeConnecte({ f }: { f: TypeFiche }) {
  const c = f.connexion;
  const fermee = useLecture();
  const p = f.personnes.find((x: any) => x.entite === c?.entite && x.login === c?.login);
  const choisir = () => fenetre.poser({ sorte: 'connexion' });
  if (!c?.entite && f.personnes.length) return <Partie id="connexion" titre="Qui se connecte" estVide vide="Pas encore dit : personne ne peut ouvrir l'application." outils={!fermee && <Bouton petit onPress={choisir}>Choisir…</Bouton>} />;
  return (
    <Partie id="connexion" titre="Qui se connecte" outils={c?.entite && !c.reglee && !fermee && <Bouton petit variante="nu" onPress={choisir}>Changer…</Bouton>}>
      {!c?.entite ? <SansPersonnes f={f} /> : <div>
        <Ligne label="Les personnes"><p>{p ? `${p.objet}, du module ${p.moduleLabel}` : c.entite}</p></Ligne>
        <Ligne label="Reconnues par"><p>{p?.champ ?? c.login}</p></Ligne>
        {SERVICES[c.fournisseur] && <Ligne label="Service de connexion"><p>{SERVICES[c.fournisseur]}</p></Ligne>}
        {c.reglee && <p className="aide">Des réglages particuliers du service de connexion sont écrits : ce choix ne se change pas ici.</p>}
        <p className="aide">Pour essayer sans vraiment se connecter, choisissez une personne du <a href={adresseDe({ sorte: 'jeuEssai' })!}>jeu d'essai</a>.</p>
      </div>}
    </Partie>
  );
}

function Courriels({ f }: { f: TypeFiche }) {
  const { occupe, saisir } = useSaisie(APPLICATION);
  const fermee = useLecture();
  // Le choix se montre fait dès le geste, et revient en arrière s'il est refusé.
  const [attente, setAttente] = useState<string | null>(null);
  const choisir = (contenu: string) => { setAttente(contenu); void saisir({ op: 'reglerCourriels', contenu }).finally(() => setAttente(null)); };
  return (
    <Partie id="courriels" titre="Courriels">
      <p className="app-sous">Une notification peut aussi partir par courriel, si le serveur de l'application est relié à une messagerie.</p>
      <fieldset className="app-phrases" disabled={Boolean(fermee) || occupe}>
        <ChoixPhrases label="Ce que dit un courriel" valeur={attente ?? (f.courriels as string)} changer={choisir} options={[
          { valeur: 'full', phrase: <>Le texte complet de la notification <Marque>Par défaut</Marque></>, aide: 'Par exemple : « Une demande de 450 000 F attend votre visa. »' },
          { valeur: 'notice', phrase: 'Un simple avis, sans aucune donnée', aide: 'Il dit qu\'une notification attend dans l\'application. La personne se connecte pour la lire.' },
        ]} />
      </fieldset>
    </Partie>
  );
}

export const Connexion = ({ f }: { f: TypeFiche }) => <><QuiSeConnecte f={f} /><Courriels f={f} /></>;
