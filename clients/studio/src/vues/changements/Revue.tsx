// Revue d'une proposition : ce qui change et les choix à gauche, l'effet à droite, la décision en bas. Rien n'est gardé
// d'avance, « Ajouter au brouillon » attend que tout soit tranché, et la version acceptée est celle qui est à l'écran.
import { useQuery } from '@tanstack/react-query';
import { useMemo, useState, type ReactNode } from 'react';
import { ToggleButton, ToggleButtonGroup } from 'react-aria-components';
import { aTrancher, etatRevue, etiquettesLigne, libelleOrigine, lignesLiees, listeBornee, majuscule, perimetreTexte, titreLigne, toutGarder } from '../../../../../src/studio/interface.js';
import { appeler, ErreurApi } from '../../api/client';
import { message } from '../../api/etat';
import { clientRequetes, CLES, useProjet } from '../../api/requetes';
import { ecrireEnFile } from '../../api/saisies';
import { Alerte, Bouton, date, Marque, pluriel } from '../../atelier/base';
import { ChampTexte } from '../../atelier/champs';
import { confirmer, Fenetre } from '../../atelier/saisie';
import { essayer } from '../../cadre/Cadre';
import { aller, useRoute } from '../../cadre/route';
import { Decision, SelonFiche } from '../../gabarits';
import { confierALAssistant } from '../../metier/assistant';
import { choisir, demandeDeRefaire, enClair, nomDeLigne, phraseEffet, sansPoint, sorteDe, statutDe, type Choix } from '../../metier/revue';
import { Controle, DemanderRelecture, DetailChangements, oublierDecisions, poserDecisions, RelectureDemandee, useDecisions, useFermee, useFraiche, useRetardee } from './commun';
import { annulerProposition, EtiquetteOffice } from './office';
import { Effet, useApercuChangement, type Source } from './Effet';
import { Rejeu } from './Rejeu';

export default function Revue() {
  const { id } = useRoute();
  const requete = useFraiche<any>(['proposition', id], `/api/propositions/${id}`);
  return <SelonFiche requete={requete} retour="#/propositions">{(p) => <UneRevue key={p.id} p={p} />}</SelonFiche>;
}

// ---- Lignes ------------------------------------------------------------------------------------------------------

/** « Garder | Écarter », sans choix d'avance. */
const ChoixLigne = ({ l, choix, changer, empeche }: { l: any; choix: Choix | undefined; changer: (c: Choix) => void; empeche: boolean }) => (
  <ToggleButtonGroup className="segmente" aria-label={`Choix pour : ${titreLigne(l)}`} selectionMode="single" selectedKeys={choix ? [choix] : []} isDisabled={empeche} onSelectionChange={(s) => { const v = [...s][0] as Choix | undefined; if (v) changer(v); }}>
    <ToggleButton id="garder">Garder</ToggleButton><ToggleButton id="ecarter">Écarter</ToggleButton>
  </ToggleButtonGroup>
);
const Etiquettes = ({ l }: { l: any }) => { const e = etiquettesLigne(l); return e.length ? <p className="etiquettes">{e.map((x: any) => <Marque key={x.texte} ton={/suppression/.test(x.classe) ? 'retire' : /hypothese/.test(x.classe) ? 'hypothese' : 'modifie'}>{x.texte}</Marque>)}</p> : null; };

