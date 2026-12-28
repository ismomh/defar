// Écrire un scénario : son titre et sa première étape. Venu d'une transition que rien ne vérifie, il commence par le
// plus court trajet qui y mène, et chaque pas attend qu'on dise qui le fait.
import { useFiche } from '../../api/requetes';
import type { Element, Fiche } from '../../api/types';
import { Case, ChampChoix, ChampTexte } from '../../atelier/champs';
import { Formulaire } from '../../atelier/saisie';
import { SelonFiche } from '../../gabarits';
import { libelleEtat } from '../../metier/cycles';
import { cheminVers, elementScenario, identifiant, quiPeut } from '../../metier/scenarios';
import { DepuisEssai, DepuisMonEssai } from './DepuisEssai';
import { Silhouette } from '../../atelier/base';
import type { Exigence } from '../../metier/besoin';
import { useBesoin, useScenarios, useVocabulaire, type Vocabulaire } from './commun';
import { ChampsEtape, decrire, erreursDe, type Lues } from './Etape';
import { SansPersonne } from './Jouer';

const AMORCES = [['Parcours nominal', 'Tout se passe comme prévu'], ['Refus', 'L\'application dit non, et pourquoi'], ['Personne sans droit', 'Quelqu\'un essaie ce qui ne lui est pas permis']] as const;
const SUITE = 'suite_';

export function Creation({ module, fonctionnalite, transition, exigence, essai }: { module: string; fonctionnalite: string; transition: string | null; exigence: string | null; essai: boolean }) {
  const [cycle, nom] = transition?.split('/') ?? [];
  const element = { sorte: 'fonctionnalite', module, nom: fonctionnalite };
  const fiche = useFiche(element);
  const vocabulaire = useVocabulaire(module);
  const besoin = useBesoin().data;
  const pour: Exigence | null = (exigence && [...(besoin?.exigences ?? []), ...(besoin?.hypotheses ?? [])].find((x: Exigence) => x.id === exigence)) || null;
  const duCycle = useFiche(cycle ? { sorte: 'cycle', module, fonctionnalite, nom: cycle } : null);
  return (
    <SelonFiche requete={fiche} retour="#/modele/scenarios">{(f) => (
      <article className="fiche" aria-labelledby="titre-fiche">
        <header className="fiche-tete"><a className="fiche-retour" href="#/modele/scenarios">Scénarios</a><p className="aide">{f.label}</p><h2 id="titre-fiche" tabIndex={-1}>{essai ? 'Faire un scénario de votre essai' : 'Écrire un scénario'}</h2>{pour && !essai && <p className="fiche-phrase">Il vérifiera <a href={`#/besoin?exigence=${pour.id}`}>{pour.id}</a> : {pour.texte}</p>}</header>
        {!essai && !cycle && !exigence && <div className="alertes-fiche"><DepuisMonEssai ici={{ module, fonctionnalite }} /></div>}
        {essai ? <DepuisEssai element={element} depart="#/modele/scenarios" /> : <SelonFiche requete={vocabulaire}>{(voc) => (!voc.personas.length ? <SansPersonne />
          : cycle ? <SelonFiche requete={duCycle}>{(c) => <Ecrire element={element} voc={voc} cycle={c} transition={nom!} />}</SelonFiche> 
          : exigence && !besoin ? <Silhouette annonce="Lecture du besoin…" /> : <Ecrire element={element} voc={voc} pour={pour} />)}</SelonFiche>}
      </article>
    )}</SelonFiche>
  );
}

