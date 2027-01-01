// « Dossier de l'application » (maquette UX-P) : ce que l'application gère, qui y fait quoi et comment une demande avance,
// sur du papier, pour qui la valide sans ouvrir le studio. Tout vient du modèle (src/studio/dossier.js) ; l'impression et
// le PDF sont ceux du navigateur.
import { useQuery } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { appeler, appelerStudio, PROJET_WEB } from '../../api/client';
import { adresseProjetWeb } from '../../api/etat';
import { useProjet } from '../../api/requetes';
import { Alerte, Bouton, Silhouette } from '../../atelier/base';
import { Case, ChampChoix } from '../../atelier/champs';
import { useRoute } from '../../cadre/route';
import { dessinDesObjets, type Dossier as Donnees } from '../../metier/dossier';

const PARTIES = [
  ['besoin', 'Ce qui a été demandé'],   ['objets', 'Ce que l\'application gère'], ['cycles', 'Circuits et cycles de vie'], ['droits', 'Qui fait quoi'],
  ['regles', 'Règles et contrôles'], ['decisions', 'Ce qui reste à décider'],
] as const;
type Partie = (typeof PARTIES)[number][0];
const longue = (d: Date) => d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });

export default function Dossier() {
  const { data: projet } = useProjet();
  const { requete } = useRoute();
  const [choix, setChoix] = useState<string | null>(requete.get('etat'));
  const [absentes, setAbsentes] = useState<Partie[]>([]);
  // Sans rien de publié, le seul dossier utile est celui du travail en cours.
  const etat = projet?.brouillon ? choix ?? 'projet' : 'projet';
  const { data: versions } = useQuery({ queryKey: ['web', 'versions'], queryFn: () => appelerStudio('GET', `${adresseProjetWeb()}/versions`), enabled: Boolean(PROJET_WEB) });
  const { data: d, error } = useQuery({ queryKey: ['dossier', etat], queryFn: () => appeler<Donnees>('GET', `/api/dossier?etat=${etat}`), refetchOnMount: 'always', enabled: Boolean(projet) });
  const publiee = (versions as any)?.versions?.[0]?.date as string | undefined;
  const nomPubliee = d && etat === 'projet' ? d.application.version : projet?.app.version;
  const options = [
    { valeur: 'projet', libelle: `Version ${nomPubliee ?? 'du projet'}${publiee ? `, publiée le ${new Date(publiee).toLocaleDateString('fr-FR')}` : ''}` },
    ...(projet?.brouillon ? [{ valeur: 'brouillon', libelle: 'Travail en cours, non publié' }] : []),
  ];
  const vue = (p: Partie) => !absentes.includes(p);
  return (
    <div className="dossier">
      <header className="page-tete">
        <div><h1 tabIndex={-1}>Dossier de l'application</h1><p className="page-phrase">Pour faire valider l'application par qui n'ouvrira pas le studio. Tout vient du modèle : rien n'est à rédiger.</p></div>
        <div className="gestes"><Bouton variante="principal" icone="imprimer" empeche={d ? null : 'Le dossier n\'est pas encore prêt.'} onPress={() => window.print()}>Imprimer ou enregistrer en PDF</Bouton></div>
      </header>
      <div className="dossier-corps">
        <aside aria-label="Réglages du dossier">
          <ChampChoix label="Version" valeur={etat} options={options} changer={(v) => setChoix(v as string)} />
          <fieldset><legend>Parties</legend>{PARTIES.map(([p, label]) => <Case key={p} label={label} valeur={vue(p)} changer={(oui) => setAbsentes((l) => (oui ? l.filter((x) => x !== p) : [...l, p]))} />)}</fieldset>
        </aside>
        <div className="papier-zone" role="region" aria-label="Aperçu du dossier" tabIndex={0}>
          {error ? <Alerte ton="attention" titre="Le dossier ne se lit pas"><p>{(error as Error).message}</p></Alerte>
            : !d ? <Silhouette annonce="Lecture du modèle…" />
              : <Papier d={d} vue={vue} sousTitre={`${etat === 'brouillon' ? 'Travail en cours, non publié.' : `Version ${d.application.version ?? 'du projet'}${publiee ? ` du ${longue(new Date(publiee))}` : ''}.`} Imprimé le ${longue(new Date())}.`} />}
        </div>
      </div>
    </div>
  );
}

