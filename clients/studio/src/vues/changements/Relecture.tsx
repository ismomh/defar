// Relecture d'un brouillon entier : la différence entre le projet et la copie de travail, quelles que soient les étapes
// qui l'ont produite ; à droite, son effet. On publie d'ici.
import { useState } from 'react';
import { origineEtape } from '../../../../../src/studio/interface.js';
import { ErreurApi } from '../../api/client';
import { ecrireEnFile } from '../../api/saisies';
import { Alerte, date, LienBouton, Marque, pluriel, Replie, Vide } from '../../atelier/base';
import { aller, useRoute } from '../../cadre/route';
import { Decision, Page, SelonFiche } from '../../gabarits';
import { DEPLIE_JUSQUA, groupesDeLaRelecture, sansPoint, sorteDe } from '../../metier/revue';
import { Controle, DemanderRelecture, DetailChangements, RelectureDemandee, useFermee, useFraiche } from './commun';
import { Effet, useApercuChangement, type Source } from './Effet';
import { decisionsAPrendre, EffetDonnees, useMiseAJour } from './EffetDonnees';
import { BoutonPublier } from './BoutonPublier';

export default function Relecture() {
  const requete = useFraiche<any>(['relecture'], '/api/brouillon/relecture');
  if (requete.error instanceof ErreurApi && [404, 409].includes(requete.error.status)) {
    return <Page titre="Relecture du brouillon"><Vide titre="Aucun brouillon ouvert" action={<LienBouton href="#/brouillon">Voir la page Brouillon</LienBouton>}><p>La relecture porte sur le brouillon ouvert : il a été publié ou abandonné, ou n'a pas encore été ouvert.</p></Vide></Page>;
  }
  return <SelonFiche requete={requete} retour="#/brouillon">{(r) => <UneRelecture r={r} />}</SelonFiche>;
}

const Etape = ({ e }: { e: any }) => (
  <li><strong>Étape {e.numero}</strong> : {e.saisies ? `saisies directes (${pluriel(e.lignes ?? 0, 'saisie')})` : e.reprise || e.annule ? e.demande : e.horsOutillage ? 'modifications faites hors des étapes' : <a href={`#/propositions/${e.proposition}`}>{e.demande ?? `proposition ${e.proposition}`}</a>}
    <small className="sous-ligne">{[e.source || e.saisies ? origineEtape(e) : null, e.office && 'appliquée d\'office', e.defaite && `annulée par l'étape ${e.defaite}`, e.changementsInconnus ? 'changements non détaillés' : pluriel(e.changements, 'changement')].filter(Boolean).join(', ')}</small></li>
);
const Changement = ({ c }: { c: any }) => <article className="changement est-fige"><h4>{sansPoint(c.resume)} {c.horsEtapes ? <Marque ton="modifie">Hors des étapes</Marque> : <small>{sorteDe({ changements: [c], operation: { op: '' } })}</small>}</h4><DetailChangements changements={[c]} /></article>;

