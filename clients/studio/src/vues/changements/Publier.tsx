// « Publier » du Studio Web : ce qui change et les contrôles, une phrase pour retrouver la version, puis publier ou le
// demander à un responsable. Publier ne met rien en service.
import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { appelerStudio, PROJET_WEB } from '../../api/client';
import { adresseProjetWeb, lireContexte, message, useWeb } from '../../api/etat';
import { clientRequetes, useProjet } from '../../api/requetes';
import { direEchec, ecrireEnFile } from '../../api/saisies';
import { Alerte, Bouton, heure, jour, LienBouton, Marque, pluriel, Silhouette, Vide } from '../../atelier/base';
import { ChampTexte } from '../../atelier/champs';
import { confirmer } from '../../atelier/saisie';
import { aller, noterEnCours } from '../../cadre/route';
import { Decision, Page } from '../../gabarits';
import { enClair } from '../../metier/revue';

const echecs = (n: number) => `${pluriel(n, 'scénario')} en échec`;

interface Controle { nom: string; ton: 'ajoute' | 'modifie' | 'retire' | 'neutre'; mot: string; texte: string; lien?: string; vers?: string }
function controlesDe({ erreurs, scenarios: s }: any): Controle[] {
  if (erreurs) return [{ nom: `${pluriel(erreurs, 'erreur')} du modèle`, ton: 'retire', mot: 'À corriger', texte: 'Une erreur empêche de publier.', lien: erreurs > 1 ? 'Voir les erreurs' : 'Voir l\'erreur', vers: '#/anomalies?gravite=erreur' }, { nom: 'Scénarios non joués', ton: 'neutre', mot: 'En attente', texte: 'Ils se jouent une fois le modèle sans erreur.' }];
  const modele: Controle = { nom: 'Modèle sans erreur', ton: 'ajoute', mot: 'Bon', texte: 'Tout ce que décrit le modèle se tient.' };
  const voir = { lien: 'Voir les scénarios', vers: '#/modele/scenarios' };
  if (!s.total) return [modele, { nom: 'Aucun scénario à jouer', ton: 'neutre', mot: 'Absent', texte: 'Le projet n\'en a pas encore.', ...voir }];
  const n = s.echecs.length;
  if (n) return [modele, { nom: echecs(n), ton: 'modifie', mot: 'À regarder', texte: `« ${s.echecs[0]} »${n > 1 ? ` et ${pluriel(n - 1, 'autre')}` : ''}. ${n > 1 ? 'Ils n\'empêchent' : 'Il n\'empêche'} pas de publier, mais la version le portera.`, ...voir }];
  if (s.nonJoues) return [modele, { nom: `${pluriel(s.nonJoues, 'scénario')} non ${s.nonJoues > 1 ? 'joués' : 'joué'}`, ton: 'neutre', mot: 'En attente', texte: 'Les autres sont réussis.', ...voir }];
  return [modele, { nom: s.total > 1 ? 'Tous les scénarios réussis' : 'Le scénario est réussi', ton: 'ajoute', mot: 'Bon', texte: 'L\'application fait ce que les scénarios attendent.' }];
}
/** Ce qui empêche cette personne d'agir maintenant, ou null. */
function blocageDe(w: any, lue: any): [string, string] | null {
  if (lue.erreurs) return ['La publication attend la correction de l\'erreur.', 'Le brouillon est gardé tel quel ; rien ne presse.'];
  if (w.archive) return ['Ce projet est archivé.', 'Demandez à l\'administrateur du studio de le rouvrir pour publier.'];
  if (w.droit === 'lecteur') return ['Votre droit sur ce projet est Lecteur.', 'Un concepteur peut demander la publication, un responsable peut publier.'];
  if (w.main && w.main.id !== w.moi.id) return [`${w.main.nom} modifie ce brouillon depuis ${heure(w.main.depuis)}.`, w.droit === 'responsable' ? 'Attendez que la main soit rendue, ou reprenez-la depuis la barre du haut.' : 'Vous pourrez demander la publication quand la main sera libre.'];
  return null;
}