/** Lignes qui activent une capacité, et celles qui s'en servent : elles se choisissent ensemble. */
function Liens({ p, l }: { p: any; l: any }) {
  const titre = (i: number) => { const x = p.lignes.find((y: any) => y.indice === i); return x ? sansPoint(titreLigne(x)) : `ligne ${i + 1}`; };
  const textes = (p.liens ?? []).flatMap((x: any) => [
    ...(x.activation === l.indice ? [`Active la capacité « ${x.label ?? x.capacite} », dont se ${x.lignes.length > 1 ? `servent ${x.lignes.length} lignes` : 'sert une ligne'} : elles vont ensemble.`] : []),
    ...(x.lignes.includes(l.indice) ? [`Se sert de la capacité « ${x.label ?? x.capacite} », activée par la ligne « ${titre(x.activation)} » : elles vont ensemble.`] : []),
  ]);
  return textes.map((t: string) => <p className="aide" key={t}>{t}</p>);
}
/** Ce qui a changé depuis que l'analyste a lu cette ligne. */
const DepuisLaLecture = ({ p, l }: { p: any; l: any }) => (
  <>
    {l.changee && <p className="depuis"><Marque ton="modifie">Changée depuis votre relecture</Marque> {l.changee.effet ? 'Même résumé, mais l\'endroit ou le contenu qu\'elle modifie a changé : relisez-la dans l\'effet.' : `Avant : ${enClair(l.changee.avant.join(' ; ')) || 'aucun changement'}`}</p>}
    {p.statut === 'en attente' && p.rejeu?.marques?.signalements?.includes(l.indice) && <p className="depuis"><Marque ton="modifie">Signalement changé depuis votre relecture</Marque></p>}
  </>
);
const Sensible = ({ x, titre }: { x: any; titre: boolean }) => (
  <div className="sensible">
    {titre && <strong>{x.titre}</strong>}
    <dl className="avant-apres"><div><dt>Avant</dt><dd>{x.avant}</dd></div><div><dt>Après</dt><dd>{x.apres}</dd></div></dl>
    <p><strong>Pourquoi c'est signalé.</strong> {x.pourquoi}</p>
  </div>
);

