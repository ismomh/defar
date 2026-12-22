// Filtre avancé d'une liste (maquette UX-RT, étape 4) : sa pastille, son éditeur et sa phrase en clair.
import { Fragment, useState, type ReactNode } from 'react';
import { Button, Popover, Select } from 'antd';
import { CloseOutlined, DeleteOutlined, PartitionOutlined, PlusOutlined } from '@ant-design/icons';
import type { Reference } from '../api/types';
import { useApplication } from '../contexte';
import { conditionInitiale, conditionsDe, CONDITIONS_AU_PLUS, estSousGroupe, sansIncomplets, SOUS_GROUPES_AU_PLUS, type FiltreAvance, type Lien, type SousGroupe } from '../modele/filtreAvance';
import { estComplet, libelleDOperateur, operateursDe, sansValeur, sorteDeFiltre, type Filtre, type Operateur } from '../modele/filtres';
import { libelleDeChemin, resoudreChemin } from '../modele/modele';
import { convertirValeur, SaisieDeValeur, ValeurDeFiltre } from './ValeurDeFiltre';

/** Le filtre en cours d'écriture : chaque ligne garde un numéro, pour que retirer l'une ne déplace pas la saisie des autres. */
type Ligne = Filtre & { n: number };
type Bloc = { n: number; lien: Lien; termes: Ligne[] };
interface Brouillon { lien: Lien; termes: (Ligne | Bloc)[] }
let numero = 0;
const numeroter = (f: Filtre): Ligne => ({ ...f, n: (numero += 1) });
const estBloc = (t: Ligne | Bloc): t is Bloc => estSousGroupe(t as Filtre | SousGroupe);
const enBrouillon = (a: FiltreAvance): Brouillon => ({ lien: a.lien, termes: a.termes.map((t) => (estSousGroupe(t) ? { n: (numero += 1), lien: t.lien, termes: t.termes.map(numeroter) } : numeroter(t))) });
const sansNumero = ({ n: _, ...f }: Ligne): Filtre => f;
const enFiltre = (b: Brouillon): FiltreAvance => ({ lien: b.lien, termes: b.termes.map((t) => (estBloc(t) ? { lien: t.lien, termes: t.termes.map(sansNumero) } : sansNumero(t))) });

const LIENS: { value: Lien; label: string }[] = [{ value: 'et', label: 'toutes' }, { value: 'ou', label: 'au moins une' }];

interface ProprietesDePastille {
  entite: Reference | null;
  chemins: string[];
  avance: FiltreAvance | null;
  poser(avance: FiltreAvance | null): void;
  ouvert: boolean;
  ouvrir(ouvert: boolean): void;
}

export function PastilleAvancee({ entite, chemins, avance, poser, ouvert, ouvrir }: ProprietesDePastille) {
  const nombre = avance ? conditionsDe(avance).length : 0;
  const effacer = () => { ouvrir(false); poser(null); };
  return (
    <span className="df-filtre" data-filtre-avance>
      <Popover
        trigger="click"
        placement="bottomLeft"
        arrow={false}
        open={ouvert}
        onOpenChange={ouvrir}
        destroyOnHidden
        content={<Editeur entite={entite} chemins={chemins} avance={avance} poser={poser} effacer={effacer} fermer={() => ouvrir(false)} />}
      >
        <button type="button" className="df-filtre-corps" aria-haspopup="dialog" aria-expanded={ouvert}>
          <PartitionOutlined aria-hidden /> <span>Filtre avancé</span> <strong>{nombre ? `${nombre} condition${nombre > 1 ? 's' : ''}` : '…'}</strong>
          <span className="df-masque">, modifier ce filtre</span>
        </button>
      </Popover>
      <button type="button" className="df-filtre-retrait" aria-label="Retirer le filtre avancé" onClick={effacer}><CloseOutlined aria-hidden /></button>
    </span>
  );
}

