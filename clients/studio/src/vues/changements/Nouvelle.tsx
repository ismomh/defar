// Saisir une proposition en opérations JSON : page de développement, hors du menu, à son adresse (#/nouvelle).
import { useState } from 'react';
import { useIndex, useProjet } from '../../api/requetes';
import { ecrireEnFile } from '../../api/saisies';
import type { Index } from '../../api/types';
import { Bouton, Tableau } from '../../atelier/base';
import { ChampTexte } from '../../atelier/champs';
import { aller } from '../../cadre/route';
import { Page } from '../../gabarits';
import { useFermee } from './commun';

const lire = (texte: string, quoi: string) => { if (!texte.trim()) return []; try { return JSON.parse(texte); } catch (e) { throw new Error(`${quoi} illisibles : ${(e as Error).message}`); } };

/** Exemple tiré du projet ouvert : un attribut, sa précision par hypothèse, un accès. */
export function exempleDe(index: Index) {
  const m: any = index.modules.find((x: any) => x.entites?.length);
  const e = m?.entites[0];
  if (!m || !e) return null;
  const role = m.roles?.[0];
  const ouvertes = new Set((role?.fonctionnalites ?? []).map((x: any) => (typeof x === 'number' ? m.fonctionnalites[x]?.nom : x)));
  const f = m.fonctionnalites?.find((x: any) => !ouvertes.has(x.nom));
  return {
    demande: `On veut pouvoir noter des observations sur chaque ${e.label.toLowerCase()}.`,
    perimetre: JSON.stringify([{ module: m.nom, entite: e.nom }], null, 2),
    operations: JSON.stringify([
      { op: 'ajouterAttribut', module: m.nom, entite: e.nom, attribut: 'observations', definition: { type: 'text', label: 'Observations', maxLength: 500 }, pourquoi: 'pouvoir noter des observations' },
      { op: 'modifierAttribut', module: m.nom, entite: e.nom, attribut: 'observations', changements: { help: 'Visible de tous les utilisateurs' }, pourquoi: 'préciser l\'usage', hypothese: true },
      ...(role && f ? [{ op: 'accorderFonctionnalite', module: m.nom, role: role.nom, fonctionnalite: f.nom, pourquoi: `le rôle ${role.label} doit pouvoir les consulter` }] : []),
    ], null, 2),
  };
}

export default function Nouvelle() {
  const { data: index } = useIndex();
  const { data: projet } = useProjet();
  const fermee = useFermee();
  const [f, setF] = useState({ demande: '', perimetre: '', operations: '' });
  const [refus, setRefus] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);
  const poser = (cle: keyof typeof f) => (v: string) => setF((x) => ({ ...x, [cle]: v }));
  const preparer = async () => {
    setRefus(null);
    setOccupe(true);
    try {
      const p = await ecrireEnFile('/api/propositions', { demande: f.demande, perimetre: lire(f.perimetre, 'périmètre'), operations: lire(f.operations, 'opérations') });
      aller(`#/propositions/${p.id}`);
    } catch (e) { setRefus((e as Error).message); setOccupe(false); }
  };
  const exemple = index && exempleDe(index);
  const p = projet as any;
  const operations: any[] = p?.operationsTypes ?? [];
  const inactives: any[] = (p?.capacites ?? []).filter((c: any) => c.origine === 'catalogue' && !c.activee && c.disponible);
  return (
    <Page titre="Saisir une proposition" phrase="Page de développement, hors du menu : des opérations typées, chacune avec son « pourquoi ». Pour modifier le modèle, utilisez les fiches." principale={exemple && <Bouton onPress={() => setF(exemple)}>Remplir avec un exemple</Bouton>}>
      <form className="saisie-json" noValidate onSubmit={(e) => { e.preventDefault(); void preparer(); }}>
        <ChampTexte label="Demande de l'analyste" valeur={f.demande} changer={poser('demande')} invite="Quand on rejette une réservation, on doit choisir un motif…" />
        <ChampTexte label="Périmètre (JSON)" type="zone" valeur={f.perimetre} changer={poser('perimetre')} aide="Liste de { module } ou { module, entite | fonctionnalite | role | regle | enumeration }" />
        <ChampTexte label="Opérations (JSON)" type="zone" valeur={f.operations} changer={poser('operations')} aide="Chaque opération : op, ses paramètres, pourquoi (obligatoire), hypothese (facultatif)" />
        {refus && <p className="est-faute" role="alert">{refus}</p>}
        <div className="gestes"><Bouton type="submit" variante="principal" isPending={occupe} empeche={fermee}>Préparer la proposition</Bouton></div>
      </form>
      {(operations.length > 0 || inactives.length > 0) && (
        <section className="sous-partie"><h2>Opérations des types d'éléments</h2>
          {operations.length ? <Tableau legende="Opérations des types" lignes={operations} cle={(o) => o.nom} colonnes={[{ cle: 'nom', titre: 'Opération', cellule: (o) => <code>{o.nom}</code> }, { cle: 'label', titre: 'Ce qu\'elle fait', cellule: (o) => o.label }, { cle: 'capacite', titre: 'Capacité', cellule: (o) => o.capacite ?? o.module }]} /> : <p className="aide">Aucune capacité activée n'apporte d'opération.</p>}
          {inactives.length > 0 && <p className="aide">Capacités disponibles non activées, dont les opérations ne sont pas montrées : {inactives.map((c) => `${c.label ?? c.capacite} (${c.capacite})`).join(', ')}. Pour en utiliser une, la proposition l'active d'abord par une ligne activerCapacite (capacite, module, version).</p>}
        </section>
      )}
    </Page>
  );
}
