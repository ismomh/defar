// Conteneurs de la fiche : liste compacte du Split View, sélecteur de conteneur, état vide guidé, corbeille des tâches.
import { useEffect, useRef } from 'react';
import { Button, Input, Segmented, Tooltip } from 'antd';
import { SearchOutlined, LayoutOutlined, ColumnWidthOutlined, ExpandOutlined, BorderOuterOutlined, ThunderboltFilled, ArrowRightOutlined, CheckSquareOutlined } from '@ant-design/icons';
import type { Entite } from '../modele';
import { CIRCUIT, AUJOURDHUI, type Persona } from '../donnees';
import { Personne, StatusBadge, Touche } from './petits';
import * as f from '../format';

export type Conteneur = 'peek' | 'centre' | 'split' | 'page';

// Une seule fiche, quatre conteneurs : le même sélecteur dans chacun, le conteneur courant marqué.
export function SelecteurConteneur({ actuel, choisir }: { actuel: Conteneur; choisir: (c: Conteneur) => void }) {
  const options: [Conteneur, string, any][] = [
    ['peek', 'Panneau latéral', <LayoutOutlined />],
    ['centre', 'Au centre', <BorderOuterOutlined />],
    ['split', 'Split View', <ColumnWidthOutlined />],
    ['page', 'Pleine page', <ExpandOutlined />],
  ];
  return (
    <span className="df-selecteur-conteneur" role="group" aria-label="Ouvrir la fiche dans">
      {options.map(([c, libelle, icone]) => (
        <Tooltip key={c} title={c === actuel ? `${libelle} (actuel)` : `Ouvrir : ${libelle.toLowerCase()}`}>
          <Button size="small" type="text" icon={icone} aria-label={libelle} aria-pressed={c === actuel} className={c === actuel ? 'df-conteneur-actuel' : undefined} onClick={() => c !== actuel && choisir(c)} />
        </Tooltip>
      ))}
    </span>
  );
}

interface ListeProps {
  entite: Entite;
  lignes: any[];          // déjà filtrées et triées selon l'état de la liste
  activeId?: string;
  ouvrir: (id: string) => void;
  vues: { cle: string; libelle: string; compte: number }[];
  vue: string;
  setVue: (v: string) => void;
  recherche: string;
  setRecherche: (q: string) => void;
  titre: string;
}

// Liste compacte : une ligne riche par dossier, défilement propre.
export function ListeCompacte(p: ListeProps) {
  const { entite } = p;
  const personne = entite.attributs.find((a) => a.type === 'personne')?.cle;
  const montant = entite.attributs.find((a) => a.type === 'montant')?.cle;
  const date = entite.attributs.find((a) => a.cle === 'dateBesoin')?.cle ?? entite.attributs.find((a) => a.type === 'date')?.cle;
  const refListe = useRef<HTMLDivElement>(null);
  useEffect(() => { refListe.current?.querySelector('.df-ligne-riche-active')?.scrollIntoView({ block: 'nearest' }); }, [p.activeId]);
  return (
    <div className="df-liste-compacte">
      <div className="df-liste-compacte-entete">
        <div className="df-liste-compacte-titre"><h1 className="df-titre-page">{p.titre}</h1><span className="df-compte">{f.pluriel(p.lignes.length, entite.unite)}</span></div>
        {p.vues.length > 1 && <Segmented size="small" block value={p.vue} onChange={(v) => p.setVue(v as string)} options={p.vues.map((v) => ({ value: v.cle, label: `${v.libelle} ${f.nombre(v.compte)}` }))} />}
        <Input size="small" allowClear prefix={<SearchOutlined />} placeholder="Rechercher…" value={p.recherche} onChange={(e) => p.setRecherche(e.target.value)} aria-label="Rechercher dans la liste" />
      </div>
      <div className="df-liste-compacte-corps" ref={refListe} role="listbox" aria-label={p.titre}>
        {p.lignes.length === 0 && (
          <div className="df-etat-vide"><CheckSquareOutlined className="df-etat-vide-icone" aria-hidden /><div className="df-etat-vide-titre">Rien à traiter</div><div className="df-discret">Tous les dossiers de cette vue sont traités.</div></div>
        )}
        {p.lignes.map((r) => (
          <div key={r.id} role="option" tabIndex={0} aria-selected={r.id === p.activeId} data-id={r.id}
            className={`df-ligne-riche${r.id === p.activeId ? ' df-ligne-riche-active' : ''}`}
            onClick={() => p.ouvrir(r.id)}
            onKeyDown={(e) => {
              const el = e.currentTarget as HTMLElement;
              if (e.key === 'Enter') p.ouvrir(r.id);
              else if (e.key === 'ArrowDown') { e.preventDefault(); (el.nextElementSibling as HTMLElement)?.focus(); }
              else if (e.key === 'ArrowUp') { e.preventDefault(); (el.previousElementSibling as HTMLElement)?.focus(); }
            }}>
            <div className="df-ligne-riche-haut">
              {entite.reference && <span className="df-reference">{r[entite.reference]}</span>}
              <span className="df-titre-ligne">{r[entite.titre]}</span>
              {r.urgente && <ThunderboltFilled className="df-urgente" aria-label="Urgente" />}
              <span className="df-espace" />
              {montant && <span className="df-nombre df-ligne-riche-montant">{f.montant(r[montant])}</span>}
            </div>
            <div className="df-ligne-riche-bas">
              {entite.etats && <StatusBadge entite={entite} valeur={r.etat} />}
              {personne && <Personne nom={r[personne]} taille={16} discret />}
              <span className="df-espace" />
              {date && r[date] && <span className="df-discret df-nombre">{entite.attributs.find((a) => a.cle === date)!.libelle} {f.date(r[date])}</span>}
            </div>
          </div>
        ))}
      </div>
      <div className="df-aide-clavier df-discret df-liste-compacte-pied"><Touche>J</Touche><Touche>K</Touche> dossier suivant ou précédent</div>
    </div>
  );
}

