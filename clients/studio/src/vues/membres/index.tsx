// « Membres » du Studio Web : qui voit ce projet, avec quel droit de conception, et qui publie. Un responsable y règle
// tout ; les autres lisent.
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { appelerStudio, PROJET_WEB } from '../../api/client';
import { adresseProjetWeb, lireContexte, message, useWeb } from '../../api/etat';
import { clientRequetes, rangerReponse } from '../../api/requetes';
import { direEchec } from '../../api/saisies';
import { Alerte, Bouton, LienBouton, Marque, Silhouette, Tableau, Vide } from '../../atelier/base';
import { Case, ChampChoix, ChampTexte, Interrupteur } from '../../atelier/champs';
import { confirmer } from '../../atelier/saisie';
import { Page } from '../../gabarits';

const CLE = ['web', 'membres'] as const;
const DROITS: Record<string, string> = { lecteur: 'Lecteur', concepteur: 'Concepteur', responsable: 'Responsable' };
const PERMET = { Lecteur: 'Lit, essaie, joue les scénarios, exporte.', Concepteur: 'En plus : modifie le brouillon et demande la publication.', Responsable: 'En plus : publie, repart d\'une version, importe, gère les membres.' };
const OPTIONS = Object.entries(DROITS).map(([valeur, libelle]) => ({ valeur, libelle }));
const nomComplet = (p: any) => (p.identifiant ? `${p.nom} (${p.identifiant})` : p.nom);
const deQui = (nom: string) => (/^[aeiouyhâàéèêëîïôûü]/i.test(nom) ? `d'${nom}` : `de ${nom}`);

