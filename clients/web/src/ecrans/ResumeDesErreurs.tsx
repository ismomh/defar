// Ce qui empêche d'enregistrer, en tête de la fiche : les refus qui ne portent sur aucun champ, puis chaque
// champ à corriger, avec un lien qui y mène, onglet fermé compris (maquette UX-RT, étape 3).
import { useRef } from 'react';
import { Alert } from 'antd';
import type { Entite, MetaApplication } from '../api/types';
import { useApplication } from '../contexte';
import { libelleParDefaut } from '../modele/modele';
import { LienPourquoi } from '../essai/pourquoi';
import type { Formulaire } from './formulaire';

/** « lignes.2.quantite » : « Lignes, ligne 3, Quantité ». */
export function libelleDuChemin(meta: MetaApplication, definition: Entite, chemin: string): string {
  let courante: Entite | undefined = definition;
  return chemin.split('.').map((segment) => {
    if (/^\d+$/.test(segment)) return `ligne ${Number(segment) + 1}`;
    const membre = courante?.members[segment];
    courante = membre?.target ? meta.entities[membre.target] : undefined;
    return membre?.label ?? libelleParDefaut(segment);
  }).join(', ');
}

const SAISISSABLES = 'input:not([type="hidden"]):not([disabled]), textarea:not([disabled]), [role="combobox"], button:not([disabled])';

/** Mène au champ en erreur : ouvre son onglet s'il est fermé, puis y pose le curseur. */
export function allerAuChamp(ecran: Element | null, chemin: string) {
  const [nom = '', rang] = chemin.split('.');
  const champ = ecran?.querySelector<HTMLElement>(`[data-champ="${CSS.escape(nom)}"]`);
  if (!champ) return;
  for (let volet = champ.closest('[role="tabpanel"]'); volet; volet = volet.parentElement?.closest('[role="tabpanel"]') ?? null) {
    if (volet.id) ecran?.querySelector<HTMLElement>(`[role="tab"][aria-controls="${CSS.escape(volet.id)}"][aria-selected="false"]`)?.click();
  }
  window.requestAnimationFrame(() => {
    const ligne = rang === undefined ? null : champ.querySelectorAll('tbody tr.ant-table-row')[Number(rang)];
    const cible = (ligne?.querySelector('.df-cellule:has(.df-erreur)') ?? ligne ?? champ);
    cible.scrollIntoView({ block: 'center' });
    cible.querySelector<HTMLElement>(SAISISSABLES)?.focus({ preventScroll: true });
  });
}

export function ResumeDesErreurs({ formulaire, avecLesChamps }: { formulaire: Formulaire; avecLesChamps: boolean }) {
  const { meta } = useApplication();
  const boite = useRef<HTMLDivElement>(null);
  const { alertes, definition } = formulaire;
  const champs = avecLesChamps ? Object.entries(formulaire.erreurs).filter(([, messages]) => messages.length > 0) : [];
  if (alertes.length + champs.length === 0) return null;
  const n = alertes.length + champs.length;
  const seule = champs.length === 0 && n === 1;
  return (
    <div ref={boite}>
      <Alert
        className="df-alerte-de-tete"
        type="error"
        showIcon
        role="alert"
        title={champs.length ? `${n} point${n > 1 ? 's' : ''} à corriger` : seule ? <>{alertes[0]} <LienPourquoi message={alertes[0]!} /></> : "L'enregistrement est refusé"}
        description={seule ? undefined : (
          <ul>
            {alertes.map((a, i) => <li key={i}>{a} <LienPourquoi message={a} /></li>)}
            {champs.map(([chemin, messages]) => (
              <li key={chemin}>
                <button type="button" className="df-vers-le-champ" onClick={() => allerAuChamp(boite.current?.closest('.df-ecran') ?? null, chemin)}>{libelleDuChemin(meta, definition, chemin)}</button> : {messages.join(' ')} <LienPourquoi champ={chemin} message={messages[0]!} />
              </li>
            ))}
          </ul>
        )}
      />
    </div>
  );
}