interface PropsLigne { p: any; l: any; choix: Choix | undefined; entraine?: any; poser: (c: Choix) => void; empeche: boolean; effet?: string | null }
function UneLigne({ p, l, choix, entraine, poser, empeche, effet }: PropsLigne) {
  const point = aTrancher(l);
  const sensibles: any[] = l.sensibles ?? [];
  const aides = etiquettesLigne(l).map((e: any) => e.aide).filter(Boolean);
  const par = entraine && p.lignes.find((x: any) => x.indice === entraine.par);
  const titre = point ? nomDeLigne(l) : sansPoint(titreLigne(l));
  return (
    <article className={`changement${point ? ' est-signale' : ''}${choix ? ` est-${choix}` : ''}`} id={`ligne-${l.indice}`} tabIndex={-1} aria-label={titre}>
      {point && <Etiquettes l={l} />}
      <h3>{titre} {!point && <small>{sorteDe(l)}</small>}</h3>
      <DepuisLaLecture p={p} l={l} /><Liens p={p} l={l} />
      {sensibles.map((x, i) => <Sensible key={i} x={x} titre={sensibles.length > 1} />)}
      {effet && <p><strong>Effet sur le jeu d'essai.</strong> {effet}</p>}
      {point && (l.pourquoi || aides.length > 0) && <p>{l.pourquoi && <><strong>{p.source === 'assistant' || p.source === 'agent' ? 'Ce que dit l\'assistant.' : 'Pourquoi.'}</strong> {l.pourquoi} </>}{aides.length > 0 && <span className="aide">Signalé aussi : {aides.join(' ; ')}.</span>}</p>}
      {sensibles.length > 0 ? <details className="technique"><summary>Détail du changement</summary><DetailChangements changements={l.changements} premier={titreLigne(l) !== sensibles[0].titre} /></details> : <DetailChangements changements={l.changements} pourquoi={point ? null : l.pourquoi} />}
      <div className="changement-choix">
        {entraine ? <p className="aide">{par ? `Écarté avec « ${sansPoint(titreLigne(par))} », dont il dépend.` : `Ne s'applique pas à ces choix : ${entraine.message}`}</p>
          : <><ChoixLigne l={l} choix={choix} changer={poser} empeche={empeche} />{point && <span className="aide" role="status">{choix === 'garder' ? 'Vous le gardez.' : choix ? 'Vous l\'écartez : rien ne change sur ce point.' : 'À trancher'}</span>}</>}
      </div>
    </article>
  );
}

/** Ligne d'une proposition décidée ou périmée : on la relit, on n'y choisit rien. */
function LigneFigee({ p, l }: { p: any; l: any }) {
  const ecrites: Set<number> | null = p.statut === 'acceptée' && p.decision?.indices ? new Set(p.decision.indices) : null;
  const perime = p.statut === 'périmée' ? p.peremption : null;
  const echec = perime?.echec?.indice === l.indice ? perime.echec : null;
  const donne = echec ? null : (perime?.lignes ?? []).find((x: any) => x.indice === l.indice);
  return (
    <article className="changement est-fige" id={`ligne-${l.indice}`} tabIndex={-1} aria-label={sansPoint(titreLigne(l))}>
      <Etiquettes l={l} />
      <h3>{sansPoint(titreLigne(l))} {ecrites && <Marque ton={ecrites.has(l.indice) ? 'ajoute' : 'neutre'}>{ecrites.has(l.indice) ? 'Gardée' : 'Écartée'}</Marque>}</h3>
      {echec && <p className="depuis"><Marque ton="retire">Ne s'applique plus</Marque> {echec.message}</p>}
      {donne && <p className="depuis"><Marque ton="modifie">Donnerait maintenant</Marque> {donne.effet ? 'le même résumé, mais pas au même endroit ni sur le même contenu' : enClair(donne.apres.join(' ; ')) || 'aucun changement'}</p>}
      <DepuisLaLecture p={p} l={l} />
      <DetailChangements changements={l.changements} pourquoi={l.pourquoi} />
    </article>
  );
}

// ---- Où en est la proposition ------------------------------------------------------------------------------------

function OuEnEst({ p, recalculer, occupe, fermee }: { p: any; recalculer: () => void; occupe: boolean; fermee: boolean }) {
  const d = p.decision ?? {};
  const recalcul = p.statut === 'en attente' ? p.recalculs?.at(-1) : null;
  const nouvelles = p.statut === 'en attente' ? (p.rejeu?.marques?.introduites ?? []).map((i: number) => p.introduites[i]).filter(Boolean) : [];
  return (
    <>
      {p.statut === 'acceptée' && (
        <Alerte ton="succes" titre={`Acceptée le ${date(d.date)}${d.cible === 'brouillon' ? ` dans le brouillon ${d.brouillon ?? ''}${d.etape ? ` (étape ${d.etape})` : ''}` : ''}`} actions={<><Bouton icone="jouer" onPress={() => void essayer()}>Essayer l'application</Bouton>{!fermee && d.cible === 'brouillon' && !d.publication && <Bouton icone="annuler" onPress={() => annulerProposition(p)}>Annuler la proposition</Bouton>}</>}>
          {d.office && <p><EtiquetteOffice /> Vous n'avez pas relu ces lignes une à une.</p>}
          <p>{pluriel(d.acceptees ?? 0, 'ligne gardée', 'lignes gardées')}, {pluriel(d.rejetees ?? 0, 'écartée')}.{d.cible === 'brouillon' && !d.publication ? ' Le projet ne change qu\'à la publication du brouillon.' : ''}{d.valide === false ? ' Le projet a des erreurs après acceptation.' : ''}</p>
          {(d.ecrits?.length > 0 || d.supprimes?.length > 0) && <details className="technique"><summary>Fichiers écrits</summary>{d.ecrits?.length > 0 && <p>Écrits : <code>{d.ecrits.join(', ')}</code></p>}{d.supprimes?.length > 0 && <p>Supprimés : <code>{d.supprimes.join(', ')}</code></p>}</details>}
        </Alerte>)}
      {p.statut === 'refusée' && <Alerte titre={`Écartée le ${date(d.date)}`}><p>Rien n'a été écrit dans le projet.</p></Alerte>}
      {p.statut === 'périmée' && (
        <Alerte ton="attention" titre="Proposition périmée" actions={!fermee && <><Bouton isPending={occupe} onPress={recalculer}>Recalculer sur l'état actuel</Bouton>{p.peremption?.echec && <Bouton variante="nu" icone="assistant" onPress={() => confierALAssistant({ demande: demandeDeRefaire(p), suite: false, cible: null, mode: 'proposer' })}>Demander à l'assistant de la refaire</Bouton>}</>}>
          <p>{p.peremption?.texte ? `${majuscule(sansPoint(p.peremption.texte))}.` : 'Le projet a changé depuis cette proposition.'} Elle ne peut pas être acceptée telle quelle : recalculez-la sur l'état actuel, sans assistant et sous le même numéro. Les lignes qui changent seront marquées.</p>
        </Alerte>)}
      {recalcul && <p className="aide">Recalculée sur l'état actuel le {date(recalcul.date)} : {recalcul.lignes.length ? `${pluriel(recalcul.lignes.length, 'ligne changée', 'lignes changées')}, à relire ci-dessous` : 'aucune ligne ne change'}.</p>}
      {p.statut === 'en attente' && p.rejeu && <p className="aide">Mise à jour sur l'état actuel le {date(p.rejeu.date)}, lignes inchangées.</p>}
      {nouvelles.length > 0 && <Alerte ton="attention" titre={`Depuis votre relecture, ${pluriel(nouvelles.length, 'anomalie nouvelle', 'anomalies nouvelles')}`}><ul className="lignes">{nouvelles.map((a: any, i: number) => <li key={i}>{a.message}</li>)}</ul></Alerte>}
      {p.statut === 'en attente' && p.retenue && <Alerte ton="attention" titre="Laissée à votre relecture"><p>Elle n'a pas été appliquée d'office : {p.retenue.raisons.join(' ; ')}.</p></Alerte>}
      {p.annulations?.length > 0 && <Alerte titre={p.annulations.length > 1 ? `Acceptée puis annulée ${p.annulations.length} fois` : 'Acceptée puis annulée'}>
        {p.annulations.map((a: any, i: number) => <p key={i}>Acceptée le {date(a.decision?.date)} (étape {a.etape} du brouillon {a.brouillon}), annulée le {date(a.date)}{a.defaite ? '' : ` par un retour à l'étape ${a.retour}`}.</p>)}
        {p.statut === 'en attente' && <p>Elle s'applique à l'état rétabli : vous pouvez l'accepter de nouveau ou l'écarter.</p>}</Alerte>}
    </>
  );
}

/** Retours du relecteur, notés par l'analyste ; ils n'ont aucun effet sur la décision. */
function Retours({ p, fermee }: { p: any; fermee: boolean }) {
  const [saisie, setSaisie] = useState(false);
  const recalcul = p.recalculs?.at(-1)?.date ?? null;
  const retours = p.revue?.retours ?? [];
  return (
    <RelectureDemandee demandes={p.revue?.demandes ?? []} recalcul={recalcul}>
      {retours.map((r: any, i: number) => <blockquote key={i}><p>{r.texte}</p><footer className="aide">{r.auteur}, {date(r.date)}{recalcul && r.date < recalcul ? ', sur une version antérieure' : ''}</footer></blockquote>)}
      {!retours.length && <p className="aide">Aucun retour du relecteur enregistré.</p>}
      {!fermee && <div><Bouton petit onPress={() => setSaisie(true)}>Noter le retour du relecteur</Bouton></div>}
      {saisie && <NoterRetour id={p.id} fermer={() => setSaisie(false)} />}
    </RelectureDemandee>
  );
}
function NoterRetour({ id, fermer }: { id: string; fermer: () => void }) {
  const [auteur, setAuteur] = useState('');
  const [texte, setTexte] = useState('');
  const [refus, setRefus] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);
  const envoyer = async () => {
    if (!auteur.trim() || !texte.trim()) { setRefus('Donnez le nom du relecteur et ce qu\'il dit.'); return; }
    setOccupe(true);
    try { await ecrireEnFile(`/api/propositions/${id}/retours`, { auteur: auteur.trim(), texte: texte.trim() }); fermer(); } catch (e) { setRefus((e as Error).message); setOccupe(false); }
  };
  return (
    <Fenetre titre="Noter le retour du relecteur" fermer={fermer}>
      <ChampTexte label="Relecteur" valeur={auteur} changer={setAuteur} requis /><ChampTexte label="Son retour" type="zone" valeur={texte} changer={setTexte} aide="Tel qu'il l'a écrit" requis />
      {refus && <p className="est-faute" role="alert">{refus}</p>}
      <div className="gestes est-fin"><Bouton onPress={fermer}>Annuler</Bouton><Bouton variante="principal" isPending={occupe} onPress={() => void envoyer()}>Enregistrer le retour</Bouton></div>
    </Fenetre>
  );
}

// ---- La revue ----------------------------------------------------------------------------------------------------

function UneRevue({ p }: { p: any }) {
  const { requete, adresse } = useRoute();
  const { data: projet } = useProjet();
  const decisions = useDecisions(p);
  const fermee = useFermee();
  const [occupe, setOccupe] = useState<string | null>(null);
  const [relecture, setRelecture] = useState(false);
  const ouverte = p.statut === 'en attente';
  const cle = useMemo(() => ['proposition', p.id, p.version ?? null] as const, [p.id, p.version]);

  // Ce que la plateforme recalcule sur les choix faits, regroupé quand on choisit vite.
  const voulues = useRetardee(etatRevue(p, decisions).voulues.join(','));
  const rejeu = useQuery({ queryKey: [...cle, 'scenarios', voulues], queryFn: () => appeler<any>('GET', `/api/propositions/${p.id}/scenarios?indices=${voulues}`), enabled: ouverte && voulues !== '', placeholderData: (avant: any) => avant });
  const aJour = !rejeu.isPlaceholderData && voulues === etatRevue(p, decisions).voulues.join(',');
  const entraines: any[] = (voulues && rejeu.data?.entraines) || [];
  const r = etatRevue(p, decisions, entraines.map((x) => x.indice));
  const effets = useQuery({ queryKey: [...cle, 'effets'], queryFn: () => appeler<any>('GET', `/api/propositions/${p.id}/effets`), enabled: ouverte && p.lignes.some((l: any) => l.sensibles?.some((x: any) => ['portee', 'droit'].includes(x.nature))) });
  const composees = useRetardee(r.composees.join(','));
  const source: Source = { cle, base: `/api/propositions/${p.id}`, indices: ouverte ? composees : p.lignes.map((l: any) => l.indice).join(','), vide: ouverte && composees === '' };
  const persona = requete.get('persona');
  const personnes = useApercuChangement(source, persona, ouverte && !source.vide).data?.personas ?? [];

  const poser = (l: any, choix: Choix) => poserDecisions(p.id, () => choisir(decisions, [l.indice, ...lignesLiees(p, l.indice, choix === 'garder')], choix));
  const agir = async (nom: string, faire: () => Promise<void>) => {
    if (occupe) return;
    setOccupe(nom);
    try { await faire(); } catch (e) { message.poser({ ton: 'erreur', titre: 'Rien n\'est écrit', texte: (e as Error).message }); } finally { setOccupe(null); }
  };
  const recalculer = () => agir('recalculer', async () => {
    const x = await ecrireEnFile(`/api/propositions/${p.id}/recalculer`, {});
    const n = x.recalcul.lignes.length;
    message.poser({ ton: n ? 'attention' : 'succes', titre: 'Proposition recalculée sur l\'état actuel', texte: n ? `${pluriel(n, 'ligne a changé', 'lignes ont changé')} depuis votre relecture : ${n > 1 ? 'elles sont marquées, relisez-les' : 'elle est marquée, relisez-la'} avant d'accepter.` : 'Aucune ligne ne change : vous pouvez l\'accepter.' });
  });
  const accepter = (brouillon: boolean) => agir(brouillon ? 'brouillon' : 'projet', async () => {
    try {
      const x = await ecrireEnFile(`/api/propositions/${p.id}/accepter`, { indices: r.retenues, brouillon, version: p.version });
      const dans = x.cible === 'brouillon';
      const ou = dans ? 'Le brouillon' : 'Le projet';
      oublierDecisions(p.id);
      message.poser({
        ton: x.valide ? 'succes' : 'attention', titre: `${pluriel(x.acceptees, 'ligne ajoutée', 'lignes ajoutées')} au ${dans ? `brouillon ${x.brouillon}` : 'projet'}`,
        texte: `${x.rejetees ? `${pluriel(x.rejetees, 'ligne écartée', 'lignes écartées')}. ` : ''}${x.valide ? `${ou} est valide.` : `${ou} a ${pluriel(x.erreurs.length, 'erreur')} : voyez les anomalies.`}${dans ? ' Essayez-le, puis publiez-le ou abandonnez-le.' : ''}`,
        ...(dans ? { liens: [{ libelle: 'Voir le brouillon', href: '#/brouillon' }] } : {}),
      });
    } catch (e) {
      const code = e instanceof ErreurApi ? e.code : null;
      if (code !== 'proposition-rejouee' && code !== 'proposition-perimee') throw e;
      await clientRequetes.invalidateQueries({ queryKey: ['proposition', p.id] });
      message.poser({ ton: 'attention', titre: 'Rien n\'est écrit : le projet a changé depuis votre relecture', texte: code === 'proposition-perimee' ? 'La proposition est périmée. Recalculez-la sur l\'état actuel avant de décider.' : 'La proposition est à jour, et vos choix sont gardés. Relisez ce qui est marqué, puis acceptez de nouveau.' });
    }
  });
  const refuser = () => confirmer({
    titre: 'Écarter cette proposition ?', verbe: 'Écarter la proposition', note: 'Rien n\'est écrit dans le projet. Elle reste lisible dans la liste, et ne peut plus être acceptée.', danger: true,
    faire: async () => { await ecrireEnFile(`/api/propositions/${p.id}/refuser`, {}); oublierDecisions(p.id); aller('#/propositions'); await clientRequetes.invalidateQueries({ queryKey: CLES.propositions }); },
  });

  const points = p.lignes.filter(aTrancher);
  const ecartees = p.lignes.some((l: any) => decisions[l.indice] === 'ecarter');
  const autres = p.lignes.filter((l: any) => !aTrancher(l));
  const ligne = (l: any): ReactNode => <UneLigne key={l.indice} p={p} l={l} choix={decisions[l.indice]} entraine={entraines.find((x) => x.indice === l.indice)} poser={(c) => poser(l, c)} empeche={Boolean(fermee || occupe)} effet={phraseEffet(effets.data?.effets?.[l.indice], listeBornee)} />;
  const rouges = r.pret ? rejeu.data?.rouges?.length ?? 0 : 0;
  // Une ligne entraînée dépend du dernier passage : tant qu'un nouveau tourne, ce qui serait écrit n'est pas encore sûr.
  const empeche = !r.pret ? `${r.libelle}.` : !aJour && entraines.length ? 'Vos derniers choix se vérifient…' : null;

  const ou = statutDe(p);
  const annotable = { notes: p.annotations ?? [], chemin: ouverte && !fermee ? `/api/propositions/${p.id}/annotations` : null };
  const changements = (
    <>
      <OuEnEst p={p} recalculer={() => void recalculer()} occupe={occupe === 'recalculer'} fermee={Boolean(fermee)} />
      <Retours p={p} fermee={Boolean(fermee)} />
      {!ouverte ? <><h2>Lignes de la proposition</h2>{p.lignes.map((l: any) => <LigneFigee key={l.indice} p={p} l={l} />)}</> : (
        <>
          {points.length > 0 && <section className="changements-groupe"><div className="ligne-regle"><h2>À regarder de près</h2><p className="aide" role="status">{r.attente}</p></div>
            <p className="aide">Ces changements touchent un droit, une règle, un circuit ou une attente, suppriment, supposent, ou vont au-delà de votre demande. Aucun choix n'est fait d'avance{autres.length ? ', et « Tout garder » ne les concerne pas' : ''}.</p>{points.map(ligne)}</section>}
          {autres.length > 0 && <section className="changements-groupe"><div className="ligne-regle"><h2>{points.length ? 'Autres changements' : 'Changements'}</h2>{!fermee && <Bouton petit isDisabled={Boolean(occupe)} onPress={() => poserDecisions(p.id, () => toutGarder(p, decisions))}>Tout garder</Bouton>}</div>{autres.map(ligne)}</section>}
          {/* Le contrôle de la proposition entière ne vaut plus dès qu'une ligne est écartée : on dit alors celui des choix faits. */}
          {!ecartees ? <Controle introduites={p.introduites} corrigees={p.corrigees} bon={p.valide ? 'Le modèle reste valide si vous gardez tout.' : 'Aucune anomalie introduite ; le modèle en avait déjà.'} dit={(n) => `Tout garder introduirait ${n}`} />
            : aJour && rejeu.data && <p className={rejeu.data.jouables ? undefined : 'est-faute'}>{rejeu.data.jouables ? 'Avec vos choix, le modèle n\'a pas d\'erreur.' : `Avec vos choix, le modèle a ${rejeu.data.deja ? 'encore ' : ''}des erreurs : ${rejeu.data.erreurs.join(' ; ')}`}</p>}
        </>
      )}
      <details className="technique"><summary>Périmètre de la demande</summary><p>{majuscule(perimetreTexte(p.perimetre))}</p></details>
      <p className="aide">Les résumés sont calculés par la plateforme à partir du modèle, jamais rédigés par l'IA ; seul le « pourquoi » vient de l'assistant.</p>
    </>
  );
  return (
    <>
      <Decision
        titre={p.demande ?? `Proposition ${p.id}`} etat={<>Proposition {p.id} · {libelleOrigine(p.source, p.acteur)} · {date(p.date)}{!ouverte && <> <Marque ton={ou.ton}>{ou.texte}</Marque></>}{ouverte && p.revue?.demandes?.length > 0 && <> <Marque ton="accent">En relecture</Marque></>}</>}
        actions={[ouverte && !fermee && { libelle: 'Demander une relecture…', icone: 'image', faire: () => setRelecture(true) }, { libelle: 'Toutes les propositions', icone: 'liste', href: '#/propositions' }]}
        changements={changements}
        effet={<Effet annotable={annotable} source={source} cle={`revue:${p.id}`} persona={persona} choisirPersonne={(x) => aller(`${adresse.split('?')[0]}?persona=${encodeURIComponent(x)}`, { remplacer: true })} fige={!ouverte} sur={ouverte ? 'Sans ce que vous écartez.' : 'Tel que figé à la décision.'}
          scenarios={ouverte ? { contenu: <Rejeu requete={rejeu} lignes={p.lignes} decisions={decisions} vide={!voulues} />, echecs: (voulues && rejeu.data?.rouges?.length) || 0 } : undefined} />}
        compte={!ouverte ? 'Cette proposition ne se décide plus ici.' : fermee ? `En lecture : ${fermee}` : <>{r.libelle}{rouges > 0 && <small className="sous-ligne">Vous pouvez continuer dans le brouillon. Le bon de livraison restera non conforme tant que {rouges > 1 ? 'ces scénarios échouent' : 'ce scénario échoue'}.</small>}</>}
        decision={ouverte && !fermee && <>
          <Bouton variante="nu" isDisabled={Boolean(occupe)} onPress={refuser}>Écarter la proposition</Bouton>
          {!projet?.brouillon && <Bouton empeche={empeche} isPending={occupe === 'projet'} onPress={() => void accepter(false)}>Écrire dans le projet</Bouton>}
          <Bouton variante="principal" empeche={empeche} isPending={occupe === 'brouillon'} onPress={() => void accepter(true)}>Ajouter au brouillon</Bouton></>}
      />
      {relecture && <DemanderRelecture personnes={personnes} quoi="vous pourrez noter son retour ici. La proposition reste à accepter ou à écarter." fermer={() => setRelecture(false)} envoyer={(personas) => ecrireEnFile(`/api/propositions/${p.id}/revue`, personas.length ? { personas } : {})} />}
    </>
  );
}
