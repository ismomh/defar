// « Expliquer un droit » : une question en quatre choix, gardée dans l'adresse ; la réponse et son raisonnement viennent
// du moteur de référence (src/studio/explication.js). Rien n'est accordé ici. Le raisonnement se lit de haut en bas, une
// étape par contrôle : c'est le schéma 10 de la conception, dit en phrases.
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { adresseDe } from '../../../../../src/studio/adresses.js';
import { appeler } from '../../api/client';
import type { Element } from '../../api/types';
import { Alerte, LienBouton, Marque, pluriel, Silhouette, Vide } from '../../atelier/base';
import { ChampChoix } from '../../atelier/champs';
import { Icone } from '../../atelier/Icone';
import { aller } from '../../cadre/route';
import { Page, SelonFiche } from '../../gabarits';
import { useActionAssistant } from '../../metier/Liens';

type Demande = Record<'personne' | 'role' | 'objet' | 'action' | 'enregistrement' | 'structure', string | undefined>;
const CLES = ['personne', 'role', 'objet', 'action', 'enregistrement', 'structure'] as const;
const adresseQuestion = (d: Partial<Record<keyof Demande, string | null | undefined>>) => adresseDe({ sorte: 'explication', ...d } as Element)!;

/** Au-delà, l'arbre ne montre que les structures couvertes, celle de la personne et celle de l'enregistrement. */
const ARBRE_ENTIER = 30;
const ETATS: Record<string, { icone: 'coche' | 'fermer' | 'info' | 'moins'; lu: string }> = { oui: { icone: 'coche', lu: 'favorable' }, 'sans-effet': { icone: 'moins', lu: 'sans effet' }, non: { icone: 'fermer', lu: 'bloque' }, inconnu: { icone: 'info', lu: 'on ne sait pas' } };
const REPONSES: Record<string, string> = { oui: 'Oui', non: 'Non', inconnue: 'On ne sait pas' };

/** Les premières lignes d'une liste ; le reste se déplie. */
function Repliable({ lignes, max, autre, autres }: { lignes: ReactNode[]; max: number; autre: string; autres: string }) {
  if (lignes.length <= max + 1) return <ul className="lignes">{lignes}</ul>;
  return <><ul className="lignes">{lignes.slice(0, max)}</ul><details className="suite"><summary>{pluriel(lignes.length - max, autre, autres)}</summary><ul className="lignes">{lignes.slice(max)}</ul></details></>;
}

function Question({ x }: { x: any }) {
  const c = x.choix;
  const courants = { personne: x.demande.persona, objet: x.demande.entite, action: x.demande.action, enregistrement: x.demande.enregistrement, structure: x.demande.structure };
  const labels = c.entites.map((e: any) => e.label);
  const homonyme = (l: string) => labels.indexOf(l) !== labels.lastIndexOf(l);
  // Un autre objet prend son premier enregistrement.
  const poser = (cle: keyof typeof courants) => (v: string) => aller(adresseQuestion({ ...courants, ...(cle === 'objet' ? { enregistrement: null, structure: null } : {}), [cle]: v }));
  return (
    <section className="question" aria-label="Question">
      <ChampChoix label="Personne du jeu d'essai" valeur={courants.personne} options={c.personas.map((p: any) => ({ valeur: p.id, libelle: p.label }))} changer={poser('personne')} />
      <ChampChoix label="Action" valeur={courants.action} options={c.actions.map((a: any) => ({ valeur: a.id, libelle: a.label }))} changer={poser('action')} />
      <ChampChoix label="Objet" valeur={courants.objet} options={c.entites.map((e: any) => ({ valeur: e.ref, libelle: homonyme(e.label) ? `${e.label} (${e.module})` : e.label }))} changer={poser('objet')} />
      {c.enregistrements.length > 0 && <ChampChoix label="Enregistrement" valeur={courants.enregistrement} options={c.enregistrements.map((r: any) => ({ valeur: r.id, libelle: r.etat ? `${r.label} (${r.etat})` : r.label }))} changer={poser('enregistrement')} aide={c.enPlus ? `${pluriel(c.enPlus, 'autre')} dans le jeu d'essai, non proposés ici.` : undefined} />}
      {c.structures.length > 0 && <ChampChoix label="Dans quelle structure ?" valeur={courants.structure} options={c.structures.map((s: any) => ({ valeur: s.cle, libelle: s.label }))} changer={poser('structure')} />}
    </section>
  );
}