export default function Publier() {
  const w = useWeb();
  const { data: projet } = useProjet();
  const requete = useQuery({ queryKey: ['web', 'publication'], queryFn: () => appelerStudio('GET', `${adresseProjetWeb()}/publication`), refetchOnMount: 'always', enabled: Boolean(PROJET_WEB) });
  const lue = requete.data as any;
  // null tant que la personne n'a rien écrit : la phrase d'une demande peut alors être proposée.
  const [phrase, setPhrase] = useState<string | null>(null);
  const [manque, setManque] = useState(false);
  const [occupe, setOccupe] = useState(false);
  useEffect(() => { noterEnCours('publier', phrase?.trim() ? 'Phrase de la version' : null); return () => noterEnCours('publier', null); }, [phrase]);
  if (!PROJET_WEB) return <Page titre="Publier"><Vide titre="Cette page est celle du studio en ligne" action={<LienBouton href="#/brouillon">Voir le brouillon</LienBouton>}><p>Ici, le brouillon se publie d'un clic depuis sa page.</p></Vide></Page>;
  if (!w || !projet) return <Page titre="Publier"><Silhouette annonce="Lecture du projet…" /></Page>;
  const demandeur = w.droit === 'concepteur' || Boolean(lue?.autrePersonne);
  const titre = demandeur ? 'Demander la publication' : 'Publier une version';
  if (!projet.brouillon) return <Page titre={titre}><Vide titre="Aucun brouillon à publier"><p>Une première saisie ouvre un brouillon.</p></Vide></Page>;
  if (requete.error) return <Page titre={titre}><Alerte ton="attention" titre="Les contrôles n'ont pas abouti" actions={<Bouton onPress={() => void requete.refetch()}>Réessayer</Bouton>}><p>{(requete.error as Error).message}</p></Alerte></Page>;
  if (!requete.isFetchedAfterMount || !lue?.brouillon) return <Page titre={titre}><Silhouette annonce="Contrôle du modèle et des scénarios…" /></Page>;

  const arret = blocageDe(w, lue);
  const demande = lue.demande && w.droit !== 'lecteur' && demandeur ? lue.demande : null;
  const montree = phrase ?? (demandeur ? '' : lue.demande?.phrase ?? '');
  const n = lue.scenarios.echecs.length;
  const relire = async () => { await lireContexte(); await clientRequetes.invalidateQueries({ queryKey: ['web'] }); };
  const agir = (f: () => Promise<unknown>) => { setOccupe(true); void f().catch((e) => { direEchec('Action impossible')(e); return relire().catch(() => {}); }).finally(() => setOccupe(false)); };
  const valider = () => {
    const texte = montree.trim();
    if (!texte) { setManque(true); document.querySelector<HTMLElement>('[name="phrase"]')?.focus(); return; }
    if (demandeur) { agir(async () => { await appelerStudio('POST', `${adresseProjetWeb()}/demande`, { phrase: texte }); setPhrase(null); await relire(); }); return; }
    void confirmer({
      titre: `Publier « ${texte} » ?`, verbe: 'Publier la version',
      note: <><p>Cette version devient la référence du projet{w.version ? ` ; celle du ${jour(w.version.date)} reste dans la liste` : ''}.{n ? ` Elle portera la mention « ${echecs(n)} ».` : ''}</p><p>Rien n'est mis en service.</p></>,
      faire: async () => {
        await ecrireEnFile('/api/brouillon/publier', { phrase: texte });
        noterEnCours('publier', null);
        await relire();
        aller('#/versions');
        message.poser({ ton: 'succes', titre: 'Version publiée', texte: `« ${texte} » est la version de référence du projet. Rien n'a été mis en service.` });
      },
    });
  };
  const aide = lue.autrePersonne ? 'Ce projet demande qu\'une personne qui n\'a pas modifié le brouillon le publie. Vous l\'avez modifié : un autre responsable publiera.'
    : demandeur ? 'Elle sera proposée au responsable, qui pourra la changer.' : lue.demande ? `Proposée par ${lue.demande.par.nom}, vous pouvez la changer.` : 'Elle sert à retrouver la version plus tard. Exemple : « Ajoute le congé exceptionnel ».';
  return (
    <Decision titre={titre} etat={w.libelle} phrase="Publier fixe la version de référence du projet, celle que les membres relisent, exportent et comparent. Rien n'est mis en service : l'application utilisée ne change pas."
      changements={<>
        <h2>{w.version ? `Ce qui change depuis la version du ${jour(w.version.date)}` : 'Ce que contient cette première version'}</h2>
        {lue.changements.length ? <ul className="lignes">{lue.changements.map((c: string, i: number) => <li key={i}>{enClair(c)}</li>)}</ul> : <p className="aide">{w.version ? 'Aucune différence avec cette version.' : 'Le projet est encore vide. Vous pouvez publier, ou attendre d\'avoir décrit un premier objet.'}</p>}
        <p><a href="#/brouillon/revue">Relire le brouillon en détail</a></p></>}
      titreEffet="Contrôles et phrase"
      effet={<>
        <h2>Contrôles</h2>
        <ul className="lignes">{controlesDe(lue).map((c) => <li key={c.nom}><strong>{c.nom}</strong> <Marque ton={c.ton}>{c.mot}</Marque><small className="sous-ligne">{c.texte}</small>{c.lien && <a href={c.vers}>{c.lien}</a>}</li>)}</ul>
        {demande ? (
          <Alerte ton="succes" titre="Publication demandée" actions={(demande.par.id === w.moi.id || w.droit === 'responsable') && <Bouton isPending={occupe} onPress={() => agir(async () => { await appelerStudio('DELETE', `${adresseProjetWeb()}/demande`); await relire(); })}>Retirer la demande</Bouton>}>
            <p>Un responsable verra la demande sur l'accueil et dans le projet. {demande.par.id === w.moi.id ? 'Votre phrase l\'accompagne' : `Demandée par ${demande.par.nom}`} : « {demande.phrase} ».</p><p>La main est rendue. Une nouvelle saisie dans le brouillon annule la demande.</p></Alerte>
        ) : arret ? <Alerte titre={arret[0]}><p>{arret[1]}</p></Alerte>
          : <ChampTexte label="Ce que cette version apporte, en une phrase" nom="phrase" requis valeur={montree} changer={(v) => { setPhrase(v.slice(0, 120)); setManque(false); }} aide={aide} erreur={manque ? 'Écrivez une phrase : elle sert à retrouver la version plus tard.' : null} />}
      </>}
      compte={demande ? 'La demande attend un responsable.' : arret ? arret[0] : montree.trim() ? `${montree.trim().length} caractères sur 120` : 'Il manque la phrase de la version.'}
      decision={<><LienBouton href="#/brouillon">Revenir au brouillon</LienBouton>{!demande && !arret && <Bouton variante="principal" isPending={occupe} onPress={valider}>{demandeur ? 'Demander la publication' : 'Publier…'}</Bouton>}</>} />
  );
}
