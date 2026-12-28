// Fiche d'un scénario : le trajet du dossier sur son cycle de vie, ses étapes avec ce qu'on en attend et ce qui a été
// obtenu, qui le joue, ce qu'il vérifie. Un résultat dépassé par une modification n'est plus montré comme vrai.
import { useMemo, useState } from 'react';
import { adresseDe } from '../../../../../src/studio/adresses.js';
import { useFiche } from '../../api/requetes';
import type { Element, Fiche as TypeFiche } from '../../api/types';
import { Alerte, Bouton, date, Ligne, LigneAjouter, Marque, MenuActions, pluriel } from '../../atelier/base';
import { ChampTexte } from '../../atelier/champs';
import { confirmer, Fenetre, Formulaire, Propriete, useLecture, useSaisie } from '../../atelier/saisie';
import { ouvrirPanneau, useRoute } from '../../cadre/route';
import { Fiche, Partie, SelonFiche } from '../../gabarits';
import { useMagasin } from '../../magasin';
import { LienElement, useActionsAide } from '../../metier/Liens';
import { elementDuCycle } from '../../metier/cycles';
import { cyclesDuTrajet, elementScenario, etatEnClair, idDe, identifiant, TONS, trajet } from '../../metier/scenarios';
import { Schema } from '../../schema';
import { jeu, usePassage, useScenarios } from './commun';
import { FenetreConstats, FenetreEtape } from './Etape';
import { AlertesDuJeu, BoutonJouer } from './Jouer';

/** Au-delà, une étape verte se replie sur sa phrase : le passage reste lisible d'un coup d'œil. */
const LONG = 8;
type Ouverte = { sorte: 'etape'; position: number; nouvelle?: boolean; attente?: boolean } | { sorte: 'constats'; position: number; constats: any[] } | { sorte: 'copie' } | null;

function Trajet({ d, cycle, rouge }: { d: TypeFiche; cycle: Element; rouge: number | null }) {
  const requete = useFiche(cycle);
  const { panneau } = useRoute();
  const f = requete.data;
  const dessin = useMemo(() => (f ? trajet(d, f, rouge) : null), [d, f, rouge]);
  return (
    <SelonFiche requete={requete}>{(c) => (
      <Schema nom={`Trajet sur « ${c.label} »`} cle={`cycle:${c.module}/${c.fonctionnalite}/${c.nom}`} noeuds={dessin!.noeuds} liens={dessin!.liens} hauteur={340} actif={panneau?.sorte === 'transition' ? `transition:${panneau.nom}` : panneau?.sorte === 'etat' ? panneau.nom! : null}
        ouvrirNoeud={(code) => ouvrirPanneau(elementDuCycle(c, 'etat', code))} ouvrirLien={(id) => ouvrirPanneau(elementDuCycle(c, 'transition', id.slice(0, id.lastIndexOf('|'))))}
        legende={<span>En bleu, ce que fait le scénario, avec ses étapes{rouge ? ' ; en rouge, là où il échoue' : ''}</span>} />
    )}</SelonFiche>
  );
}

const MOTS = { true: ['Vérifié', 'ajoute'], false: ['Attendu', 'retire'], null: ['Non joué', 'neutre'] } as const;

