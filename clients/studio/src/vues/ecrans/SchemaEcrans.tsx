// Parcours des écrans d'un module (docs/refonte-studio-defar.md, section 5.3, schéma 4) : comment on passe d'un écran à
// l'autre, et ceux qu'on n'atteint par aucun chemin. Tirer un lien fait ouvrir un écran par un bouton de l'autre.
import { useMemo, type ReactNode } from 'react';
import { useIndex } from '../../api/requetes';
import type { Element } from '../../api/types';
import { Bouton, Vide } from '../../atelier/base';
import { ChampChoix } from '../../atelier/champs';
import { useLecture } from '../../atelier/saisie';
import { aller, ouvrirPanneau } from '../../cadre/route';
import { PageSchema, SelonFiche } from '../../gabarits';
import { MODELES } from '../../metier/ecrans';
import { Schema, type LienSchema, type NoeudSchema } from '../../schema';
import { elementDuSchema, entreesDe, fenetre, useSchemaEcrans, type SchemaEcrans } from './commun';
import { creerUnEcran } from './Fenetres';

export function dessinDesEcrans(d: SchemaEcrans): { noeuds: NoeudSchema[]; liens: LienSchema[] } {
  const parId = new Map(d.noeuds.map((n) => [n.id, n]));
  const noeuds = d.noeuds.map((n): NoeudSchema => ({
    id: n.id, titre: n.label, sorte: MODELES[n.modele ?? ''] ?? 'Écran', detail: n.fonctionnaliteLabel, lignes: entreesDe(n).map((texte, i) => ({ id: `entree:${i}`, texte })),
    ...(n.isole ? { alerte: 'Aucun chemin n\'y mène' } : {}),
  }));
  // Deux boutons du même écran vers le même autre font un seul trait.
  const paires = new Map<string, LienSchema>();
  for (const l of d.liens) {
    if (!parId.has(l.source) || !parId.has(l.cible) || l.source === l.cible) continue;
    const cle = `${l.source}>${l.cible}`;
    const deja = paires.get(cle);
    const libelle = deja ? [...new Set([...deja.libelle!.split(', '), l.label])].join(', ') : l.label;
    paires.set(cle, { id: deja?.id ?? l.id, source: l.source, cible: l.cible, libelle, phrase: `« ${parId.get(l.source)!.label} » mène à « ${parId.get(l.cible)!.label} » par ${libelle}` });
  }
  return { noeuds, liens: [...paires.values()] };
}

export function SchemaDesEcrans({ module, panneau, choix }: { module: string; panneau: Element | null; choix: ReactNode }) {
  const requete = useSchemaEcrans(module);
  const { data: index } = useIndex();
  const fermee = useLecture();
  const d = requete.data;
  const dessin = useMemo(() => (d ? dessinDesEcrans(d) : null), [d]);
  const noeud = (id: string) => d!.noeuds.find((n) => n.id === id)!;
  const isoles = d?.noeuds.filter((n) => n.isole).length ?? 0;
  const outils = (
    <>
      {(index?.modules.length ?? 0) > 1 && <ChampChoix label="Module" labelCache valeur={module} options={index!.modules.map((m) => ({ valeur: m.nom, libelle: m.label }))} changer={(m) => aller(`#/modele/ecrans/${m}?vue=schema`)} />}
      {choix}
      {!fermee && <Bouton variante="principal" icone="plus" onPress={() => creerUnEcran(module)}>Créer un écran</Bouton>}
    </>
  );
  return (
    <PageSchema titre="Écrans" outils={outils}>
      <SelonFiche requete={requete} retour="#/modele/ecrans">{() => (!dessin!.noeuds.length ? <div className="page"><Vide titre="Ce module n'a pas encore d'écran"><p>Un écran montre les fiches d'un objet, ou sert à en saisir une. Partez d'un modèle : une liste, un formulaire, un tableau de bord.</p></Vide></div> : (
        <Schema nom={`Parcours des écrans de ${index?.modules.find((m) => m.nom === module)?.label ?? module}`} cle={`ecrans:${module}`} noeuds={dessin!.noeuds} liens={dessin!.liens}
          actif={panneau?.sorte === 'ecran' ? `${panneau.module}:${panneau.nom}` : null}
          ouvrirNoeud={(id) => ouvrirPanneau(elementDuSchema(noeud(id)))} ouvrirLigne={(id) => ouvrirPanneau(elementDuSchema(noeud(id)))}
          ouvrirLien={(id) => { const l = d!.liens.find((x) => x.id === id); if (l) ouvrirPanneau(elementDuSchema(noeud(l.source))); }}
          relier={fermee ? undefined : (source, cible) => { const [a, b] = [noeud(source), noeud(cible)]; if (a.id !== b.id) fenetre.poser({ sorte: 'relier', source: elementDuSchema(a), cible: a.module === b.module ? b.nom : undefined }); }}
          poser={fermee ? undefined : (source) => creerUnEcran(module, source ? noeud(source).fonctionnalite : undefined)}
          legende={<>{isoles > 0 && <span>{isoles > 1 ? `${isoles} écrans qu'aucun chemin n'atteint` : 'Un écran qu\'aucun chemin n\'atteint'}</span>}<span>Une flèche : un bouton ou une ligne ouvre l'autre écran</span></>} />
      ))}</SelonFiche>
    </PageSchema>
  );
}
