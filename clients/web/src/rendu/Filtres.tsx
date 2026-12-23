// Barre d'une liste : recherche, « Filtrer », « Affichage », puis les filtres posés en pastilles modifiables.
import { useState, type ReactNode } from 'react';
import { Badge, Button, Dropdown, Input, Popover, Select } from 'antd';
import { CloseOutlined, FilterOutlined, LoadingOutlined, SearchOutlined } from '@ant-design/icons';
import type { Membre, Reference } from '../api/types';
import { useApplication } from '../contexte';
import { estComplet, libelleDOperateur, operateursDe, sansValeur, sorteDeFiltre, type Filtre, type Operateur } from '../modele/filtres';
import type { FiltreAvance } from '../modele/filtreAvance';
import { libelleDeChemin, resoudreChemin } from '../modele/modele';
import { PastilleAvancee, PhraseDuFiltre } from './FiltreAvance';
import { convertirValeur, SaisieDeValeur, ValeurDeFiltre } from './ValeurDeFiltre';

export interface ProprietesDeBarre {
  entite: Reference | null;
  rechercheProposee: boolean;
  recherche: string;
  chercher(texte: string): void;
  cheminsDeFiltre: string[];
  filtres: Filtre[];
  filtrer(filtres: Filtre[]): void;
  avance: FiltreAvance | null;
  filtrerPlus(avance: FiltreAvance | null): void;
  /** Retire tous les filtres, avancé compris. */
  toutRetirer(): void;
  /** Nombre d'éléments de la liste, dit avec la phrase du filtre avancé. */
  total: number;
  /** Une relecture est en cours, la liste précédente restant affichée. */
  actualisation: boolean;
  /** Réglages d'affichage, à droite. */
  affichage?: ReactNode;
}

const AVANCE = '_avance';

export function BarreDeListe(p: ProprietesDeBarre) {
  const { meta } = useApplication();
  // Filtre dont la valeur reste à choisir : montré, pas encore appliqué.
  const [brouillon, setBrouillon] = useState<Filtre | null>(null);
  const [enEdition, setEnEdition] = useState<string | null>(null);
  const [avanceOuvert, setAvanceOuvert] = useState(false);
  if (!p.rechercheProposee && p.cheminsDeFiltre.length === 0 && !p.affichage) return null;

  const poses = brouillon && !p.filtres.some((f) => f.chemin === brouillon.chemin) ? [...p.filtres, brouillon] : p.filtres;
  const libelle = (chemin: string) => libelleDeChemin(meta, resoudreChemin(meta, p.entite, chemin));
  const poser = (f: Filtre) => {
    if (estComplet(f)) {
      setBrouillon(null);
      p.filtrer(p.filtres.some((x) => x.chemin === f.chemin) ? p.filtres.map((x) => (x.chemin === f.chemin ? f : x)) : [...p.filtres, f]);
    } else {
      setBrouillon(f);
      if (p.filtres.some((x) => x.chemin === f.chemin)) p.filtrer(p.filtres.filter((x) => x.chemin !== f.chemin));
    }
  };
  const retirer = (chemin: string) => {
    setBrouillon(null);
    setEnEdition(null);
    if (p.filtres.some((x) => x.chemin === chemin)) p.filtrer(p.filtres.filter((x) => x.chemin !== chemin));
  };
  const ajouter = (chemin: string) => {
    if (!p.filtres.some((f) => f.chemin === chemin)) {
      const sorte = sorteDeFiltre(meta, resoudreChemin(meta, p.entite, chemin).membre);
      if (!sorte) return;
      setBrouillon({ chemin, operateur: operateursDe(sorte)[0]! });
    }
    setEnEdition(chemin);
  };

  const nombre = p.filtres.length + (p.avance ? 1 : 0);
  return (
    <>
      <div className="df-barre" role="search">
        {p.rechercheProposee ? (
          <Input
            className="df-recherche"
            type="search"
            allowClear
            prefix={<SearchOutlined />}
            placeholder="Rechercher…"
            aria-label="Rechercher dans la liste"
            value={p.recherche}
            onChange={(e) => p.chercher(e.target.value)}
          />
        ) : null}
        {p.cheminsDeFiltre.length ? (
          <Dropdown trigger={['click']} menu={{
            items: [...p.cheminsDeFiltre.map((chemin) => ({ key: chemin, label: libelle(chemin) })), { type: 'divider' as const }, { key: AVANCE, label: 'Filtre avancé (ET / OU)' }],
            onClick: ({ key }) => (key === AVANCE ? setAvanceOuvert(true) : ajouter(key)),
          }}>
            <Button icon={<FilterOutlined aria-hidden />}>
              Filtrer
              {nombre ? <><Badge aria-hidden className="df-nombre-de-filtres" count={nombre} size="small" /><span className="df-masque">, {nombre} filtre{nombre > 1 ? 's' : ''} posé{nombre > 1 ? 's' : ''}</span></> : null}
            </Button>
          </Dropdown>
        ) : null}
        <span className="df-actualisation" role="status">{p.actualisation ? <><LoadingOutlined aria-hidden /> Actualisation…</> : null}</span>
        {p.affichage}
      </div>
      {poses.length || p.avance || avanceOuvert ? (
        <div className="df-filtres" role="group" aria-label="Filtres posés">
          {poses.map((f) => (
            <PastilleDeFiltre
              key={f.chemin}
              filtre={f}
              membre={resoudreChemin(meta, p.entite, f.chemin).membre!}
              libelle={libelle(f.chemin)}
              ouvert={enEdition === f.chemin}
              ouvrir={(o) => {
                setEnEdition(o ? f.chemin : null);
                if (!o && brouillon?.chemin === f.chemin) setBrouillon(null);
              }}
              poser={poser}
              retirer={() => retirer(f.chemin)}
            />
          ))}
          {p.avance || avanceOuvert ? (
            <PastilleAvancee entite={p.entite} chemins={p.cheminsDeFiltre} avance={p.avance} poser={p.filtrerPlus} ouvert={avanceOuvert} ouvrir={setAvanceOuvert} />
          ) : null}
          {nombre ? <Button type="link" size="small" onClick={() => { setBrouillon(null); setEnEdition(null); setAvanceOuvert(false); p.toutRetirer(); }}>Effacer les filtres</Button> : null}
        </div>
      ) : null}
      {p.avance ? <PhraseDuFiltre entite={p.entite} avance={p.avance} filtres={p.filtres} total={p.total} /> : null}
    </>
  );
}

