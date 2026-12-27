// Écrire une étape : le geste, les valeurs, puis ce qu'on attend. Le calcul, dans les deux sens, vit dans
// src/studio/client/etape-scenario.js : un champ montré est un champ écrit.
import { useState, type ReactNode } from 'react';
import { avecConstats, decrireEtape } from '../../../../../src/studio/client/etape-scenario.js';
import type { Fiche } from '../../api/types';
import { Icone } from '../../atelier/Icone';
import { Case } from '../../atelier/champs';
import { Fenetre, Formulaire } from '../../atelier/saisie';
import { SelonFiche } from '../../gabarits';
import { ChampValeur, erreurDeValeur, type ChampDecrit } from '../../metier/Valeur';
import { elementScenario } from '../../metier/scenarios';
import { useVocabulaire } from './commun';

export type Lues = Record<string, any>;
export interface Groupe { cle: string; titre?: string; replie?: boolean; plein?: boolean; aide?: string | null; champs: ChampDecrit[] }
export interface Decrite { groupes: Groupe[]; etape: any; gardes: string[]; erreur?: string }
export const decrire = (contexte: any, lues: Lues) => decrireEtape(contexte, (nom: string, defaut: any) => (Object.hasOwn(lues, nom) ? lues[nom] : defaut)) as Decrite;
/** Champs mal remplis de l'étape, par nom. */
export const erreursDe = (d: Decrite) => Object.fromEntries(d.groupes.flatMap((g) => g.champs.map((c) => [c.nom, erreurDeValeur(c, c.valeur)])));

/** Un groupe ouvert le reste : vider son champ ne le referme pas sous la saisie. */
function Repliable({ titre, ouvert, children }: { titre: string; ouvert: boolean; children: ReactNode }) {
  const [depart] = useState(ouvert);
  return <details className="replie" open={depart}><summary><Icone nom="droite" taille={14} /><h4>{titre}</h4></summary><div className="replie-contenu">{children}</div></details>;
}

/** Les champs d'une étape, par groupes ; ce qu'on attend reste replié tant que rien n'y est écrit. */
export function ChampsEtape({ d, poser, erreurs, attente }: { d: Decrite; poser: (v: Lues) => void; erreurs: Record<string, string>; attente?: boolean }) {
  const premier = d.groupes.findIndex((g) => g.cle.startsWith('attendu'));
  return (
    <>
      {d.groupes.map((g, i) => {
        const champs = <>{g.aide && <p className="aide">{g.aide}</p>}<div className="champs-cote">{g.champs.map((c) => <ChampValeur key={c.nom} c={c} valeur={c.valeur} erreur={erreurs[c.nom]} changer={(v) => poser({ [c.nom]: v })} />)}</div></>;
        return (
          <section key={g.cle} className="groupe-etape">
            {i === premier && <h3>Ce qu'on attend</h3>}
            {g.replie ? <Repliable titre={g.titre!} ouvert={Boolean(g.plein || (attente && g.cle.startsWith('attendu')))}>{champs}</Repliable> : <>{g.titre && <h3>{g.titre}</h3>}{champs}</>}
          </section>
        );
      })}
      {d.gardes.length > 0 && <p className="aide">Gardé tel quel, sans se modifier ici : {d.gardes.join(', ')}.</p>}
    </>
  );
}

/** Modifier l'étape de ce rang, ou en insérer une à ce rang. `attente` : la saisie s'ouvre sur ce qu'on attend. */
export function FenetreEtape({ d, position, nouvelle = false, attente, fermer }: { d: Fiche; position: number; nouvelle?: boolean; attente?: boolean; fermer: () => void }) {
  const requete = useVocabulaire(d.module!);
  const op = { module: d.module, scenario: d.nom, position };
  const titre = nouvelle ? `Nouvelle étape ${position + 1}` : `Étape ${position + 1}`;
  return (
    <Fenetre titre={titre} fermer={fermer} large>
      <SelonFiche requete={requete}>{(voc) => {
        const lire = (v: Lues) => decrire({ voc, module: d.module, scenario: d.definition, position, nouvelle }, v);
        return (
          <Formulaire<Lues> sujet={titre} element={elementScenario(d)} depart={{}} bouton={nouvelle ? 'Ajouter l\'étape' : 'Enregistrer l\'étape'} fermer={fermer} controler={(v) => erreursDe(lire(v))}
            op={(v) => { const r = lire(v); return r.erreur ? { erreur: r.erreur } : nouvelle ? { op: 'ajouterEtape', ...op, etape: r.etape } : { op: 'modifierEtape', ...op, attendue: d.definition.steps[position], etape: r.etape }; }}>
            {({ v, poser, erreurs }) => <ChampsEtape d={lire(v)} poser={poser} erreurs={erreurs} attente={attente} />}
          </Formulaire>
        );
      }}</SelonFiche>
    </Fenetre>
  );
}

/** Constats d'une étape verte : décochés, ils ne deviennent des attentes que si l'analyste les choisit. */
export function FenetreConstats({ d, position, constats, fermer }: { d: Fiche; position: number; constats: { phrase: string; attente: any }[]; fermer: () => void }) {
  return (
    <Fenetre titre={`Constaté à l'étape ${position + 1}`} fermer={fermer}>
      <Formulaire<Record<string, boolean>> sujet="Constats" element={elementScenario(d)} depart={{}} bouton="En faire des attentes" fermer={fermer}
        op={(v) => {
          const choisis = constats.filter((_x, i) => v[i]).map((x) => x.attente);
          return choisis.length ? { op: 'modifierEtape', module: d.module, scenario: d.nom, position, attendue: d.definition.steps[position], etape: avecConstats(d.definition.steps[position], choisis) } : { erreur: 'Cochez au moins un constat.' };
        }}>
        {({ v, poser }) => <><p>Constater n'est pas approuver : cochez seulement ce que vous vouliez. Le reste n'est pas vérifié.</p>{constats.map((c, i) => <Case key={c.phrase} label={c.phrase} valeur={Boolean(v[i])} changer={(x) => poser({ [i]: x })} />)}</>}
      </Formulaire>
    </Fenetre>
  );
}
