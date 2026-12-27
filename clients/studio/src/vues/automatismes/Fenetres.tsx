// Ajouter une réaction à un événement : le message ou la transition, écrits d'un seul tenant.
import { useIndex } from '../../api/requetes';
import { Silhouette } from '../../atelier/base';
import { ChampChoix, ChampTexte } from '../../atelier/champs';
import { Fenetre, Formulaire } from '../../atelier/saisie';
import { ouvrirPanneau } from '../../cadre/route';
import { useMagasin } from '../../magasin';
import { ajouterReaction, controlerReaction, REACTION_VIDE, sorteChoisie, sortesDeReaction, type SaisieReaction } from '../../metier/automatismes';
import { nomEnTirets } from '../../metier/noms';
import { fenetre, fermerFenetre, useChaine, useChoix } from './commun';

/** Ce que fait une réaction, choisi en clair ; partagé avec la création d'un traitement. */
export function ChampsReaction<V extends SaisieReaction>({ v, poser, erreurs, roles, transitions }: { v: V; poser: (partie: Partial<V>) => void; erreurs: Record<string, string>; roles: any[]; transitions: any[] }) {
  const sortes = sortesDeReaction(roles, transitions);
  const sorte = sorteChoisie(v, sortes);
  const changer = (partie: Partial<SaisieReaction>) => poser(partie as Partial<V>);
  return (
    <>
      {sortes.length > 1 && <ChampChoix label="Ce qui se passe" valeur={sorte} options={sortes} changer={(sorteReaction) => changer({ sorteReaction })} />}
      {sorte === 'transition'
        ? <ChampChoix label="Transition" requis valeur={v.transition} erreur={erreurs.transition} options={transitions.map((t) => ({ valeur: t.id, libelle: t.label }))} aide="Seules les transitions faites par le système sont proposées." changer={(transition) => changer({ transition })} />
        : <>
          <ChampChoix label="Prévenir" requis valeur={v.role} erreur={erreurs.role} options={roles.map((r) => ({ valeur: r.nom, libelle: r.label }))} changer={(role) => changer({ role })} />
          <ChampTexte label="Objet du message" requis valeur={v.objetMessage} erreur={erreurs.objetMessage} changer={(objetMessage) => changer({ objetMessage })} />
          <ChampTexte label="Texte du message" type="zone" valeur={v.texteMessage} changer={(texteMessage) => changer({ texteMessage })} />
        </>}
    </>
  );
}

type V = SaisieReaction & { titre: string; fonctionnalite: string };
function Reagir({ module, evenement }: { module: string; evenement: string }) {
  const { data: c } = useChoix(module);
  const { data: chaine } = useChaine(module);
  const { data: index } = useIndex();
  const n = chaine?.noeuds.find((x) => x.sorte === 'evenement' && x.module === module && x.nom === evenement);
  if (!c || !chaine) return <Silhouette lignes={4} />;
  if (!n) return <p>Cet événement n'est plus dans le modèle.</p>;
  if (!c.fonctionnalites.length) return <p>Une réaction appartient à une fonctionnalité. <a href={`#/modele/regles/${module}`} onClick={fermerFenetre}>Créez-en une d'abord.</a></p>;
  const transitions = c.objets.find((o: any) => o.nom === n.entite)?.transitions ?? [];
  const sortes = sortesDeReaction(c.roles, transitions);
  if (!sortes.length) return <p>Une réaction prévient un rôle, et ce module n'en a pas encore. <a href={`#/modele/droits/${module}`} onClick={fermerFenetre}>Créez-en un sur la page Droits.</a></p>;
  // La fonctionnalité de ce qui déclenche l'événement est proposée : c'est là qu'on la chercherait.
  const source = chaine.noeuds.find((x) => x.fonctionnalite && chaine.liens.some((l) => l.cible === n.id && l.source === x.id));
  const toutes = index?.modules.find((m) => m.nom === module)?.fonctionnalites ?? c.fonctionnalites;
  return (
    <Formulaire<V> sujet="Nouvelle réaction" element={{ sorte: 'module', module }} bouton="Ajouter la réaction" fermer={fermerFenetre}
      depart={{ ...REACTION_VIDE, titre: '', fonctionnalite: source?.fonctionnalite ?? c.fonctionnalites[0].nom }}
      controler={(v) => ({ titre: v.titre.trim() ? null : 'Ce champ est obligatoire.', ...controlerReaction(v, sorteChoisie(v, sortes)) })}
      op={(v) => ({ operations: ajouterReaction({ module, fonctionnalite: v.fonctionnalite, evenement, objet: n.entite ?? null, titre: v.titre.trim(), pris: c.pris, sorte: sorteChoisie(v, sortes) }, v) })}
      apres={(v) => { const e = { sorte: 'reaction', module, fonctionnalite: v.fonctionnalite, nom: nomEnTirets(v.titre.trim(), c.pris.reactions) }; requestAnimationFrame(() => ouvrirPanneau(e)); }}>
      {({ v, poser, erreurs }) => <>
        <p>Quand « {n.label} » survient, alors :</p>
        <ChampTexte label="En quelques mots, à l'infinitif" requis valeur={v.titre} erreur={erreurs.titre} invite="Prévenir l'acheteur" changer={(titre) => poser({ titre })} />
        <ChampsReaction v={v} poser={poser} erreurs={erreurs} roles={c.roles} transitions={transitions} />
        {toutes.length > 1 && <ChampChoix label="Fonctionnalité" valeur={v.fonctionnalite} options={toutes.map((f: any) => ({ valeur: f.nom, libelle: f.label }))} changer={(fonctionnalite) => poser({ fonctionnalite })} />}
      </>}
    </Formulaire>
  );
}

export function Fenetres() {
  const o = useMagasin(fenetre);
  return o && <Fenetre titre="Ajouter une réaction" fermer={fermerFenetre}><Reagir key={`${o.module}:${o.evenement}`} {...o} /></Fenetre>;
}
