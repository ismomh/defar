// Un message, saisi partout de la même façon : à qui, son objet, son texte, et les champs qu'on y insère.
import { useRef } from 'react';
import { useLecture } from '../atelier/saisie';
import { ChampChoix, ChampTexte } from '../atelier/champs';
import { optionsDestinataires, type Citable, type Destinataire } from './messages';

export interface SaisieMessage { a: Destinataire | null; objetMessage: string; texteMessage: string }
export const MESSAGE_VIDE: SaisieMessage = { a: null, objetMessage: '', texteMessage: '' };

export function ChampsMessage({ v, changer, erreurs, personnes, roles, citables, invite }: { v: SaisieMessage; changer: (p: Partial<SaisieMessage>) => void; erreurs: Record<string, string>; personnes?: any[]; roles: any[]; citables: Citable[]; invite?: string }) {
  const lecture = useLecture();
  const zone = useRef<HTMLDivElement>(null);
  // Là où l'on écrivait en dernier : dans l'objet ou dans le texte, à l'endroit du curseur.
  const place = useRef<{ dans: 'objetMessage' | 'texteMessage'; a: number } | null>(null);
  const noter = () => {
    const e = document.activeElement as HTMLInputElement | null;
    if (!e || !zone.current?.contains(e) || !('selectionStart' in e)) return;
    place.current = { dans: e.closest('[data-objet]') ? 'objetMessage' : 'texteMessage', a: e.selectionStart ?? e.value.length };
  };
  const inserer = (c: Citable) => {
    const p = place.current ?? { dans: 'texteMessage' as const, a: v.texteMessage.length };
    const t = v[p.dans];
    const mot = `{{${c.label}}}`;
    changer({ [p.dans]: `${t.slice(0, p.a)}${mot}${t.slice(p.a)}` });
    place.current = { dans: p.dans, a: p.a + mot.length };
  };
  return (
    <>
      <ChampChoix label="Prévenir" requis valeur={v.a} erreur={erreurs.a} options={optionsDestinataires(personnes, roles)} changer={(a) => changer({ a })} />
      <div ref={zone} className="formulaire-champs" onFocus={noter} onSelect={noter} onInput={noter} onKeyUp={noter}>
        <div data-objet=""><ChampTexte label="Objet du message" requis valeur={v.objetMessage} erreur={erreurs.objetMessage} invite={invite} changer={(objetMessage) => changer({ objetMessage })} /></div>
        <ChampTexte label="Texte du message" type="zone" valeur={v.texteMessage} erreur={erreurs.texteMessage} changer={(texteMessage) => changer({ texteMessage })} />
      </div>
      {!lecture && citables.length > 0 && <ChampChoix label="Insérer un champ" valeur={null} vide="Choisir un champ…" options={citables.map((c) => ({ valeur: c.mot, libelle: c.label }))} changer={(mot) => { const c = citables.find((x) => x.mot === mot); if (c) inserer(c); }} aide="Il se place là où vous écriviez. L'application y met la valeur de la fiche." />}
    </>
  );
}
