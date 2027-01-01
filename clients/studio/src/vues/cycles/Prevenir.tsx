// « Prévenir quelqu'un » après une transition : à qui, et ce que dit le message (docs/conception-delais-et-destinataires.md, D6).
import type { Element, Fiche } from '../../api/types';
import { Formulaire } from '../../atelier/saisie';
import { controlerMessage } from '../../metier/automatismes';
import { ecrireSuite, suitesDeLaTransition, transitionsDe } from '../../metier/cycles';
import { ChampsMessage, MESSAGE_VIDE, type SaisieMessage } from '../../metier/Message';
import { citablesDeLaFiche, destinataireLu, enLibelles } from '../../metier/messages';

export function Prevenir({ f, element, transition, position, fermer, ouvrir }: { f: Fiche; element: Element; transition: string; position?: number; fermer: () => void; ouvrir?: Element }) {
  const citables = citablesDeLaFiche(f.champsDeMessage ?? []);
  const label = transitionsDe(f).find((t) => t.id === transition)?.label ?? transition;
  const s = position === undefined ? null : suitesDeLaTransition(f, transition)[position];
  const depart: SaisieMessage = s ? { a: destinataireLu(s.to), objetMessage: enLibelles(s.message?.objet ?? '', citables), texteMessage: enLibelles(s.message?.texte ?? '', citables) } : MESSAGE_VIDE;
  return (
    <Formulaire<SaisieMessage> sujet={s ? 'Message modifié' : 'Nouveau message'} element={element} bouton={s ? 'Enregistrer' : 'Prévenir'} fermer={fermer} depart={depart} ouvrir={() => ouvrir}
      controler={(v) => controlerMessage(v, citables)} op={(v) => (fiche) => ecrireSuite(fiche ?? f, transition, v, s?.place)}>
      {({ v, poser, erreurs }) => <>
        <p>{s?.message?.partage ? 'D\'autres transitions envoient ce même message : le changer vaut pour elles aussi.' : `Le message part dès que « ${label} » est fait.`}</p>
        <ChampsMessage v={v} changer={poser} erreurs={erreurs} personnes={f.personnes ?? []} roles={f.rolesModule ?? []} citables={citables} invite={citables[0] ? `Votre demande « {{${citables[0].label}}} » est validée` : undefined} />
      </>}
    </Formulaire>
  );
}
