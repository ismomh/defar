// Menu « Documents » d'un enregistrement (docs/client-web.md, « Documents » ; docs/conception-documents.md,
// décision 7) : les documents de l'entité que le serveur permet à l'utilisateur sur cet enregistrement
// (_allowed.documents), obtenus à la demande, marqués « Document non définitif ». Un document figé par une
// transition se lit comme le fichier de son attribut, dans la fiche.
import { useState } from 'react';
import { App as AntApp, Button, Dropdown } from 'antd';
import { estErreurApi } from '../api/client';
import type { Enregistrement, MetaApplication, Reference } from '../api/types';
import { useSocle } from '../contexte';
import { telecharger } from '../outils';

/** Documents offerts sur un enregistrement : ceux de l'entité, dans son ordre, que _allowed.documents permet. */
export function documentsOfferts(meta: MetaApplication, entite: Reference, enregistrement: Enregistrement | null): { name: string; label: string }[] {
  const permis = new Set(enregistrement?._allowed?.documents ?? []);
  return (meta.entities[entite]?.documents ?? []).filter((d) => permis.has(d.name));
}

/** Nom du fichier téléchargé : le libellé du document et la désignation de l'enregistrement, sans caractère interdit. */
export function nomDuDocument(libelle: string, enregistrement: Enregistrement): string {
  const designation = enregistrement._display ? ` - ${enregistrement._display}` : '';
  return `${libelle}${designation}`.replace(/[\\/:*?"<>|]+/g, '-').trim() + '.pdf';
}

/** Produit un document et le télécharge ; `enCours` nomme celui qui se prépare. */
export function useDocuments(meta: MetaApplication, entite: Reference): { enCours: string | null; obtenir(enregistrement: Enregistrement, nom: string): Promise<void> } {
  const { api } = useSocle();
  const { message } = AntApp.useApp();
  const [enCours, setEnCours] = useState<string | null>(null);
  const obtenir = async (enregistrement: Enregistrement, nom: string) => {
    const doc = documentsOfferts(meta, entite, enregistrement).find((d) => d.name === nom);
    if (!doc || enCours) return;
    setEnCours(nom);
    try {
      telecharger(await api.document(entite, enregistrement.id, nom), nomDuDocument(doc.label, enregistrement));
    } catch (e) {
      void message.error(`« ${doc.label} » n'a pas pu être produit${estErreurApi(e) && e.detail ? ` : ${e.detail}` : ''}`);
    } finally {
      setEnCours(null);
    }
  };
  return { enCours, obtenir };
}

export function MenuDesDocuments({ meta, entite, enregistrement }: { meta: MetaApplication; entite: Reference; enregistrement: Enregistrement }) {
  const { enCours, obtenir } = useDocuments(meta, entite);
  const offerts = documentsOfferts(meta, entite, enregistrement);
  if (!offerts.length) return null;
  return (
    <div className="df-documents" data-documents={offerts.map((d) => d.name).join(' ')}>
      <Dropdown
        trigger={['click']}
        menu={{ items: offerts.map((d) => ({ key: d.name, label: d.label })), onClick: ({ key }) => void obtenir(enregistrement, String(key)) }}
      >
        <Button loading={enCours !== null} aria-haspopup="menu">Documents</Button>
      </Dropdown>
    </div>
  );
}
