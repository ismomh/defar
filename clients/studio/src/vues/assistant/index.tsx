// Page « Assistant ».
import { useWeb } from '../../api/etat';
import { LienBouton, Vide } from '../../atelier/base';
import { Page } from '../../gabarits';
import { Conversation } from './Conversation';

export default function Assistant() {
  const w = useWeb();
  return (
    <Page titre="Assistant" phrase="Posez une question sur le modèle, ou décrivez ce qui doit changer : il prépare, vous décidez.">
      {w && !w.assistant ? <Vide titre="L'assistant n'est pas offert ici" action={w.agent && <LienBouton href="/agents">Agents connectés</LienBouton>}><p>Il est éteint sur ce studio, ou vous n'y êtes pas autorisé sur ce projet. {w.agent ? 'Votre propre agent peut préparer des propositions à sa place.' : 'Un responsable peut vous l\'ouvrir.'}</p></Vide> : <Conversation />}
    </Page>
  );
}