function Editeur({ entite, chemins, avance, poser, effacer, fermer }: Omit<ProprietesDePastille, 'ouvert' | 'ouvrir'> & { effacer(): void; fermer(): void }) {
  const { meta } = useApplication();
  const nouvelle = () => { const f = conditionInitiale(meta, entite, chemins); return f ? [numeroter(f)] : []; };
  const [b, setB] = useState<Brouillon>(() => (avance ? enBrouillon(avance) : { lien: 'et', termes: nouvelle() }));
  // Une condition à remplir reste à l'écran ; la liste ne reçoit que ce qui est complet.
  const changer = (suivant: Brouillon) => {
    setB(suivant);
    const complet = sansIncomplets(enFiltre(suivant));
    if (JSON.stringify(complet) !== JSON.stringify(sansIncomplets(enFiltre(b)))) poser(complet);
  };
  const remplacer = (n: number, par: (Ligne | Bloc)[]) => changer({ ...b, termes: b.termes.flatMap((t) => (t.n === n ? par : [t])) });
  const plein = conditionsDe(enFiltre(b)).length >= CONDITIONS_AU_PLUS;
  const complet = sansIncomplets(enFiltre(b));

  const lignes = (termes: (Ligne | Bloc)[], lien: Lien, garder: (n: number, par: (Ligne | Bloc)[]) => void) => termes.map((t, i) => {
    const mot = i === 0 ? 'Où' : lien;
    if (!estBloc(t)) return <Condition key={t.n} entite={entite} chemins={chemins} ligne={t} mot={mot} changer={(l) => garder(t.n, [l])} retirer={() => garder(t.n, [])} />;
    const bloc = (termesDuBloc: Ligne[]) => remplacer(t.n, termesDuBloc.length ? [{ ...t, termes: termesDuBloc }] : []);
    return (
      <div key={t.n} className="df-condition-groupe" role="group" aria-label="Groupe de conditions">
        <div className="df-condition-groupe-tete">
          <span className="df-condition-mot">{mot}</span>
          <Select<Lien> size="small" variant="filled" popupMatchSelectWidth={false} aria-label="Lien du groupe" value={t.lien} options={LIENS} onChange={(l) => remplacer(t.n, [{ ...t, lien: l }])} />
          <span>{t.lien === 'et' ? 'ces' : 'de ces'} conditions :</span>
          <Button size="small" type="text" icon={<DeleteOutlined aria-hidden />} aria-label="Retirer ce groupe" onClick={() => remplacer(t.n, [])} />
        </div>
        {lignes(t.termes, t.lien, (n, par) => bloc(t.termes.flatMap((x) => (x.n === n ? par as Ligne[] : [x]))))}
        <Button size="small" type="link" icon={<PlusOutlined aria-hidden />} disabled={plein} onClick={() => bloc([...t.termes, ...nouvelle()])}>Ajouter une condition au groupe</Button>
      </div>
    );
  });

  return (
    <div className="df-filtre-avance" role="dialog" aria-label="Filtre avancé">
      <div className="df-filtre-titre">Filtre avancé</div>
      <div>
        Afficher ce qui remplit{' '}
        <Select<Lien> size="small" variant="filled" popupMatchSelectWidth={false} aria-label="Lien des conditions" value={b.lien} options={LIENS} onChange={(lien) => changer({ ...b, lien })} />
        {b.lien === 'et' ? ' les' : ' des'} conditions suivantes :
      </div>
      <div className="df-conditions">{lignes(b.termes, b.lien, remplacer)}</div>
      <div className="df-condition-ajouts">
        <Button size="small" icon={<PlusOutlined aria-hidden />} disabled={plein} onClick={() => changer({ ...b, termes: [...b.termes, ...nouvelle()] })}>Ajouter une condition</Button>
        <Button size="small" icon={<PartitionOutlined aria-hidden />} disabled={plein || b.termes.filter(estBloc).length >= SOUS_GROUPES_AU_PLUS} onClick={() => changer({ ...b, termes: [...b.termes, { n: (numero += 1), lien: b.lien === 'et' ? 'ou' : 'et', termes: [...nouvelle(), ...nouvelle()] }] })}>Ajouter un groupe</Button>
      </div>
      <div className="df-filtre-lecture"><span>En clair : </span>{complet ? <Phrase entite={entite} lien={complet.lien} termes={complet.termes} /> : 'aucune condition remplie'}</div>
      <div className="df-filtre-pied">
        <Button type="text" size="small" danger onClick={effacer}>Effacer le filtre avancé</Button>
        <Button size="small" onClick={fermer}>Fermer</Button>
      </div>
    </div>
  );
}

