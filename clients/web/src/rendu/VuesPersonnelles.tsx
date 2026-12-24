// Vues personnelles d'une liste (maquette UX-RT, étape 4) : dire que la liste diffère de sa vue, la rétablir,
// l'enregistrer sous un nom, renommer, mettre à jour, supprimer.
import { useState } from 'react';
import { App, Button, Dropdown, Input, Modal } from 'antd';
import { DownOutlined, MoreOutlined, SaveOutlined } from '@ant-design/icons';
import type { MetaApplication, Reference } from '../api/types';
import { useSocle } from '../contexte';
import { expressionAvancee } from '../modele/filtreAvance';
import { expressionDuFiltre } from '../modele/filtres';
import { resoudreChemin } from '../modele/modele';
import { aGarder, memesReglages, NOM_AU_PLUS, reglagesDe, SANS_REGLAGE, VUES_AU_PLUS, type VuePersonnelle } from '../modele/vuesPersonnelles';
import { affichage, type VueGardee } from '../theme/affichage';
import { useAujourdhui } from './aujourdhui';
import type { ChangerLaListe, EtatDeListe } from './etatDeListe';
import type { VueDeListe } from './vues';

export const AUCUNE_VUE: VueGardee[] = [];

export interface VuesPersonnelles {
  gardees: VueGardee[];
  active: VueGardee | null;
  /** La liste diffère de la vue montrée. */
  modifiee: boolean;
  /** Une condition gardée n'existe plus dans l'application : la vue peut montrer plus qu'avant. */
  reduite: boolean;
  ouvrir(v: VuePersonnelle): void;
  retablir(): void;
  enregistrer(nom: string): void;
  mettreAJour(): void;
  renommer(nom: string): void;
  supprimer(): void;
  /** Raison de refuser un nom, ou null. */
  refus(nom: string, saufActive: boolean): string | null;
  expressionDe(v: VuePersonnelle): unknown;
}

interface Options {
  ref: Reference;
  gardees: VueGardee[];
  etat: EtatDeListe;
  changer: ChangerLaListe;
  admis: { meta: MetaApplication; entite: Reference | null; chemins: string[]; triables: string[]; groupables: string[]; vues: string[] };
  vues: VueDeListe[];
  /** Seule la liste principale d'un écran a des vues personnelles : elle seule garde son état dans l'adresse. */
  principale: boolean;
}

export function useVuesPersonnelles({ ref, gardees, etat, changer, admis, vues, principale }: Options): VuesPersonnelles {
  const { region } = useSocle();
  const aujourdhui = useAujourdhui();
  const active = gardees.find((v) => v.id === etat.perso) ?? null;
  const reference = active ? reglagesDe(admis, active) : null;
  const reglages = { filtres: etat.filtres, avance: etat.avance, tri: etat.tri, groupe: etat.groupe };
  const deLaVue = (v: VuePersonnelle): Partial<EtatDeListe> => {
    const { filtres, avance, tri, groupe, base } = reglagesDe(admis, v);
    return { perso: v.id, vue: base, filtres, avance, tri, groupe, page: 1, ouvert: null };
  };
  return {
    gardees,
    active,
    modifiee: principale && !memesReglages(reglages, reference ?? SANS_REGLAGE),
    reduite: reference?.reduite ?? false,
    ouvrir: (v) => changer((avant) => (avant.perso === v.id ? {} : deLaVue(v))),
    retablir: () => (active ? changer(deLaVue(active)) : changer({ ...SANS_REGLAGE, page: 1 })),
    enregistrer(nom) {
      const v: VueGardee = { id: Array.from(crypto.getRandomValues(new Uint8Array(6)), (o) => o.toString(16).padStart(2, '0')).join(''), nom, base: etat.vue, ...aGarder(reglages) };
      const colonnes = active ? active.colonnes : affichage.lire().ecrans[ref]?.colonnes;
      affichage.garderLaVue(ref, colonnes ? { ...v, colonnes } : v);
      changer({ perso: v.id });
    },
    mettreAJour: () => { if (active) affichage.garderLaVue(ref, { ...active, base: etat.vue, ...aGarder(reglages) }); },
    renommer: (nom) => { if (active) affichage.garderLaVue(ref, { ...active, nom }); },
    supprimer: () => {
      if (!active) return;
      changer({ ...SANS_REGLAGE, perso: null, page: 1 });
      affichage.retirerLaVue(ref, active.id);
    },
    refus(nom, saufActive) {
      const ecrit = nom.trim().toLocaleLowerCase('fr');
      if (!saufActive && gardees.length >= VUES_AU_PLUS) return `Vous avez déjà ${VUES_AU_PLUS} vues sur cette liste : supprimez-en une d'abord.`;
      const pris = [...vues.map((v) => v.label), ...gardees.filter((v) => !saufActive || v !== active).map((v) => v.nom)];
      return pris.some((n) => n.toLocaleLowerCase('fr') === ecrit) ? 'Une vue porte déjà ce nom.' : null;
    },
    expressionDe(v) {
      const { filtres, avance } = reglagesDe(admis, v);
      const contexte = { fuseau: region.fuseau, aujourdhui };
      const termes = [...filtres.map((f) => expressionDuFiltre(f, resoudreChemin(admis.meta, admis.entite, f.chemin).membre, contexte)), expressionAvancee(admis.meta, admis.entite, avance, contexte)].filter((t) => t !== null);
      return termes.length > 1 ? { and: termes } : termes[0] ?? null;
    },
  };
}