interface ProprietesDePastille {
  filtre: Filtre;
  membre: Membre;
  libelle: string;
  ouvert: boolean;
  ouvrir(ouvert: boolean): void;
  poser(f: Filtre): void;
  retirer(): void;
}

function PastilleDeFiltre({ filtre, membre, libelle, ouvert, ouvrir, poser, retirer }: ProprietesDePastille) {
  const { meta } = useApplication();
  const sorte = sorteDeFiltre(meta, membre)!;
  const operateur = libelleDOperateur(filtre.operateur, sorte);
  const valeur = <ValeurDeFiltre filtre={filtre} membre={membre} />;
  return (
    <span className="df-filtre" data-filtre={filtre.chemin}>
      <Popover
        trigger="click"
        placement="bottomLeft"
        arrow={false}
        open={ouvert}
        onOpenChange={ouvrir}
        destroyOnHidden
        content={<EditeurDeFiltre filtre={filtre} membre={membre} libelle={libelle} poser={poser} retirer={retirer} fermer={() => ouvrir(false)} />}
      >
        <button type="button" className="df-filtre-corps" aria-haspopup="dialog" aria-expanded={ouvert}>
          <span>{libelle}</span> <span>{operateur}</span> {sansValeur(filtre.operateur) ? null : <strong>{estComplet(filtre) ? valeur : '…'}</strong>}
          <span className="df-masque">, modifier ce filtre</span>
        </button>
      </Popover>
      <button type="button" className="df-filtre-retrait" aria-label={`Retirer le filtre ${libelle}`} onClick={retirer}><CloseOutlined aria-hidden /></button>
    </span>
  );
}

function EditeurDeFiltre({ filtre, membre, libelle, poser, retirer, fermer }: Omit<ProprietesDePastille, 'ouvert' | 'ouvrir'> & { fermer(): void }) {
  const { meta } = useApplication();
  const sorte = sorteDeFiltre(meta, membre)!;
  const operateurs = operateursDe(sorte);
  const { operateur, valeur } = filtre;

  return (
    <div className="df-filtre-editeur" role="dialog" aria-label={`Filtre ${libelle}`}>
      <div className="df-filtre-titre">{libelle}</div>
      {operateurs.length > 1 ? (
        <Select<Operateur>
          className="df-liste"
          aria-label={`Opérateur du filtre ${libelle}`}
          value={operateur}
          options={operateurs.map((o) => ({ value: o, label: libelleDOperateur(o, sorte) }))}
          onChange={(o) => poser({ ...filtre, operateur: o, valeur: convertirValeur(operateur, o, valeur) })}
        />
      ) : null}
      <SaisieDeValeur focus filtre={filtre} membre={membre} nom={`Valeur du filtre ${libelle}`} definir={(v) => poser({ ...filtre, valeur: v })} valider={fermer} />
      <div className="df-filtre-pied">
        <Button type="text" size="small" danger onClick={retirer}>Retirer ce filtre</Button>
        <Button size="small" onClick={fermer}>Fermer</Button>
      </div>
    </div>
  );
}