function Etape({ s, n }: { s: any; n: number }) {
  const e = ETATS[s.etat];
  const roles = [...(s.roles ?? [])].sort((a: any, b: any) => Number(b.ok === true) - Number(a.ok === true));
  return (
    <li className={`explication-etape est-${s.etat}`}>
      <span className="explication-rang">{e ? <Icone nom={e.icone} taille={14} /> : n}<span className="sr">{e?.lu ?? 'non examinée'}</span></span>
      <div><h3>{s.titre}</h3><p>{s.phrase}{s.adresse && <> <a href={s.adresse}>Voir le cycle</a></>}</p>
        {roles.length > 0 && <Repliable max={4} autre="autre rôle" autres="autres rôles" lignes={roles.map((r: any) => <li key={r.label}><Marque ton={r.ok === true ? 'ajoute' : r.ok === false ? 'retire' : 'neutre'}>{r.ok === true ? 'Oui' : r.ok === false ? 'Non' : 'Inconnu'}</Marque> {r.adresse ? <a href={r.adresse}>{r.label}</a> : r.label} <small>{r.phrase}</small></li>)} />}</div>
    </li>
  );
}

function Structures({ x }: { x: any }) {
  if (!x.arbre) return <section><h2>Structures couvertes</h2><p className="aide">Cet objet n'est pas réparti par structure.</p></section>;
  const vues = x.arbre.length > ARBRE_ENTIER ? x.arbre.filter((s: any) => s.couverte || s.sienne || s.enregistrement) : x.arbre;
  const reste = x.arbre.length - vues.length;
  return (
    <section><h2>Structures couvertes</h2>
      <p className="aide">{x.arbre.some((s: any) => s.couverte) ? 'Où cette personne voit des fiches de cet objet, tous rôles réunis.' : 'Aucune structure pour cet objet.'}</p>
      <ul className="arbre">{vues.map((s: any, i: number) => <li key={i} className={s.couverte ? 'est-couverte' : undefined} style={{ paddingLeft: `${(Number(s.profondeur) || 0) * 14}px` }}>{s.couverte ? <Icone nom="coche" taille={12} /> : <span className="arbre-vide" />}<span>{s.label}{s.couverte && <span className="sr"> (couverte)</span>}{(s.sienne || s.enregistrement) && <small> {[s.sienne && 'sa structure', s.enregistrement && (x.demande.action === 'creer' ? 'la structure choisie' : 'l\'enregistrement')].filter(Boolean).join(', ')}</small>}</span></li>)}</ul>
      {reste > 0 && <p className="aide">et {pluriel(reste, 'autre structure', 'autres structures')}, non couvertes.</p>}
    </section>
  );
}

