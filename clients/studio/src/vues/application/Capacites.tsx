// Onglet « Capacités » : ce que l'application sait faire de plus, rangé par l'usage qu'elle en a.
import { useProjet } from '../../api/requetes';
import type { Fiche as TypeFiche } from '../../api/types';
import { Alerte, Bouton, MenuActions, pluriel, type Action } from '../../atelier/base';
import { confirmer, useLecture, useSaisie } from '../../atelier/saisie';
import { Partie } from '../../gabarits';
import { APPLICATION, APPORTS, fenetre, groupesDeCapacites, modulesSans } from './commun';

const GROUPES = {
  utilisees: { titre: 'Utilisées', aide: 'L\'application s\'en sert déjà.' },
  sansEmploi: { titre: 'Activées, sans emploi pour l\'instant', aide: 'Rien ne s\'en sert. Si vous n\'en avez plus besoin, désactivez-les : sinon elles partent avec la version, et certaines demandent quelque chose au serveur.' },
  pretes: { titre: 'Prêtes', aide: 'Présentes, mais rien ne s\'en sert encore. Vous pouvez les laisser ainsi.' },
  aActiver: { titre: 'À activer au besoin', aide: 'Certaines demandent quelque chose au serveur de l\'application : le bon de livraison le dit.' },
} as const;

function Capacite({ f, c }: { f: TypeFiche; c: any }) {
  const { occupe, saisir } = useSaisie(APPLICATION);
  const fermee = useLecture();
  const nom = c.label ?? c.capacite;
  const types = f.catalogue.find((x: any) => x.nom === c.capacite)?.types ?? [];
  const etat = !c.verifiee ? 'Déclarée, non vérifiée' : c.usages ? pluriel(c.usages, 'usage') : c.level === 'core' ? 'Toujours présente' : c.activee ? 'Pas encore utilisée' : null;
  const pourUnModule = () => fenetre.poser({ sorte: 'capacite', capacite: c.capacite });
  const desactiver = () => void confirmer({ titre: `Désactiver « ${nom} » ?`, verbe: 'Désactiver', sansUtilise: true, element: APPLICATION, op: { op: 'desactiverCapacite', capacite: c.capacite } });
  const ailleurs = c.origine === 'catalogue' && c.activee && modulesSans(f, c.capacite, types).length > 0;
  const actions: (Action | false)[] = [ailleurs && { libelle: 'Utiliser dans un autre module…', icone: 'plus', faire: pourUnModule }, { libelle: 'Désactiver…', icone: 'fermer', danger: true, faire: desactiver }];
  const geste = fermee || !c.verifiee || c.level === 'core' ? null
    : !c.activee ? <Bouton petit isPending={occupe} aria-label={`Activer « ${nom} »`} onPress={() => (c.origine === 'noyau' ? void saisir({ op: 'activerCapacite', capacite: c.capacite }) : pourUnModule())}>{c.origine === 'noyau' ? 'Activer' : 'Activer…'}</Bouton>
      : c.usages || ailleurs ? <MenuActions compact sujet={nom} actions={actions} />
        : <Bouton petit variante={c.level === 'onDemand' ? 'simple' : 'nu'} aria-label={`Désactiver « ${nom} »…`} onPress={desactiver}>Désactiver…</Bouton>;
  return <li><div><strong>{nom}</strong>{APPORTS[c.capacite] && <p>{APPORTS[c.capacite]}</p>}</div><small>{etat}</small><span className="gestes">{geste}</span></li>;
}

export function Capacites({ f }: { f: TypeFiche }) {
  const { data: projet } = useProjet();
  const portees: any[] = projet?.porteesSansEffet ?? [];
  const groupes = groupesDeCapacites(projet?.capacites ?? []);
  return (
    <>
      {(Object.keys(GROUPES) as (keyof typeof GROUPES)[]).map((g) => groupes[g].length > 0 && (
        <Partie key={g} id={`capacites-${g}`} titre={GROUPES[g].titre} compte={groupes[g].length}>
          <p className="app-sous">{GROUPES[g].aide}</p>
          <ul className="app-capacites">{groupes[g].map((c) => <Capacite key={c.capacite} f={f} c={c} />)}</ul>
        </Partie>
      ))}
      {(projet?.differees ?? 0) > 0 && <p className="app-sous"><a href="#/anomalies">{pluriel(projet!.differees, 'notion est acceptée sans effet', 'notions sont acceptées sans effet')}</a></p>}
      {portees.length > 0 && <Alerte titre={pluriel(portees.length, 'portée sans effet', 'portées sans effet')}><p>{portees.map((x) => `Rôle ${x.role}`).join(', ')} : aucun objet réparti par structure n'est concerné. Retirez la portée dans <a href="#/modele/droits">Droits</a> si elle n'a pas lieu d'être.</p></Alerte>}
    </>
  );
}