/** « Demandes, Pays et 3 autres » : les premiers noms d'une liste. */
const quelques = (noms: string[], n = 6) => (noms.length > n ? `${noms.slice(0, n).join(', ')} et ${noms.length - n} autres` : noms.join(', '));
/** La première version se relit comme une application, avant la liste de ses changements. */
function Contenu({ c }: { c: any }) {
  const lignes: [string, string | null][] = [
    ['Ce qu\'elle gère', quelques(c.objets)], ['Qui s\'en sert', c.roles.length ? quelques(c.roles) : 'Aucun rôle pour l\'instant'],
    ['Écrans', String(c.ecrans)], ['Circuits d\'approbation', c.circuits ? String(c.circuits) : null], ['Règles', c.regles ? String(c.regles) : null], ['Scénarios qui la vérifient', c.scenarios ? String(c.scenarios) : 'Aucun'],
  ];
  return (
    <section className="changements-groupe contenu-application" aria-label="L'application en bref"><h2>L'application en bref</h2>
      <p className="aide">C'est la première version : rien n'était encore publié.</p>
      <dl className="deux-colonnes">{lignes.filter(([, v]) => v).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
      <p><LienBouton href="#/dossier?etat=brouillon">Lire le dossier complet</LienBouton></p>
    </section>
  );
}

function UneRelecture({ r }: { r: any }) {
  const { requete } = useRoute();
  const fermee = useFermee();
  const [demande, setDemande] = useState(false);
  const b = r.brouillon;
  const persona = requete.get('persona');
  const source: Source = { cle: ['relecture', b.id], base: '/api/brouillon' };
  const personnes = useApercuChangement(source, persona, true).data?.personas ?? [];
  const { data: maj } = useMiseAJour('brouillon');
  const actives = r.etapes.filter((e: any) => e.statut !== 'annulée');
  const annulees = r.etapes.length - actives.length;
  const erreurs = r.controle.erreurs;
  const n = r.changements.length;
  const h = r.horsEtapes;
  const annotable = { notes: b.annotations ?? [], chemin: fermee ? null : '/api/brouillon/annotations' };
  const changements = (
    <>
      <RelectureDemandee demandes={b.revues ?? []}><p className="aide">Le brouillon reste à publier ou à abandonner ici.</p></RelectureDemandee>
      <Controle introduites={r.controle.introduites} corrigees={r.controle.corrigees} bon={r.controle.valide ? 'Le modèle reste valide.' : 'Aucune erreur de plus ; le projet en avait déjà.'} dit={(x) => `Publier introduirait ${x} dans le projet`} />
      {r.contenu && <Contenu c={r.contenu} />}
      {h && <Alerte ton="attention" titre={`${h.changements ? pluriel(h.changements.length, 'changement fait', 'changements faits') : 'Brouillon modifié'} à la main, hors des étapes (${h.etape ? `depuis l'étape ${h.etape}` : 'depuis son ouverture'})`}><p>Ils ne viennent d'aucune proposition. Ils sont marqués « hors des étapes » ci-dessous ; un retour à une étape les écarterait.</p></Alerte>}
      <section className="changements-groupe"><h2>Changements par rapport au projet</h2>
        {!n ? <p className="aide">Aucun changement : le brouillon est identique au projet.</p> : groupesDeLaRelecture(r.changements).map((m) => (
          <section key={m.cle} className="sous-partie"><h3>{m.label}</h3>
            {m.elements.map((e) => <Replie key={e.cle} titre={e.label} niveau={4} ouvert={n <= DEPLIE_JUSQUA} resume={`${pluriel(e.indices.length, 'changement')}${e.indices.some((i) => r.changements[i].horsEtapes) ? ', hors des étapes' : ''}`}>{e.indices.map((i) => <Changement key={i} c={r.changements[i]} />)}</Replie>)}
          </section>))}</section>
      <Replie titre="Étapes" niveau={2} resume={`${pluriel(actives.length, 'étape')}${annulees ? `, ${pluriel(annulees, 'annulée')} sans effet ici` : ''}`}>{actives.length ? <ol className="lignes">{actives.map((e: any) => <Etape key={e.numero} e={e} />)}</ol> : <p className="aide">Le brouillon n'a reçu aucune proposition ni saisie.</p>}</Replie>
      <p className="aide">Les résumés sont calculés par la plateforme à partir du modèle, jamais rédigés par l'IA.</p>
    </>
  );
  return (
    <>
      <Decision titre={`Relire « ${b.nom} »`} etat={<>Brouillon {b.id} · ouvert le {date(b.ouvert)}{b.revues?.length > 0 && <> <Marque ton="accent">En relecture</Marque></>}</>}
        actions={[!fermee && { libelle: 'Demander une relecture…', icone: 'image', faire: () => setDemande(true) }, { libelle: 'Revenir au brouillon', icone: 'retour', href: '#/brouillon' }]}
        changements={changements}
        effet={<Effet annotable={annotable} source={source} cle={`relecture:${b.id}`} persona={persona} choisirPersonne={(x) => aller(`#/brouillon/revue?persona=${encodeURIComponent(x)}`, { remplacer: true })} sur="Après publication, par rapport au projet."
          donnees={maj?.enService ? { contenu: <EffetDonnees etat="brouillon" fermee={fermee} />, attente: maj.enAttente } : null} />}
        compte={<>{erreurs ? `Le brouillon a ${pluriel(erreurs, 'erreur')}, à corriger avant de publier.` : pluriel(n, 'changement à publier', 'changements à publier')}{maj?.enAttente > 0 && <small className="sous-ligne">{decisionsAPrendre(maj.enAttente)} sur les données : vous pouvez publier maintenant et décider plus tard, seule la version attendra.</small>}</>}
        decision={<><LienBouton href="#/brouillon">Revenir au brouillon</LienBouton><BoutonPublier erreurs={erreurs} /></>} />
      {demande && <DemanderRelecture personnes={personnes} quoi="le brouillon reste à publier ou à abandonner ici." fermer={() => setDemande(false)} envoyer={(personas) => ecrireEnFile('/api/brouillon/revue', personas.length ? { personas } : {})} />}
    </>
  );
}
