// Coller des lignes d'un tableur dans les données d'essai d'un objet : chaque colonne cherche le champ de son nom, le
// studio dit ce qu'il ajouterait et ce qu'il laisse de côté, puis tout s'écrit en une saisie.
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useDeferredValue, useRef, type RefObject } from 'react';
import { appeler } from '../../api/client';
import type { Element, Fiche, Operation } from '../../api/types';
import { pluriel } from '../../atelier/base';
import { ChampChoix, ChampTexte } from '../../atelier/champs';
import { Fenetre, Formulaire } from '../../atelier/saisie';

interface Lu { colonnes: { titre: string; champ: string | null; exemple: unknown }[]; champs: { nom: string; label: string; requis?: boolean }[]; lignes: number; operations: Operation[]; ecartees: { ligne: number; raison: string }[]; videes: { ligne: number; raison: string }[]; trop: number }
type Valeurs = { texte: string; colonnes: (string | null)[] | null };

const useLignes = (f: Fiche, v: Valeurs) => useQuery({
  queryKey: ['lignes-collees', f.module, f.nom, v.texte, v.colonnes], enabled: Boolean(v.texte.trim()), staleTime: 0, gcTime: 0, retry: false, placeholderData: keepPreviousData,
  queryFn: () => appeler<Lu>('POST', '/api/objets/lignes', { module: f.module, entite: f.nom, texte: v.texte, ...(v.colonnes ? { colonnes: v.colonnes } : {}) }),
});

const Liste = ({ titre, lignes }: { titre: string; lignes: Lu['ecartees'] }) => lignes.length > 0 && (
  <><p className="aide"><strong>{titre}</strong></p><ul className="lignes">{lignes.slice(0, 5).map((l) => <li key={`${l.ligne}${l.raison}`}>Ligne {l.ligne} : {l.raison}.</li>)}{lignes.length > 5 && <li>Et {lignes.length - 5} autres.</li>}</ul></>
);

export function Coller({ f, element, fermer }: { f: Fiche; element: Element; fermer: () => void }) {
  const lu = useRef<Lu | null>(null); // ce que la page montre est ce qui s'écrit
  return (
    <Fenetre titre={`Coller des lignes : ${f.label}`} fermer={fermer} large>
      <Formulaire<Valeurs> sujet="Lignes collées" element={element} depart={{ texte: '', colonnes: null }} bouton="Ajouter ces lignes" fermer={fermer}
        op={() => (!lu.current ? { erreur: 'Collez d\'abord des lignes, avec leurs titres.' } : lu.current.operations.length ? { operations: lu.current.operations } : { erreur: 'Aucune ligne ne peut être ajoutée telle quelle.' })}>
        {({ v, poser }) => <Corps f={f} v={v} poser={poser} lu={lu} />}
      </Formulaire>
    </Fenetre>
  );
}

function Corps({ f, v, poser, lu }: { f: Fiche; v: Valeurs; poser: (p: Partial<Valeurs>) => void; lu: RefObject<Lu | null> }) {
  const r = useLignes(f, useDeferredValue(v));
  const d = v.texte.trim() && !r.error ? r.data : undefined;
  lu.current = r.isFetching || !d ? null : d;
  const sans = d?.champs.filter((c) => c.requis && !d.colonnes.some((x) => x.champ === c.nom)) ?? [];
  return (
    <>
      <div className="existant-colle"><ChampTexte type="zone" label="Lignes copiées d'un tableur" requis focus valeur={v.texte} changer={(texte) => poser({ texte, colonnes: null })} aide={`Titres compris. Données inventées ou publiques seulement : elles restent dans le projet. Champs : ${(f.champs as { label: string; lecture?: string; type: string }[]).filter((c) => !c.lecture && !['lignes', 'relations'].includes(c.type)).map((c) => c.label).join(', ')}.`} /></div>
      {r.error && <p className="champ-erreur" role="alert">{(r.error as Error).message}.</p>}
      {d && (
        <>
          <div className="champs-cote">{d.colonnes.map((c, i) => <ChampChoix key={`${i}${c.titre}`} label={`Colonne « ${c.titre} »`} valeur={c.champ} vide="Laisser de côté" options={d.champs.map((x) => ({ valeur: x.nom, libelle: x.label }))} changer={(champ) => poser({ colonnes: d.colonnes.map((x, j) => (j === i ? champ : x.champ === champ ? null : x.champ)) })} aide={c.exemple === null ? undefined : `Par exemple : ${String(c.exemple).slice(0, 60)}`} />)}</div>
          <p role="status"><strong>{d.operations.length ? `${pluriel(d.operations.length, 'ligne sera ajoutée', 'lignes seront ajoutées')} sur ${d.lignes}.` : 'Aucune ligne ne peut être ajoutée.'}</strong>{d.trop > 0 && ' Un jeu d\'essai se limite aux 50 premières.'}{sans.length > 0 && ` Aucune colonne ne donne ${sans.map((c) => `« ${c.label} »`).join(', ')}, obligatoire.`}</p>
          <Liste titre="Lignes laissées de côté" lignes={d.ecartees} />
          <Liste titre="Cases laissées vides" lignes={d.videes} />
        </>
      )}
    </>
  );
}