function Papier({ d, vue, sousTitre }: { d: Donnees; vue: (p: Partie) => boolean; sousTitre: string }) {
  const partie = (p: Partie, plein: unknown, corps: ReactNode, sinon: string) => vue(p) && <section key={p}><h3>{PARTIES.find(([x]) => x === p)![1]}</h3>{plein ? corps : <p>{sinon}</p>}</section>;
  const plusieurs = d.modules.length > 1;
  const avec = (manque: string) => d.besoin.exigences.filter((e) => e.manque === manque).map((e) => e.id);
  const [ouvertes, sansPreuve] = [avec('ouverte'), avec('sans-preuve')];
  return (
    <article className="papier" aria-label={`Dossier de validation, ${d.application.label}`}>
      <header><p>Dossier de validation</p><h2>{d.application.label}</h2><p>{sousTitre}</p></header>
      <p className="papier-chapeau">{d.application.description ? `${d.application.description.replace(/([^.!?])$/, '$1.')} ` : ''}{d.chapeau}</p>
      {partie('besoin', d.besoin.enonce || d.besoin.exigences.length, <>{d.besoin.enonce && <p>{d.besoin.enonce}</p>}<ul className="papier-besoin">{d.besoin.exigences.map((e) => <li key={e.id}><strong>{e.id}</strong> {e.texte}{e.manque && <small> {e.manque === 'ouverte' ? 'Pas encore relié à l\'application.' : 'Pas encore prouvé par un essai.'}</small>}</li>)}</ul></>, 'Le besoin n\'est pas encore écrit.')}
      {partie('objets', d.modules.length, d.modules.map((m) => <Objets key={m.module} m={m} titre={plusieurs} />), 'Aucun objet n\'est encore décrit.')}
      {partie('cycles', d.cycles.length, d.cycles.map((c, i) => (
        <div key={i} className="papier-bloc">
          <h4>{c.label}</h4>
          <ol className="papier-etats">{c.chemin.map((e) => <li key={e}>{e}</li>)}</ol>
          {c.issues.length > 0 && <p>Autres états possibles : {c.issues.join(', ')}.</p>}
          {c.circuits.map((x) => {
            const Liste = x.ordre ? 'ol' : 'ul';
            return <div key={x.label}><p><strong>{x.label}.</strong> {x.phrase}</p><Liste>{x.etapes.map((e) => <li key={e}>{e}</li>)}</Liste>{x.refus && <p>{x.refus}</p>}</div>;
          })}
          {c.gestes.length > 0 && <><p>Les autres gestes :</p><ul>{c.gestes.map((g, k) => <li key={k}><strong>{g.label}</strong>, de {g.trajet} : {[g.qui, ...g.details].join(', ')}.</li>)}</ul></>}
        </div>
      )), 'Aucun objet n\'a de cycle de vie : les fiches se créent et se modifient, sans étape.')}
      {partie('droits', d.droits.lignes.length, <Droits {...d.droits} />, 'Aucun rôle n\'est encore décrit.')}
      {partie('regles', d.regles.length, d.regles.map((r) => <div key={r.objet} className="papier-bloc"><h4>{r.objet}</h4><ul>{r.textes.map((t) => <li key={t}>{t}</li>)}</ul></div>), 'Aucune règle particulière : seuls les champs obligatoires sont contrôlés.')}
      {partie('decisions', d.decisions.length || ouvertes.length || sansPreuve.length, <>
        {ouvertes.length > 0 && <p><strong>{ouvertes.length > 1 ? `${ouvertes.length} demandes ne sont` : 'Une demande n\'est'} reliée{ouvertes.length > 1 && 's'} à rien dans l'application : {ouvertes.join(', ')}.</strong> Il reste à dire si l'application doit {ouvertes.length > 1 ? 'les' : 'la'} tenir, et comment.</p>}
        {sansPreuve.length > 0 && <p>{sansPreuve.length > 1 ? `${sansPreuve.length} demandes sont traitées sans qu'aucun essai ne les prouve` : 'Une demande est traitée sans qu\'aucun essai ne la prouve'} : {sansPreuve.join(', ')}.</p>}
        {d.decisions.length > 0 && <><p>Ces points ont été supposés pendant la conception. Merci de les confirmer ou de les corriger.</p><ul className="papier-decisions">{d.decisions.map((t) => <li key={t}>{t}</li>)}</ul></>}</>, 'Rien n\'est en attente : chaque demande est reliée à l\'application et prouvée, et aucune hypothèse n\'est à confirmer.')}
      <div className="papier-visas"><p>Lu et approuvé, le</p><p>Nom et signature</p></div>
    </article>
  );
}