/** À droite des onglets : ce qui a changé, et ce qu'on peut faire de la vue. */
export function EtatDeLaVue({ perso, base }: { perso: VuesPersonnelles; base: string | null }) {
  const { message, modal } = App.useApp();
  const [saisie, setSaisie] = useState<'nouvelle' | 'renommer' | null>(null);
  const { active } = perso;
  const supprimer = () => modal.confirm({
    title: `Supprimer la vue « ${active!.nom} » ?`,
    content: "Seuls vos réglages disparaissent ; aucune donnée n'est supprimée.",
    okText: 'Supprimer',
    okButtonProps: { danger: true },
    cancelText: 'Annuler',
    onOk: perso.supprimer,
  });
  const gerer = active ? (
    <Dropdown trigger={['click']} menu={{ items: [{ key: 'renommer', label: 'Renommer…' }, { key: 'supprimer', label: 'Supprimer la vue', danger: true }], onClick: ({ key }) => (key === 'renommer' ? setSaisie('renommer') : supprimer()) }}>
      <Button size="small" type="text" icon={<MoreOutlined aria-hidden />} aria-label={`Gérer la vue ${active.nom}`} />
    </Dropdown>
  ) : null;
  return (
    <div className="df-vue-etat">
      {perso.modifiee ? (
        <>
          <span role="status"><span className="df-vue-point" aria-hidden /> Vue modifiée</span>
          <Button size="small" type="text" onClick={perso.retablir}>Rétablir</Button>
          {active ? (
            <Dropdown
              trigger={['click']}
              menu={{
                items: [{ key: 'maj', label: `Mettre à jour « ${active.nom} »` }, { key: 'nouvelle', label: 'Enregistrer comme nouvelle vue…' }],
                onClick: ({ key }) => {
                  if (key === 'nouvelle') { setSaisie('nouvelle'); return; }
                  perso.mettreAJour();
                  message.success(`Vue « ${active.nom} » mise à jour`);
                },
              }}
            >
              <Button size="small" icon={<SaveOutlined aria-hidden />}>Enregistrer <DownOutlined aria-hidden /></Button>
            </Dropdown>
          ) : <Button size="small" icon={<SaveOutlined aria-hidden />} onClick={() => setSaisie('nouvelle')}>Enregistrer la vue…</Button>}
        </>
      ) : <span className="df-vue-origine">Vue personnelle{base ? ` · d'après « ${base} »` : ''}</span>}
      {gerer}
      {perso.reduite ? <span className="df-vue-reduite" role="alert">Une condition de cette vue n'existe plus dans l'application : la liste peut montrer plus qu'avant.</span> : null}
      {saisie ? (
        <NomDeLaVue
          key={saisie}
          renommer={saisie === 'renommer'}
          initial={saisie === 'renommer' ? active?.nom ?? '' : ''}
          base={base}
          refus={(nom) => perso.refus(nom, saisie === 'renommer')}
          fermer={() => setSaisie(null)}
          valider={(nom) => {
            if (saisie === 'renommer') perso.renommer(nom);
            else {
              perso.enregistrer(nom);
              message.success(`Vue « ${nom} » enregistrée. Elle n'est visible que par vous.`);
            }
            setSaisie(null);
          }}
        />
      ) : null}
    </div>
  );
}

function NomDeLaVue({ renommer, initial, base, refus, fermer, valider }: { renommer: boolean; initial: string; base: string | null; refus(nom: string): string | null; fermer(): void; valider(nom: string): void }) {
  const [nom, setNom] = useState(initial);
  const ecrit = nom.trim();
  const raison = ecrit ? refus(ecrit) : null;
  const pret = ecrit !== '' && raison === null;
  return (
    <Modal open title={renommer ? 'Renommer la vue' : 'Enregistrer comme vue personnelle'} okText={renommer ? 'Renommer' : 'Enregistrer'} cancelText="Annuler" okButtonProps={{ disabled: !pret }} onOk={() => valider(ecrit)} onCancel={fermer} width={420}>
      <label className="df-champ-de-nom">
        <span>Nom de la vue</span>
        <Input autoFocus maxLength={NOM_AU_PLUS} value={nom} status={raison ? 'error' : undefined} aria-invalid={raison !== null} aria-describedby="df-nom-de-vue-aide" onChange={(e) => setNom(e.target.value)} onPressEnter={() => { if (pret) valider(ecrit); }} />
      </label>
      <p id="df-nom-de-vue-aide" className="df-aide-de-nom">
        {raison ? <strong role="alert">{raison}</strong> : null}
        {renommer ? null : <>Elle garde vos filtres, votre tri, votre regroupement et vos colonnes{base ? `, à partir de la vue « ${base} »` : ''}, mais pas votre recherche. Vous seul la voyez, dans ce navigateur. Une vue pour toute l'équipe se demande à l'analyste.</>}
      </p>
    </Modal>
  );
}