function Ecrire({ element, voc, cycle, transition, pour = null }: { element: Element; voc: Vocabulaire; cycle?: Fiche; transition?: string; pour?: Exigence | null }) {
  const { data: liste } = useScenarios();
  const { module, nom: fonctionnalite } = element as { module: string; nom: string };
  const premier = !(liste?.scenarios ?? []).some((s) => s.module === module && s.fonctionnalite === fonctionnalite);
  const chemin = cycle && transition ? cheminVers(cycle, transition) : null;
  const but = chemin?.at(-1);
  const objet = cycle && voc.objets.find((o) => o.cle === (String(cycle.entite).includes(':') ? cycle.entite : `${module}:${cycle.entite}`))?.ref;
  const depart: Lues = { titre: pour ? pour.texte.replace(/\.$/, '') : '', tenu: false, ...(but && objet ? { titre: `${but.label ?? but.id} : le dossier passe à « ${libelleEtat(cycle!, but.to)} »`, geste: 'create', objet, qui: quiPeut(voc.personas, chemin![0]) ?? voc.personas[0]?.valeur ?? null } : {}) };
  const lire = (v: Lues) => decrire({ voc, module, scenario: { steps: [] }, position: 0, nouvelle: true }, v);
  /** Pas qui suivent la création : ceux du trajet, avec qui les fait. Un pas déjà fait en créant ne se répète pas. */
  const suite = (v: Lues, etape: any) => {
    if (!chemin || etape.create !== objet) return [];
    let avant = etape.as as string | null;
    return chemin.filter((t, i) => i > 0 || etape.transition !== t.id).map((t) => { const cle = `${SUITE}${t.id}`; const as = Object.hasOwn(v, cle) ? v[cle] : quiPeut(voc.personas, t, avant); avant = as ?? avant; return { t, cle, as }; });
  };
  return (
    <Formulaire<Lues> sujet="Nouveau scénario" element={element} depart={depart} bouton="Créer le scénario" fermer={() => { location.hash = '#/modele/scenarios'; }}
      controler={(v) => { const r = lire(v); return { titre: v.titre.trim() ? null : 'Ce champ est obligatoire.', ...erreursDe(r), ...Object.fromEntries(suite(v, r.etape).map((x) => [x.cle, x.as ? null : 'Choisissez qui le fait.'])) }; }}
      op={(v) => {
        const r = lire(v);
        const pas = suite(v, r.etape);
        const erreur = r.erreur ?? (pas.length && !r.etape.name ? 'Donnez un nom à l\'enregistrement : les étapes suivantes le désignent ainsi.' : null);
        if (erreur) return { erreur };
        const id = identifiant(v.titre, module, liste?.scenarios);
        const ajout = { op: 'ajouterScenario', module, fonctionnalite, scenario: { id, label: v.titre.trim(), ...(v.tenu ? { holdout: true } : {}), steps: [r.etape, ...pas.map(({ t, as }) => ({ as, transition: t.id, on: r.etape.name }))] } };
        return pour ? { operations: [ajout, { op: 'lierExigence', identifiant: pour.id, scenario: `${module}:${id}` }] } : ajout;
      }}
      ouvrir={(v) => elementScenario({ module, fonctionnalite, nom: identifiant(v.titre, module, liste?.scenarios) })}>
      {({ v, poser, erreurs }) => {
        const r = lire(v);
        const pas = suite(v, r.etape);
        return (
          <>
            {premier && !but && !pour && <div className="amorces" role="group" aria-label="Pour commencer">{AMORCES.map(([t, d]) => <button key={t} type="button" aria-pressed={v.titre === t} onClick={() => poser({ titre: t })}><strong>{t}</strong><small>{d}</small></button>)}</div>}
            {cycle && !chemin && <p className="aide">Seul le système mène à l'état de départ de cette transition : laissez passer du temps dans une étape, puis ajoutez-la.</p>}
            <ChampTexte label="Ce que montre le scénario" requis valeur={v.titre} erreur={erreurs.titre} changer={(titre) => poser({ titre })} invite="Une demande soumise est validée par le chef de service" />
            <Case label="Tenu à l'écart de l'assistant" valeur={v.tenu} changer={(tenu) => poser({ tenu })} />
            <p className="aide">L'assistant ne le verra jamais : il sert à vérifier son travail.</p>
            <h3>Première étape</h3>
            <ChampsEtape d={r} poser={poser} erreurs={erreurs} />
            {pas.length > 0 && (
              <section className="groupe-etape"><h3>Puis, jusqu'à « {but.label ?? but.id} »</h3>
                <div className="champs-cote">{pas.map(({ t, cle, as }, i) => <ChampChoix key={cle} label={`${i + 2}. Qui fait « ${t.label ?? t.id} »`} requis valeur={as} erreur={erreurs[cle]} options={voc.personas.map(({ valeur, libelle }) => ({ valeur, libelle }))} changer={(x) => poser({ [cle]: x })} aide={t.approval ? 'Une étape par décision du circuit : ajoutez les autres ensuite.' : undefined} />)}</div>
              </section>
            )}
          </>
        );
      }}
    </Formulaire>
  );
}
