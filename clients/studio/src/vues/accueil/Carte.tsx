// Carte du projet : ses modules et ce qui les relie, porte d'entrée vers leurs objets (docs/refonte-studio-defar.md,
// section 5.1, n° 9).
import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { appeler } from '../../api/client';
import { Silhouette, pluriel } from '../../atelier/base';
import { Case } from '../../atelier/champs';
import { aller } from '../../cadre/route';
import { adresseDuModule, usagesEnMots, type Carte as Donnees, type ModuleCarte } from '../../metier/accueil';
import { Schema, useVueSchema, type LienSchema, type NoeudSchema } from '../../schema';

const contenu = (n: ModuleCarte) => [pluriel(n.objets ?? 0, 'objet'), pluriel(n.fonctionnalites ?? 0, 'fonctionnalité'), pluriel(n.ecrans ?? 0, 'écran')];
/** Au-delà, les modules du catalogue, dont tous dépendent, cachent le dessin : ils attendent qu'on les demande. */
const AVEC_CATALOGUE = 4;

export function dessinDeLaCarte(d: Donnees, catalogue: boolean): { noeuds: NoeudSchema[]; liens: LienSchema[] } {
  const vus = d.noeuds.filter((n) => catalogue || !n.voisin);
  const nom = new Map(vus.map((n) => [n.id, n.label]));
  return {
    noeuds: vus.map((n) => ({ id: n.id, titre: n.label, sorte: 'Module', ...(n.voisin ? { estompe: true, detail: `Catalogue${n.version ? `, version ${n.version}` : ''}` } : { detail: `${pluriel(n.objets ?? 0, 'objet')}, ${pluriel(n.ecrans ?? 0, 'écran')}` }) })),
    liens: d.liens.filter((l) => nom.has(l.source) && nom.has(l.cible)).map((l) => { const u = usagesEnMots(l); return { id: l.id, source: l.source, cible: l.cible, ...(u ? { libelle: u } : { pointille: true }), phrase: `${nom.get(l.source)} s'appuie sur ${nom.get(l.cible)}${u ? ` : ${u}` : ''}` }; }),
  };
}

export function Carte() {
  const { data } = useQuery({ queryKey: ['schema', 'modules'], queryFn: () => appeler<Donnees>('GET', '/api/modele/schema?vue=modules') });
  const { vue, choix } = useVueSchema('carte', matchMedia('(max-width: 720px)').matches ? 'liste' : 'schema');
  const [voulu, setVoulu] = useState<boolean | null>(null);
  const locaux = data?.noeuds.filter((n) => !n.voisin) ?? [];
  const voisins = (data?.noeuds.length ?? 0) - locaux.length;
  const catalogue = voulu ?? locaux.length <= AVEC_CATALOGUE;
  const dessin = useMemo(() => (data ? dessinDeLaCarte(data, catalogue) : null), [data, catalogue]);
  if (data && !locaux.length) return null;
  const parId = new Map(data?.noeuds.map((n) => [n.id, n]));
  return (
    <section className="carte" aria-labelledby="carte-titre">
      <div className="carte-tete"><h2 id="carte-titre">Carte du projet</h2>{choix}</div>
      {!data ? <Silhouette annonce="Lecture des modules…" /> : vue === 'schema' ? (
        <Schema nom="Carte du projet" cle="carte" noeuds={dessin!.noeuds} liens={dessin!.liens} hauteur="clamp(300px, 44vh, 460px)" ouvrirNoeud={(id) => aller(adresseDuModule(parId.get(id)!))}
          outils={voisins > 0 && <Case label="Modules du catalogue" valeur={catalogue} changer={setVoulu} />}
          legende={<><span>Une flèche va vers le module dont on se sert</span>{dessin!.liens.some((l) => l.pointille) && <span>Pointillé : ni relation ni message</span>}</>} />
      ) : (
        <ul className="lignes">{locaux.map((n) => (
          <li key={n.id}><a href={adresseDuModule(n)}>{n.label}</a><small className="sous-ligne">{contenu(n).join(', ')}</small>
            {data.liens.filter((l) => l.source === n.id).map((l) => <small key={l.id} className="sous-ligne">S'appuie sur {parId.get(l.cible)!.label}{usagesEnMots(l) && ` : ${usagesEnMots(l)}`}</small>)}</li>
        ))}</ul>
      )}
    </section>
  );
}
