// Le besoin en schéma (docs/refonte-studio-defar.md, section 5.1, n° 12) : chaque exigence entre ce qui la réalise et ce
// qui la vérifie. L'exigence choisie s'ouvre dessous, avec les mêmes gestes que dans la liste ; tirer un trait relie.
import { useMemo, useState } from 'react';
import { useLecture, useSaisie } from '../../atelier/saisie';
import { ouvrirPanneau } from '../../cadre/route';
import type { Exigence, Hypothese, ScenarioCite } from '../../metier/besoin';
import { Schema } from '../../schema';
import { dessinDuBesoin, exigenceDe, lienTire } from './dessin';
import { BESOIN } from './commun';
import { LigneExigence } from './Exigence';

export function Couverture({ exigences, scenarios, hypotheses, visee }: { exigences: Exigence[]; scenarios: ScenarioCite[]; hypotheses: Hypothese[]; visee: string | null }) {
  const [voulue, setVoulue] = useState<string | null>(visee);
  const [lien, setLien] = useState<string | null>(null);
  const fermee = useLecture();
  const { saisir } = useSaisie(BESOIN);
  const e = exigences.find((x) => x.id === voulue) ?? exigences[0]!;
  const d = useMemo(() => dessinDuBesoin(exigences, e.id), [exigences, e.id]);
  const choisir = (id: string, trait: string | null = null) => { setVoulue(id); setLien(trait); };
  const ouvrir = (id: string) => {
    const b = d.blocs.get(id);
    if (!b) return;
    if ('exigence' in b) choisir(b.exigence);
    else if (b.element) ouvrirPanneau(b.element);
  };
  const relier = (source: string, cible: string) => {
    const x = lienTire(d, source, cible);
    if (!x) return;
    choisir(x.exigence);
    void saisir({ op: 'lierExigence', identifiant: x.exigence, ...x.quoi });
  };
  return (
    <>
      <Schema nom="Besoin couvert" cle="besoin" noeuds={d.noeuds} liens={d.liens} hauteur="clamp(340px, 56vh, 620px)" actif={lien ?? `exigence:${e.id}`} ouvrirNoeud={ouvrir} ouvrirLien={(id) => { const x = exigenceDe(d, id); if (x) choisir(x, id); }} relier={fermee ? undefined : relier}
        legende={<span>{d.entier ? 'À gauche, ce qui réalise ; à droite, ce qui vérifie' : 'Ce qui réalise et vérifie l\'exigence choisie'}</span>} />
      <ul className="exigence-choisie"><LigneExigence key={e.id} e={e} scenarios={scenarios} hypotheses={hypotheses} ouvrir /></ul>
    </>
  );
}