function Objets({ m, titre }: { m: Donnees['modules'][number]; titre: boolean }) {
  const dessin = dessinDesObjets(m);
  return (
    <div>
      {titre && <h4>{m.label}</h4>}
      {dessin && <img className="papier-schema" src={dessin.image} width={dessin.largeur} height={dessin.hauteur} alt={`Schéma des objets : ${m.objets.map((o) => o.label).join(', ')}. Les phrases qui suivent disent la même chose.`} />}
      <ul className="papier-objets">{m.objets.map((o) => (
        <li key={o.id}><strong>{o.label}</strong>{o.liste && ' (liste de choix)'}{o.champs.length > 0 && <> : {o.champs.map((c) => c.label + (c.note ? ` (${c.note})` : '')).join(', ')}</>}.{o.liens.length > 0 && <> Liens : {o.liens.join(' ; ')}.</>}</li>
      ))}</ul>
    </div>
  );
}

type Cellule = Donnees['droits']['lignes'][number]['cases'][number];
const Acces = ({ c }: { c: NonNullable<Cellule> }) => (
  <>
    {c.acces.map((a, i) => <p key={i}>{a.texte}{a.limites.length > 0 && <small>{a.limites.join('. ')}</small>}</p>)}
    {c.gestes.length > 0 && <p>Peut : {c.gestes.join(', ')}</p>}
    {c.decide.length > 0 && <p>Donne son accord : {c.decide.join(', ')}</p>}
  </>
);
/** Un tableau tant que ses colonnes tiennent sur une page ; au-delà, un tableau par rôle. */
function Droits({ roles, lignes }: Donnees['droits']) {
  const notes = roles.filter((r) => r.notes.length);
  if (roles.length > 4) {
    return roles.map((r, i) => {
      const siennes = lignes.filter((l) => l.cases[i]);
      // Ce qu'un rôle lit sans rien d'autre à en dire tient sur une ligne.
      const simples = siennes.filter((l) => { const c = l.cases[i]!; return c.acces.length === 1 && c.acces[0].texte === 'Consulte' && !c.acces[0].limites.length && !c.gestes.length && !c.decide.length; });
      const autres = siennes.filter((l) => !simples.includes(l));
      return (
        <div key={r.label} className="papier-role">
          <h4>{r.label}</h4>{r.notes.map((n) => <p key={n}>{n}</p>)}
          {siennes.length ? <table><thead><tr><th scope="col" className="est-objet">Objet</th><th scope="col">Ce que ce rôle peut faire</th></tr></thead><tbody>{autres.map((l) => <tr key={l.objet}><th scope="row">{l.objet}</th><td><Acces c={l.cases[i]!} /></td></tr>)}{simples.length > 0 && <tr><th scope="row">{simples.map((l) => l.objet).join(', ')}</th><td>Consulte</td></tr>}</tbody></table> : <p>Aucun accès à une fiche.</p>}
        </div>
      );
    });
  }
  return (
    <>
      <div className="papier-tableau"><table>
        <thead><tr><th scope="col">Objet</th>{roles.map((r) => <th scope="col" key={r.label}>{r.label}</th>)}</tr></thead>
        <tbody>{lignes.map((l) => <tr key={l.objet}><th scope="row">{l.objet}</th>{l.cases.map((c, i) => <td key={i}>{c ? <Acces c={c} /> : 'Aucun accès'}</td>)}</tr>)}</tbody>
      </table></div>
      {notes.map((r) => <p key={r.label}><strong>{r.label}.</strong> {r.notes.join(' ')}</p>)}
    </>
  );
}
