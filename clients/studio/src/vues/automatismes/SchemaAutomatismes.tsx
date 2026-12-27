// Chaîne des automatismes d'un module (docs/refonte-studio-defar.md, section 5.3, schéma 5) : quand ceci arrive, cela se
// fait. Tirer un lien depuis un événement, ou le lâcher dans le vide, lui ajoute une réaction.
import { useMemo, type ReactNode } from 'react';
import { useIndex } from '../../api/requetes';
import type { Element } from '../../api/types';
import { LienBouton, Vide } from '../../atelier/base';
import { ChampChoix } from '../../atelier/champs';
import { useLecture } from '../../atelier/saisie';
import { aller, ouvrirPanneau } from '../../cadre/route';
import { PageSchema, SelonFiche } from '../../gabarits';
import { dessinDeLaChaine, elementDeLaChaine } from '../../metier/automatismes';
import { Schema } from '../../schema';
import { adresseNouveau, reagirA, useChaine } from './commun';

export function SchemaDesAutomatismes({ module, panneau, choix }: { module: string; panneau: Element | null; choix: ReactNode }) {
  const requete = useChaine(module);
  const { data: index } = useIndex();
  const fermee = useLecture();
  const numeros = index?.modules.find((m) => m.nom === module)?.numeros?.length ?? 0;
  const c = requete.data;
  const dessin = useMemo(() => (c ? dessinDeLaChaine(c) : null), [c]);
  const noeud = (id: string) => c!.noeuds.find((n) => n.id === id)!;
  const actif = panneau && c?.noeuds.find((n) => { const e = elementDeLaChaine(n); return e.sorte === panneau.sorte && e.module === panneau.module && e.nom === panneau.nom; });
  const reagir = (id: string) => { const n = noeud(id); if (n.sorte === 'evenement' && !n.voisin) reagirA(n.module, n.nom); };
  const outils = (
    <>
      {(index?.modules.length ?? 0) > 1 && <ChampChoix label="Module" labelCache valeur={module} options={index!.modules.map((m) => ({ valeur: m.nom, libelle: m.label }))} changer={(m) => aller(`#/modele/automatismes/${m}?vue=schema`)} />}
      {choix}
      {!fermee && <LienBouton variante="principal" icone="plus" href={adresseNouveau(module)}>Ajouter un automatisme</LienBouton>}
    </>
  );
  return (
    <PageSchema titre="Automatismes" outils={outils}>
      <SelonFiche requete={requete} retour="#/modele/automatismes">{() => (!dessin!.noeuds.length ? <div className="page"><Vide titre="Rien ne s'enchaîne dans ce module"><p>L'application peut agir à date fixe, prévenir quelqu'un quand une demande avance, ou appeler un autre système.{numeros > 0 && ` ${numeros > 1 ? 'Ses numéros automatiques se voient' : 'Son numéro automatique se voit'} en liste.`}</p></Vide></div> : (
        <Schema nom={`Automatismes de ${index?.modules.find((m) => m.nom === module)?.label ?? module}`} cle={`automatismes:${module}`} noeuds={dessin!.noeuds} liens={dessin!.liens} actif={actif?.id ?? null}
          ouvrirNoeud={(id) => ouvrirPanneau(elementDeLaChaine(noeud(id)))}
          ouvrirLien={(id) => { const l = c!.liens.find((x) => x.id === id); if (l) ouvrirPanneau(elementDeLaChaine(noeud(l.sorte === 'reagit' ? l.cible : l.source))); }}
          relier={fermee ? undefined : (source) => reagir(source)}
          poser={fermee ? undefined : (source) => { if (source) reagir(source); else aller(adresseNouveau(module)); }}
          legende={<><span>À gauche ce qui arrive, à droite ce qui se fait alors</span><span>Tirer un trait depuis un événement lui ajoute une réaction</span></>} />
      ))}</SelonFiche>
    </PageSchema>
  );
}