export default function Membres() {
  const w = useWeb();
  const { data, error } = useQuery({ queryKey: CLE, queryFn: () => appelerStudio('GET', `${adresseProjetWeb()}/membres`), refetchOnMount: 'always', enabled: Boolean(PROJET_WEB) });
  const [ajout, setAjout] = useState<{ personne: string | null; droit: string }>({ personne: null, droit: 'lecteur' });
  const [manque, setManque] = useState(false);
  const [nom, setNom] = useState<string | null>(null);
  const [occupe, setOccupe] = useState<string | null>(null);
  const titre = 'Membres';
  const phrase = 'Les personnes qui voient ce projet. Ces droits portent sur la conception, pas sur l\'application que vous décrivez.';
  if (!PROJET_WEB) return <Page titre={titre}><Vide titre="Cette page est celle du studio en ligne" action={<LienBouton href="#/modele/droits">Droits dans l'application</LienBouton>}><p>Ici, le projet est sur votre machine : vous seul le modifiez.</p></Vide></Page>;
  if (error) return <Page titre={titre} phrase={phrase}><Alerte ton="attention" titre="Les membres ne se lisent pas"><p>{(error as Error).message}</p></Alerte></Page>;
  if (!data || !w) return <Page titre={titre} phrase={phrase}><Silhouette annonce="Lecture des membres…" /></Page>;
  const l = data as any;
  const gere = w.droit === 'responsable' && Boolean(l.admissibles);
  const responsables = l.membres.filter((m: any) => m.droit === 'responsable');
  const seul = responsables.length === 1;
  const aide = l.assistantActif || l.agentsAdmis;

  /** Fait un geste, le dit, puis relit ce que la personne peut faire : elle a pu changer son propre droit. */
  const agir = (cle: string, f: () => Promise<string>) => {
    setOccupe(cle);
    void f().then(async (dit) => { message.poser({ ton: 'succes', titre: dit }); await lireContexte(); }, async (e) => { direEchec('Action impossible')(e); await lireContexte().catch(() => {}); await clientRequetes.invalidateQueries({ queryKey: CLE }); }).finally(() => setOccupe(null));
  };
  const definir = async (corps: Record<string, unknown>) => { await rangerReponse(CLE, await appelerStudio('POST', `${adresseProjetWeb()}/membres`, corps)); };
  const retirer = (m: any) => void confirmer({
    titre: `Retirer ${nomComplet(m)} du projet ?`, verbe: 'Retirer du projet', danger: true,
    note: `Son accès s'arrête tout de suite. ${l.auteurs.includes(m.id) ? 'Son travail reste dans le brouillon, à son nom' : 'Ses actes passés restent dans l\'historique'}${w.main?.id === m.id ? ', et la main se libère' : ''}.`,
    faire: async () => {
      await appelerStudio('DELETE', `${adresseProjetWeb()}/membres/${m.id}`);
      if (m.id === w.moi.id) { location.assign('/'); return; }
      await clientRequetes.invalidateQueries({ queryKey: CLE });
      message.poser({ ton: 'succes', titre: `${m.nom} ne fait plus partie du projet.` });
    },
  });
  const ajouter = () => {
    const p = l.admissibles.find((x: any) => x.id === ajout.personne);
    if (!p) { setManque(true); return; }
    agir('ajouter', async () => { await definir({ personne: p.id, droit: ajout.droit }); setAjout({ personne: null, droit: 'lecteur' }); return `${p.nom} fait partie du projet, avec le droit ${DROITS[ajout.droit]}.`; });
  };
  return (
    <Page titre={titre} phrase={phrase}>
      {w.archive && <Alerte titre="Ce projet est archivé"><p>Ses membres ne changent plus.</p></Alerte>}
      <Tableau legende="Membres du projet" lignes={l.membres as any[]} cle={(m) => m.id} colonnes={[
        { cle: 'personne', titre: 'Personne', large: true, cellule: (m) => <>{nomComplet(m)} {m.id === w.moi.id && <Marque>Vous</Marque>}</> },
        { cle: 'droit', titre: 'Droit', cellule: (m) => (gere && !(m.droit === 'responsable' && seul) ? <ChampChoix label={`Droit ${deQui(m.nom)}`} labelCache valeur={m.droit} options={OPTIONS} changer={(droit) => agir(m.id, async () => { await definir({ personne: m.id, droit }); return `${m.nom} a maintenant le droit ${DROITS[droit]}.`; })} /> : DROITS[m.droit]) },
        ...(aide ? [{ cle: 'aide', titre: 'Assistant et agents', cellule: (m: any) => (m.droit === 'lecteur' ? 'Pas pour un lecteur' : gere ? <Case label={<>Peut l'utiliser<span className="sr"> : {m.nom}</span></>} valeur={m.assistant} changer={(assistant) => agir(m.id, async () => { await definir({ personne: m.id, assistant }); return `${m.nom} ${assistant ? 'peut utiliser' : 'ne peut plus utiliser'} l'assistant dans ce projet.`; })} /> : m.assistant ? 'Peut l\'utiliser' : 'Non autorisé') }] : []),
        ...(gere ? [{ cle: 'retirer', titre: 'Retirer', cachee: true, cellule: (m: any) => <Bouton petit variante="nu" aria-label={`Retirer ${m.nom}`} empeche={m.droit === 'responsable' && seul ? `${m.nom} est seul responsable : donnez d'abord ce droit à une autre personne.` : null} onPress={() => retirer(m)}>Retirer</Bouton> }] : [])]} />
      {l.agentsAdmis && <p className="aide">« Assistant et agents » autorise l'IA du studio et les agents que la personne connecte elle-même, comme Claude ou ChatGPT. Un responsable peut toujours connecter les siens.</p>}
      {gere && seul && <p className="aide">{responsables[0].nom} est seul responsable : donnez ce droit à une autre personne avant de changer le sien ou de l'enlever du projet.</p>}
      {gere && (
        <>
          <section className="sous-partie"><h2>Ajouter une personne</h2>
            {l.admissibles.length ? <div className="ligne-formulaire"><ChampChoix label="Personne" valeur={ajout.personne} vide="Choisir…" options={l.admissibles.map((p: any) => ({ valeur: p.id, libelle: nomComplet(p) }))} changer={(personne) => { setAjout({ ...ajout, personne }); setManque(false); }} erreur={manque ? 'Choisissez une personne.' : null} /><ChampChoix label="Droit" valeur={ajout.droit} options={OPTIONS} changer={(droit) => setAjout({ ...ajout, droit })} /><Bouton isPending={occupe === 'ajouter'} onPress={ajouter}>Ajouter</Bouton></div> : <p>Toutes les personnes admises dans le studio font déjà partie du projet.</p>}
            <p className="aide">La liste montre les personnes admises dans le studio. Pour en admettre une autre, demandez à l'administrateur.</p></section>
          <section className="sous-partie"><h2>Nom du projet</h2>
            <div className="ligne-formulaire"><ChampTexte label="Nom" valeur={nom ?? w.libelle} changer={(v) => setNom(v.slice(0, 80))} /><Bouton isPending={occupe === 'nom'} empeche={(nom ?? w.libelle).trim() && nom !== null && nom.trim() !== w.libelle ? null : 'Écrivez d\'abord un autre nom.'} onPress={() => agir('nom', async () => { const { libelle } = await appelerStudio('POST', `${adresseProjetWeb()}/nom`, { libelle: nom }); setNom(null); return `Le projet s'appelle maintenant « ${libelle} ».`; })}>Renommer</Bouton></div>
            <p className="aide">Celui de la liste des projets. L'adresse du projet et le titre de l'application ne changent pas.</p></section>
          <section className="sous-partie"><h2>Publication</h2>
            <Interrupteur label="Faire publier par une autre personne" valeur={Boolean(w.autrePersonne)} changer={(autrePersonne) => agir('regle', async () => { await appelerStudio('POST', `${adresseProjetWeb()}/reglages`, { autrePersonne }); return autrePersonne ? 'Une autre personne devra publier.' : 'La règle de publication est levée.'; })} />
            <p className="aide">Qui a modifié le brouillon ne peut pas le publier : un autre responsable le relit et publie.{w.autrePersonne && seul ? ' Ce projet n\'a qu\'un responsable : s\'il modifie le brouillon, personne ne pourra le publier.' : ''}</p></section>
        </>
      )}
      <section className="sous-partie"><h2>Ce que permet chaque droit</h2><dl className="deux-colonnes">{Object.entries(PERMET).map(([d, t]) => <div key={d}><dt>{d}</dt><dd>{t}</dd></div>)}</dl></section>
    </Page>
  );
}
