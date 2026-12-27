// Une capacité du projet qui n'est pas activée : ce qu'elle apporte, et le geste qui l'active dans le brouillon.
import type { Element } from '../api/types';
import { Alerte, Bouton } from '../atelier/base';
import { useLecture, useSaisie } from '../atelier/saisie';
import type { AFaire } from '../api/saisies';

export function NonActivee({ module, titre, texte, op }: { module: string; titre: string; texte: string; op: AFaire }) {
  const element: Element = { sorte: 'module', module };
  const { occupe, saisir } = useSaisie(element);
  const fermee = useLecture();
  return <Alerte titre={titre} actions={!fermee && <Bouton icone="coche" isPending={occupe} onPress={() => void saisir(op)}>Activer dans le brouillon</Bouton>}><p>{texte}</p></Alerte>;
}