function Reponse({ x }: { x: any }) {
  const assistant = useActionAssistant();
  const r = x.remede;
  const demander = r?.role?.element ? assistant(r.role.element, r.role.element.libelle) : null;
  const courants = { personne: x.demande.persona, objet: x.demande.entite, action: x.demande.action, enregistrement: x.demande.enregistrement, structure: x.demande.structure };
  return (
    <div className="explication">
      <div>
        <section aria-live="polite" data-reponse={x.reponse}><p className="aide">{x.question}</p><p className={`explication-reponse est-${x.reponse}`}><strong>{REPONSES[x.reponse]}{x.suite && ','}</strong> {x.suite}</p><p>{x.message}</p></section>
        {x.etapes.length ? <ol className="explication-etapes" aria-label="Raisonnement">{x.etapes.map((s: any, i: number) => <Etape key={s.cle} s={s} n={i + 1} />)}</ol> : <p className="aide">Le raisonnement détaillé n'est pas disponible pour ce cas : la réponse est celle de l'aperçu.</p>}
        {r && <Alerte titre="Pour que la réponse change" actions={(r.role?.adresse || demander) && <>{r.role?.adresse && <LienBouton href={r.role.adresse}>Ouvrir le rôle « {r.role.libelle} »</LienBouton>}{demander && <button type="button" className="lien-bouton" onClick={demander.faire}>Demander à l'assistant</button>}</>}><p>{r.texte}</p></Alerte>}
      </div>
      <aside aria-label="La personne, ses structures et qui d'autre peut">
        <section><h2>{x.personne.label}</h2>{x.personne.structure && <p className="aide">Rattachement : {x.personne.structure}</p>}<p>{x.personne.roles.length ? `Rôle : ${x.personne.roles.join(', ')}` : 'Aucun rôle'}</p></section>
        <Structures x={x} />
        <section><h2>Qui peut le faire ?</h2><p className="aide">{x.qui.length ? `${pluriel(x.qui.length, 'personne')} du jeu d'essai.` : 'Personne dans le jeu d\'essai, dans l\'état actuel des données.'}</p>
          {x.qui.length > 0 && <Repliable max={8} autre="autre personne" autres="autres personnes" lignes={x.qui.map((p: any) => <li key={p.id}><a href={adresseQuestion({ ...courants, personne: p.id })}>{p.label}</a>{p.structure && <small> {p.structure}</small>}</li>)} />}</section>
      </aside>
    </div>
  );
}

const VIDES: Record<string, { titre: string; texte: string; href: string; geste: string }> = {
  essai: { titre: 'Il faut au moins une personne pour expliquer un droit', texte: 'L\'explication part d\'une personne, de sa structure et de ses rôles. Ajoutez-les au jeu d\'essai.', href: '#/modele/essai', geste: 'Ouvrir le jeu d\'essai' },
  droits: { titre: 'Aucun rôle ne donne de droit sur un objet', texte: 'Donnez d\'abord un accès à un rôle.', href: '#/modele/droits', geste: 'Ouvrir les droits' },
};

export function Explication({ demande }: { demande: Element }) {
  const q = new URLSearchParams(CLES.filter((k) => demande[k]).map((k) => [k, demande[k]!])).toString();
  const requete = useQuery({ queryKey: ['explication', q], queryFn: () => appeler<any>('GET', `/api/modele/explication${q ? `?${q}` : ''}`), placeholderData: keepPreviousData });
  return (
    <Page large titre="Expliquer un droit" phrase="Qui peut faire quoi, et pourquoi. Les réponses viennent du jeu d'essai ; rien ne change ici." principale={<LienBouton href="#/modele/droits" icone="droits">Tous les droits</LienBouton>}>
      <SelonFiche requete={requete}>{(x) => {
        if (x.indisponible === 'modele') return <Alerte ton="attention" titre={`Le modèle a ${pluriel(x.erreurs, 'erreur')}`} actions={<LienBouton href="#/anomalies">Voir les anomalies</LienBouton>}><p>Les droits ne peuvent pas être expliqués tant qu'il n'est pas valide.</p></Alerte>;
        if (x.indisponible) { const v = VIDES[x.indisponible]!; return <Vide titre={v.titre} action={<LienBouton href={v.href}>{v.geste}</LienBouton>}><p>{v.texte}</p></Vide>; }
        return <>
          <Question x={x} />
          {x.vide ? <Vide titre="Aucun enregistrement de cet objet"><p>Le jeu d'essai n'en contient pas. Choisissez « Créer », ou un autre objet.</p></Vide> : requete.isPlaceholderData ? <div aria-busy="true" className="en-attente"><Reponse x={x} /></div> : <Reponse x={x} />}
        </>;
      }}</SelonFiche>
      {requete.isPending && <Silhouette annonce="Recherche de la réponse…" lignes={2} />}
    </Page>
  );
}
