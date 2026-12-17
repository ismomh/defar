// Mention d'une fiche reprise (marque _import, docs/contrat-api.md, « Reprise de données ») : la reprise, le moment
// et la personne qui l'a appliquée. Maquette UX-R1, écran 14.
import { Tag } from 'antd';
import type { MarqueDeReprise } from '../api/types';
import { useSocle } from '../contexte';
import { formaterInstant } from '../formats/dates';

export function phraseDeLaMarque(marque: MarqueDeReprise, fuseau: string): string {
  const verbe = marque.outcome === 'created' ? 'Repris de' : marque.outcome === 'corrected' ? 'Dossier clos corrigé par' : 'Mis à jour par';
  return `${verbe} « ${marque.label} » le ${formaterInstant(marque.at, fuseau)} par ${marque.by.label}.`;
}

export function MentionDeReprise({ marque }: { marque: MarqueDeReprise }) {
  const { region } = useSocle();
  return (
    <p className="df-reprise-marque" data-outcome={marque.outcome}>
      <Tag>Reprise</Tag> {phraseDeLaMarque(marque, region.fuseau)}
    </p>
  );
}
