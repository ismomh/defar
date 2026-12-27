// Schéma des objets d'un module (docs/refonte-studio-defar.md, sections 5.2 à 5.4) : ses objets, leurs relations, et les
// objets des autres modules auxquels ils touchent. Tirer un lien les relie ; tout se fait aussi par la liste.
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Element } from '../../api/types';
import { useIndex } from '../../api/requetes';
import { Bouton, MenuActions, Vide } from '../../atelier/base';
import { Case, ChampChoix } from '../../atelier/champs';
import { useLecture } from '../../atelier/saisie';
import { aller, ouvrirPanneau } from '../../cadre/route';
import { PageSchema, SelonFiche } from '../../gabarits';
import { texteDuSens, sensDe } from '../../metier/objets';
import { Schema, type LienSchema, type NoeudSchema } from '../../schema';
import { elementDe, PremierObjet, useGestesDesObjets } from './Gestes';
import { creerDepuis, fenetre, fermerFenetre, useSchemaObjets, type AttributSchema, type SchemaObjets as Donnees } from './commun';

const PRINCIPAUX = 4;
/** Au-delà, le dessin ne se lit plus : les voisins attendent qu'on les demande (section 5.1). */
export const BLOCS_AU_PLUS = 40;
export const SUITE = '…';

const ligne = (a: AttributSchema) => ({ id: a.nom, texte: a.label, detail: a.type });
/** Attributs montrés sans choisir l'objet : celui qui le nomme, puis les obligatoires, puis les premiers. */
export function principaux(attributs: AttributSchema[]): AttributSchema[] {
  const gardes = [...new Set([...attributs.filter((a) => a.affichage), ...attributs.filter((a) => a.obligatoire), ...attributs])].slice(0, PRINCIPAUX);
  return attributs.filter((a) => gardes.includes(a));
}
/** Blocs et liens du dessin, tirés du schéma calculé par le serveur. */
export function dessinDesObjets(d: Donnees, voisins: boolean): { noeuds: NoeudSchema[]; liens: LienSchema[] } {
  const vus = d.noeuds.filter((n) => voisins || !n.voisin);
  const parId = new Map(vus.map((n) => [n.id, n]));
  const noeuds = vus.map((n): NoeudSchema => {
    const courts = principaux(n.attributs);
    const reste = n.attributs.length - courts.length;
    return {
      id: n.id, titre: n.label, sorte: 'Objet', ...(n.voisin ? { estompe: true, detail: n.moduleLabel } : n.liste ? { detail: 'Liste de référence' } : {}),
      lignes: [...courts.map(ligne), ...(reste > 0 ? [{ id: SUITE, texte: `et ${reste} ${reste > 1 ? 'autres' : 'autre'}` }] : [])],
      ...(reste > 0 ? { toutes: n.attributs.map(ligne) } : {}),
    };
  });
  const liens = d.liens.filter((l) => parId.has(l.source) && parId.has(l.cible)).map((l): LienSchema => {
    const [a, b] = [parId.get(l.source)!, parId.get(l.cible)!];
    const phrase = texteDuSens(sensDe({ kind: l.sorte, composition: l.composition }), a, b);
    return { id: l.id, source: l.source, cible: l.cible, libelle: l.label, phrase: `${phrase} : ${l.label}${l.obligatoire ? ', obligatoire' : ''}`, ...(l.composition ? { double: true } : {}), ...(l.obligatoire || l.composition ? {} : { pointille: true }) };
  });
  return { noeuds, liens };
}

export function SchemaDesObjets({ module, panneau, choix }: { module: string; panneau: Element | null; choix: ReactNode }) {
  const requete = useSchemaObjets(module);
  const { data: index } = useIndex();
  const [voulus, setVoulus] = useState<boolean | null>(null);
  const fermee = useLecture();
  const d = requete.data;
  const voisins = voulus ?? (d ? d.noeuds.length <= BLOCS_AU_PLUS : true);
  const dessin = useMemo(() => (d ? dessinDesObjets(d, voisins) : null), [d, voisins]);
  const actif = useMemo(() => {
    if (!panneau) return null;
    if (panneau.sorte === 'entite') return `${panneau.module}:${panneau.nom}`;
    if (panneau.sorte !== 'membre') return null;
    const lien = `${panneau.module}:${panneau.entite}.${panneau.nom}`;
    return d?.liens.some((l) => l.id === lien) ? lien : `${panneau.module}:${panneau.entite}`;
  }, [panneau, d]);
  const { gestes, carte } = useGestesDesObjets(module, d);
  useEffect(() => fermerFenetre, []);
  const locaux = d?.noeuds.filter((n) => !n.voisin).length ?? 0;
  const autres = (d?.noeuds.length ?? 0) - locaux;
  const outils = (
    <>
      {(index?.modules.length ?? 0) > 1 && <ChampChoix label="Module" labelCache valeur={module} options={index!.modules.map((m) => ({ valeur: m.nom, libelle: m.label }))} changer={(m) => aller(`#/modele/objets/${m}?vue=schema`)} />}
      {choix}
      {!fermee && <Bouton variante="principal" icone="plus" onPress={() => fenetre.poser({ sorte: 'objet', module })}>Créer un objet</Bouton>}
      {!fermee && <MenuActions compact sujet="Objets gérés" actions={creerDepuis(module)} />}
    </>
  );
  return (
    <PageSchema titre="Objets gérés" outils={outils}>
      <SelonFiche requete={requete} retour="#/modele/objets">{() => (!dessin!.noeuds.length ? <div className="page">{!fermee ? <PremierObjet module={module} /> : <Vide titre="Ce module n'a pas encore d'objet"><p>Un objet est ce que l'application gère : une demande, un agent, un équipement. Créez le premier, puis reliez-les entre eux.</p></Vide>}</div> : (
        <Schema nom={`Objets de ${index?.modules.find((m) => m.nom === module)?.label ?? module}`} cle={`objets:${module}`} noeuds={dessin!.noeuds} liens={dessin!.liens} actif={actif}
          ouvrirNoeud={(id) => ouvrirPanneau(elementDe(id))}
          ouvrirLigne={(id, l) => { const e = elementDe(id); ouvrirPanneau(l === SUITE ? e : { sorte: 'membre', module: e.module, entite: e.nom, nom: l }); }}
          ouvrirLien={(id) => { const l = d!.liens.find((x) => x.id === id); if (l) ouvrirPanneau({ sorte: 'membre', module: l.module, entite: l.entite, nom: l.nom }); }}
          relier={fermee ? undefined : (source, cible) => fenetre.poser({ sorte: 'relation', source: elementDe(source), cible, carte: cible })}
          poser={fermee ? undefined : (source) => fenetre.poser(source ? { sorte: 'lie', source: elementDe(source), carte: true } : { sorte: 'objet', module, carte: true })} gestes={gestes} carte={carte}
          outils={autres > 0 && <Case label="Autres modules" valeur={voisins} changer={setVoulus} />}
          legende={<><span>Trait plein : obligatoire ou contenu</span><span>Pointillé : facultatif</span>{autres > 0 && voisins && <span>Bloc gris : autre module</span>}</>} />
      ))}</SelonFiche>
    </PageSchema>
  );
}