function Condition({ entite, chemins, ligne, mot, changer, retirer }: { entite: Reference | null; chemins: string[]; ligne: Ligne; mot: string; changer(l: Ligne): void; retirer(): void }) {
  const { meta } = useApplication();
  const membreDe = (chemin: string) => resoudreChemin(meta, entite, chemin).membre!;
  const libelle = (chemin: string) => libelleDeChemin(meta, resoudreChemin(meta, entite, chemin));
  const membre = membreDe(ligne.chemin);
  const sorte = sorteDeFiltre(meta, membre)!;
  const nom = libelle(ligne.chemin);
  return (
    <div className="df-condition" role="group" aria-label={`Condition sur ${nom}`}>
      <span className="df-condition-mot">{mot}</span>
      <Select size="small" aria-label="Champ" showSearch={{ optionFilterProp: 'label' }} value={ligne.chemin} options={chemins.map((c) => ({ value: c, label: libelle(c) }))} onChange={(chemin) => changer({ n: ligne.n, chemin, operateur: operateursDe(sorteDeFiltre(meta, membreDe(chemin))!)[0]! })} />
      <Select<Operateur> size="small" aria-label="Opérateur" value={ligne.operateur} options={operateursDe(sorte).map((o) => ({ value: o, label: libelleDOperateur(o, sorte) }))} onChange={(operateur) => changer({ ...ligne, operateur, valeur: convertirValeur(ligne.operateur, operateur, ligne.valeur) })} />
      <div className="df-condition-valeur"><SaisieDeValeur key={`${ligne.chemin} ${ligne.operateur}`} filtre={ligne} membre={membre} nom={`Valeur de ${nom}`} definir={(valeur) => changer({ ...ligne, valeur })} valider={() => undefined} /></div>
      <Button size="small" type="text" icon={<DeleteOutlined aria-hidden />} aria-label={`Retirer la condition sur ${nom}`} onClick={retirer} />
    </div>
  );
}

/** Conditions en clair : « État est En attente et (Site est Dakar ou Montant ≥ 1 000 000) ». */
function Phrase({ entite, lien, termes }: { entite: Reference | null; lien: Lien; termes: (Filtre | SousGroupe)[] }) {
  const { meta } = useApplication();
  const une = (f: Filtre): ReactNode => {
    const resolu = resoudreChemin(meta, entite, f.chemin);
    if (!resolu.membre || !estComplet(f)) return null;
    const sorte = sorteDeFiltre(meta, resolu.membre)!;
    return <>{libelleDeChemin(meta, resolu)} {libelleDOperateur(f.operateur, sorte)}{sansValeur(f.operateur) ? null : <> <ValeurDeFiltre filtre={f} membre={resolu.membre} /></>}</>;
  };
  return (
    <>
      {termes.map((t, i) => {
        const seul = estSousGroupe(t) && t.termes.length === 1;
        return (
          <Fragment key={i}>
            {i ? ` ${lien} ` : null}
            {!estSousGroupe(t) ? une(t) : <>{seul ? null : '('}<Phrase entite={entite} lien={t.lien} termes={t.termes} />{seul ? null : ')'}</>}
          </Fragment>
        );
      })}
    </>
  );
}

/** Ce que la liste montre, filtres en pastilles compris. */
export function PhraseDuFiltre({ entite, avance, filtres, total }: { entite: Reference | null; avance: FiltreAvance; filtres: Filtre[]; total: number }) {
  const { meta } = useApplication();
  const nom = entite ? meta.entities[entite]?.label : undefined;
  const unite = (total > 1 ? nom?.plural : nom?.singular)?.toLowerCase() ?? (total > 1 ? 'éléments' : 'élément');
  const ou = avance.lien === 'ou' && conditionsDe(avance).length > 1 && filtres.length > 0;
  return (
    <p className="df-filtre-phrase">
      <span>Affiché : </span>{total} {unite} où {ou ? '(' : null}<Phrase entite={entite} lien={avance.lien} termes={avance.termes} />{ou ? ')' : null}
      {filtres.length ? <> et <Phrase entite={entite} lien="et" termes={filtres} /></> : null}
    </p>
  );
}