function Etape({ d, i, joue, ouvrir }: { d: TypeFiche; i: number; joue: any; ouvrir: (o: Ouverte) => void }) {
  const element = elementScenario(d);
  const { saisir } = useSaisie(element);
  const fermee = useLecture();
  const e = d.etapes[i];
  const p = joue?.etapes?.[i] ?? null;
  const n = d.etapes.length;
  const op = { module: d.module, scenario: d.nom, position: i, attendue: d.definition.steps[i] };
  const deplacer = (vers: number) => void saisir({ op: 'deplacerEtape', ...op, nouvellePosition: vers });
  const attentes = e.attentes.length > 0 && (
    <ul className={`attentes${joue ? '' : ' est-non-joue'}`} aria-label="Ce qu'on attend">{e.attentes.map((a: any, j: number) => {
      const x = p?.attentes[j] ?? { ok: null };
      const [mot, ton] = joue ? MOTS[String(x.ok) as 'true'] : ['Attendu', 'neutre'] as const;
      return <li key={j}><Marque ton={ton}>{mot}</Marque><span>{a.phrase}{x.ok === false && <span className="obtenu">Obtenu : {x.obtenu}</span>}</span></li>;
    })}</ul>
  );
  const replie = n > LONG && attentes && p?.ok !== false;
  const vers = e.vise && adresseDe(e.vise);
  return (
    <li className={`etape-scenario${p ? (p.ok ? ' est-vert' : ' est-rouge') : ''}`} aria-label={`Étape ${i + 1}${p ? (p.ok ? ', verte' : ', rouge') : ''}`}>
      <span className="etape-rang" aria-hidden="true">{i + 1}</span>
      <div>
        <div className="ligne-regle">
          <p>{e.qui && <strong>{e.qui} </strong>}{e.texte}.{e.nom && <> Son nom ici : <strong>{e.nom}</strong>.</>}</p>
          {!fermee && (
            <MenuActions compact sujet={`Étape ${i + 1}`} actions={[
              !e.lecture && { libelle: 'Modifier l\'étape', icone: 'crayon', faire: () => ouvrir({ sorte: 'etape', position: i }) },
              { libelle: 'Ajouter une étape après', icone: 'plus', faire: () => ouvrir({ sorte: 'etape', position: i + 1, nouvelle: true }) },
              i > 0 && { libelle: 'Monter', icone: 'haut', faire: () => deplacer(i - 1) },
              i < n - 1 && { libelle: 'Descendre', icone: 'bas', faire: () => deplacer(i + 1) },
              n > 1 && { libelle: 'Retirer l\'étape…', icone: 'corbeille', danger: true, faire: () => void confirmer({ titre: `Retirer l'étape ${i + 1} ?`, verbe: 'Retirer', sansUtilise: true, element, op: { op: 'retirerEtape', ...op } }) },
            ]} />
          )}
        </div>
        {e.libelle && <p className="aide">{e.libelle}</p>}
        {replie ? <details className="suite"><summary>{pluriel(e.attentes.length, p?.ok ? 'vérification' : 'attente')}</summary>{attentes}</details> : attentes}
        {p?.ok === false && (
          <div className="echec-etape">
            {p.refus && <p><strong>L'application a refusé.</strong> {[p.refus.message, ...p.refus.details.filter((t: string) => !p.refus.message.includes(t))].join(' ')}</p>}
            {(p.autres ?? []).map((t: string) => <p key={t}>{t}</p>)}
            <div className="gestes">
              {!fermee && p.manque !== undefined && <Bouton petit onPress={() => ouvrir({ sorte: 'etape', position: p.manque })}>Compléter l'étape {p.manque + 1}</Bouton>}
              {!fermee && !e.lecture && <><Bouton petit onPress={() => ouvrir({ sorte: 'etape', position: i })}>Corriger l'étape</Bouton><Bouton petit onPress={() => ouvrir({ sorte: 'etape', position: i, attente: true })}>Corriger ce qu'on attend</Bouton></>}
              {vers && <LienElement element={e.vise}>Ouvrir « {e.vise.label} »</LienElement>}
            </div>
          </div>
        )}
        {p?.ok && p.constats?.length > 0 && !e.lecture && !fermee && <button type="button" className="lien-bouton" onClick={() => ouvrir({ sorte: 'constats', position: i, constats: p.constats })}>{p.constats.length > 1 ? `Voir ${p.constats.length} autres constats` : 'Voir un autre constat'}<span className="sr"> de l'étape {i + 1}</span></button>}
      </div>
    </li>
  );
}

/** Les personnes qui agissent, avec leurs rôles : à portée de main quand un droit fait échouer une étape. */
function QuiJoue({ d }: { d: TypeFiche }) {
  const { data: essai } = useFiche({ sorte: 'jeuEssai' });
  const etapes = new Map<string, number[]>();
  (d.definition.steps ?? []).forEach((e: any, i: number) => { if (e.as) etapes.set(e.as, [...(etapes.get(e.as) ?? []), i + 1]); });
  const role = (r: string) => essai?.rolesApplicatifs?.find((x: any) => x.nom === r)?.label ?? r;
  return (
    <Partie id="personnes" titre="Qui joue" compte={etapes.size} estVide={!etapes.size} vide="Personne : le temps passe seul." outils={<a href="#/modele/essai">Jeu d'essai</a>}>
      <ul className="lignes">{[...etapes].map(([nom, n]) => { const p = essai?.personas?.find((x: any) => x.nom === nom); return <li key={nom}>{p?.label ?? nom} <small>{[p && (p.roles.length ? p.roles.map(role).join(', ') : 'aucun rôle'), `${n.length > 1 ? 'étapes' : 'étape'} ${n.join(', ')}`].filter(Boolean).join(' · ')}</small></li>; })}</ul>
    </Partie>
  );
}

export function FicheScenario({ element }: { element: Element }) {
  const requete = useFiche(element);
  const passage = usePassage(element);
  const { data: liste } = useScenarios();
  const { enCours } = useMagasin(jeu);
  const assistant = useActionsAide();
  const fermee = useLecture();
  const [ouverte, setOuverte] = useState<Ouverte>(null);
  return (
    <SelonFiche requete={requete} retour="#/modele/scenarios">{(d) => {
      const id = idDe(d);
      const occupe = enCours === id || enCours === '*';
      const p = passage.data;
      const joue = !occupe && (p?.etat === 'vert' || p?.etat === 'rouge') ? p : null;
      const rouge = joue?.etat === 'rouge' ? joue.etape ?? null : null;
      const cycles = cyclesDuTrajet(d);
      const op = (faire: (v: any) => Record<string, unknown>) => (v: any) => ({ op: 'modifierScenario', module: d.module, scenario: d.nom, changements: faire(v) });
      const cites = d.exigences.length ? `Il vérifie ${d.exigences.map((x: any) => x.id).join(', ')} : ${d.exigences.length > 1 ? 'ces liens sont retirés' : 'ce lien est retiré'} avec lui.` : null;
      const ecart = (holdout: boolean) => void confirmer({
        titre: holdout ? 'Tenir ce scénario à l\'écart de l\'assistant ?' : 'Montrer ce scénario à l\'assistant ?', verbe: holdout ? 'Tenir à l\'écart' : 'Montrer', danger: false, sansUtilise: true, element, op: op(() => ({ holdout }))(null),
        note: holdout ? 'L\'assistant a pu lire ce scénario avant. Pour un vrai contrôle, écrivez un cas nouveau.' : 'Ce que l\'assistant aura lu ne se retire plus : ce scénario ne pourra plus servir de contrôle.',
      });
      const supprimer = () => void confirmer({ titre: `Supprimer « ${d.label} » ?`, note: cites, sansUtilise: true, element, vers: '#/modele/scenarios', op: { operations: [{ op: 'supprimerScenario', module: d.module, scenario: d.nom }, ...d.exigences.map((x: any) => ({ op: 'delierExigence', identifiant: x.id, scenario: id }))] } });
      const ajouter = () => setOuverte({ sorte: 'etape', position: d.etapes.length, nouvelle: true });
      const verifie = d.exigences.length + d.hypotheses.length;
      return (
        <Fiche element={element} nom={d.label!} sorte="Scénario" etat={occupe ? <Marque>En cours</Marque> : p && <Marque ton={TONS[p.etat as 'vert']}>{etatEnClair(p)}</Marque>} liste={{ href: '#/modele/scenarios', libelle: 'Scénarios' }}
          titre={<Propriete seul type="titre" label="Ce que montre le scénario" valeur={d.label} requis op={op((label) => ({ label }))} />}
          phrase={<><Propriete seul type="zone" label="Description" valeur={d.description} invite="Ajouter une description" op={op((description) => ({ description }))} /><p className="aide">Dans la fonctionnalité <LienElement element={{ sorte: 'fonctionnalite', module: d.module, nom: d.fonctionnalite }}>{d.fonctionnaliteLabel}</LienElement>{joue && `. Joué le ${date(joue.date)}, sur le moteur de référence`}.</p></>}
          principale={<BoutonJouer id={id} deja={Boolean(p && p.etat !== 'non joué')} />}
          actions={[
            !fermee && { libelle: 'Dupliquer…', icone: 'copier', faire: () => setOuverte({ sorte: 'copie' }) },
            !fermee && (d.tenu ? { libelle: 'Montrer à l\'assistant…', icone: 'assistant', faire: () => ecart(false) } : { libelle: 'Tenir à l\'écart de l\'assistant…', icone: 'verrou', faire: () => ecart(true) }),
            ...(d.tenu ? [] : assistant(element, `Scénario ${d.label}`)),
            !fermee && { libelle: 'Supprimer…', icone: 'corbeille', danger: true, faire: supprimer },
          ]}>
          <div className="alertes-fiche">
            <AlertesDuJeu id={id} />
            {p?.etat === 'périmé' && !occupe && <Alerte titre="À jouer de nouveau">{p.cause.startsWith('avant') ? `Dernier passage : ${p.avant}, ${p.cause}.` : `Dernier passage : ${p.avant} ; depuis, ${p.cause}.`}</Alerte>}
            {joue?.erreur && <Alerte ton="erreur" titre="La situation de départ n'a pas pu être posée">{joue.erreur}</Alerte>}
            {d.tenu && <p className="aide"><Marque>Tenu à l'écart</Marque> Vous le voyez et le jouez ; l'assistant ne le voit jamais. Il sert à vérifier son travail sur un cas qu'il n'a pas pu préparer.</p>}
          </div>
          {cycles.length > 0 && !matchMedia('(max-width: 720px)').matches && <Partie id="trajet" titre="Trajet du dossier">{cycles.map((c) => <Trajet key={adresseDe(c)} d={d} cycle={c} rouge={rouge} />)}</Partie>}
          <Partie id="etapes" titre="Étapes" compte={d.etapes.length} ajouter={{ libelle: 'Ajouter une étape', faire: ajouter }}>
            <ol className="etapes-scenario">{d.etapes.map((_e: any, i: number) => <Etape key={i} d={d} i={i} joue={joue} ouvrir={setOuverte} />)}</ol>
            {!fermee && <LigneAjouter faire={ajouter}>Ajouter une étape…</LigneAjouter>}
          </Partie>
          {d.depart.length > 0 && <Partie id="depart" titre="Situation de départ"><ul className="lignes">{d.depart.map((t: string) => <li key={t}>{t}</li>)}</ul><p className="aide">En plus du jeu d'essai. Elle se lit ici, sans se modifier.</p></Partie>}
          <QuiJoue d={d} />
          <Partie id="verifie" titre="Ce qu'il vérifie" compte={verifie} estVide={!verifie && !d.couvre.length} vide="Aucune exigence du besoin." outils={<a href="#/besoin">Besoin</a>}>
            <ul className="lignes">{d.exigences.map((x: any) => <li key={x.id}><a href={`#/besoin?exigence=${x.id}`}>{x.id}</a> {x.texte}</li>)}{d.hypotheses.map((x: any) => <li key={x.id}><a href={`#/besoin?hypothese=${x.id}`}>{x.id}</a> {x.texte} <small>hypothèse</small></li>)}</ul>
            {d.couvre.length > 0 && <p className="aide">Couvre : {d.couvre.map((x: any, i: number) => <span key={x.cle}>{i > 0 && ', '}{x.sorte && adresseDe(x) ? <LienElement element={x}>{x.label}</LienElement> : x.label}</span>)}</p>}
          </Partie>
          <Partie id="reglages" titre="Réglages"><Ligne label="Nom technique"><p><code>{id}</code></p></Ligne></Partie>
          {ouverte?.sorte === 'etape' && <FenetreEtape d={d} {...ouverte} fermer={() => setOuverte(null)} />}
          {ouverte?.sorte === 'constats' && <FenetreConstats d={d} {...ouverte} fermer={() => setOuverte(null)} />}
          {ouverte?.sorte === 'copie' && (
            <Fenetre titre="Dupliquer le scénario" fermer={() => setOuverte(null)}>
              <Formulaire sujet="Copie du scénario" element={element} depart={{ titre: `${d.label} (copie)` }} bouton="Créer la copie" fermer={() => setOuverte(null)} controler={(v) => ({ titre: v.titre.trim() ? null : 'Ce champ est obligatoire.' })}
                op={(v) => ({ op: 'ajouterScenario', module: d.module, fonctionnalite: d.fonctionnalite, scenario: { ...d.definition, id: identifiant(v.titre, d.module!, liste?.scenarios), label: v.titre.trim() } })}
                ouvrir={(v) => elementScenario({ ...d, nom: identifiant(v.titre, d.module!, liste?.scenarios) })}>
                {({ v, poser, erreurs }) => <><ChampTexte label="Titre de la copie" requis valeur={v.titre} erreur={erreurs.titre} changer={(titre) => poser({ titre })} /><p className="aide">{d.tenu ? 'La copie est tenue à l\'écart elle aussi.' : 'La copie garde la situation de départ et les étapes, sans les exigences.'}</p></>}
              </Formulaire>
            </Fenetre>
          )}
        </Fiche>
      );
    }}</SelonFiche>
  );
}