// Split View sans sélection : un état vide qui guide, jamais une fiche pleine de tirets.
export function ChoisirADroite({ entite, nombre, premier }: { entite: Entite; nombre: number; premier?: () => void }) {
  return (
    <div className="df-etat-vide df-split-vide">
      <ColumnWidthOutlined className="df-etat-vide-icone" aria-hidden />
      <div className="df-etat-vide-titre">Choisissez {entite.feminin ? 'une' : 'un'} {entite.unite[0]} à gauche</div>
      <div className="df-discret">{nombre > 0 ? `${f.pluriel(nombre, entite.unite)} dans cette vue. La fiche s’affiche ici, et la suivante s’ouvre dès que vous en avez traité une.` : 'Aucun dossier dans cette vue.'}</div>
      {premier && nombre > 0 && <Button type="primary" style={{ marginTop: 12 }} onClick={premier} icon={<ArrowRightOutlined />}>Commencer par la première</Button>}
      <div className="df-discret" style={{ marginTop: 12 }}><Touche>J</Touche> ouvre la première</div>
    </div>
  );
}

const joursDepuis = (d: Date) => Math.max(0, Math.round((AUJOURDHUI.getTime() - d.getTime()) / 864e5));

// Corbeille « Mes tâches » : ce qui attend la personne, groupé par acte, avec l'ancienneté.
export function MesTaches({ demandes, moi, entite, ouvrir, traiterALaSuite }: { demandes: any[]; moi: Persona; entite: Entite; ouvrir: (id: string) => void; traiterALaSuite: () => void }) {
  const groupes = [
    { acte: 'Approuver', detail: (d: any) => `Étape « ${CIRCUIT[d.etape].etape} »`, liste: demandes.filter((d) => d.etat === 'attente' && CIRCUIT[d.etape].qui === moi.nom && d.demandeur !== moi.nom) },
    { acte: 'Commander', detail: () => 'Demande validée, à transformer en commande', liste: demandes.filter((d) => d.etat === 'validee' && moi.cle === 'oumar') },
    { acte: 'Compléter puis soumettre', detail: () => 'Brouillon', liste: demandes.filter((d) => d.etat === 'brouillon' && d.demandeur === moi.nom) },
  ].filter((g) => g.liste.length);
  const total = groupes.reduce((s, g) => s + g.liste.length, 0);
  return (
    <div className="df-taches">
      <div className="df-entete-page">
        <div><h1 className="df-titre-page">Mes tâches</h1><div className="df-compte">{total ? `${f.nombre(total)} ${total > 1 ? 'actes vous attendent' : 'acte vous attend'}` : 'Rien ne vous attend'}</div></div>
        {groupes.some((g) => g.acte === 'Approuver') && <Button type="primary" icon={<ColumnWidthOutlined />} onClick={traiterALaSuite}>Traiter les approbations à la suite</Button>}
      </div>
      {total === 0 && <div className="df-etat-vide"><CheckSquareOutlined className="df-etat-vide-icone" /><div className="df-etat-vide-titre">Vous êtes à jour</div><div className="df-discret">Les nouvelles demandes qui vous attendent apparaîtront ici.</div></div>}
      {groupes.map((g) => {
        const tries = [...g.liste].sort((a, b) => Number(b.urgente) - Number(a.urgente) || a.dateDemande - b.dateDemande);
        return (
          <section key={g.acte} className="df-taches-groupe">
            <h2 className="df-h3">{g.acte} <span className="df-compte-vue">{f.nombre(g.liste.length)}</span></h2>
            <div className="df-cadre-table">
              {tries.slice(0, 8).map((d) => {
                const j = joursDepuis(d._historique[d._historique.length - 1].quand);
                return (
                  <button key={d.id} className="df-tache" onClick={() => ouvrir(d.id)}>
                    <span className="df-tache-principal">
                      <span className="df-reference">{d.reference}</span>
                      <span className="df-titre-ligne">{d.objet}</span>
                      {d.urgente && <span className="df-etiquette-urgente">Urgente</span>}
                    </span>
                    <span className="df-discret df-tache-detail">{g.detail(d)}</span>
                    <Personne nom={d.demandeur} taille={18} discret />
                    <span className="df-nombre df-tache-montant">{f.montant(d.montant)}</span>
                    <span className={`df-tache-attente${j > 7 ? ' df-tache-ancienne' : ''}`}>{j === 0 ? 'aujourd’hui' : `depuis ${j} j`}</span>
                  </button>
                );
              })}
              {tries.length > 8 && <div className="df-tache-plus df-discret">et {f.nombre(tries.length - 8)} autres, dans {entite.pluriel.toLowerCase()} › À traiter</div>}
            </div>
          </section>
        );
      })}
    </div>
  );
}
