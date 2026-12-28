// « Scénarios » : des cas concrets joués sur le moteur de référence. Les rouges d'abord ; sans choix, le bilan et ce
// qu'aucun scénario ne vérifie.
import { useState } from 'react';
import { useFiche, useIndex } from '../../api/requetes';
import { LienBouton, Marque, pluriel, Silhouette, Vide } from '../../atelier/base';
import { ChampChoix } from '../../atelier/champs';
import { Fenetre } from '../../atelier/saisie';
import { aller, useRoute } from '../../cadre/route';
import { ListeEtFiche, Partie, type GroupeListe } from '../../gabarits';
import { LienElement } from '../../metier/Liens';
import { adresseNouveau, elementScenario, elementTransition, ETATS, etatEnClair, TONS, type EtatScenario, type Scenario } from '../../metier/scenarios';
import { TOUS, useScenarios } from './commun';
import { Creation } from './Creation';
import { DepuisMonEssai } from './DepuisEssai';
import { FicheScenario } from './Fiche';
import { AlertesDuJeu, BoutonJouer } from './Jouer';

interface Fonctionnalite { module: string; moduleLabel: string; nom: string; label: string }

export default function Scenarios() {
  const r = useRoute();
  const { data: index } = useIndex();
  const { data: liste } = useScenarios();
  const [choisir, setChoisir] = useState(false);
  if (!index || !liste) return <div className="page"><Silhouette annonce="Lecture des scénarios…" /></div>;
  const fonctionnalites: Fonctionnalite[] = index.modules.flatMap((m) => (m.fonctionnalites ?? []).map((f) => ({ module: m.nom, moduleLabel: m.label, nom: f.nom, label: f.label })));
  if (!fonctionnalites.length) return <div className="page"><Vide titre="Aucune fonctionnalité à vérifier" action={<LienBouton href="#/modele/regles">Créer une fonctionnalité</LienBouton>}><p>Un scénario montre un cas concret d'une fonctionnalité : qui agit, ce qu'il fait, et ce qu'on en attend.</p></Vide></div>;
  const tous = liste.scenarios;
  const ligne = (s: Scenario) => ({ element: elementScenario(s), titre: s.label, detail: [fonctionnalites.find((f) => f.module === s.module && f.nom === s.fonctionnalite)?.label, etatEnClair(s), s.tenu && 'tenu à l\'écart'].filter(Boolean).join(' · ') });
  const rouges = tous.filter((s) => s.etat === 'rouge');
  const groupes: GroupeListe[] = [
    ...(rouges.length ? [{ cle: '@rouges', titre: 'À regarder', lignes: rouges.map(ligne) }] : []),
    ...index.modules.map((m) => ({ cle: m.nom, titre: m.label, lien: `#/modele/scenarios/${m.nom}`, lignes: tous.filter((s) => s.module === m.nom && s.etat !== 'rouge').map(ligne) })).filter((g) => g.lignes.length || tous.some((s) => s.module === g.cle)),
  ];
  const module = r.element?.module ?? null;
  const nouveau = () => { const f = r.creation ?? fonctionnalites.find((x) => x.module === module && x.nom === r.element?.fonctionnalite) ?? (fonctionnalites.length === 1 ? fonctionnalites[0] : null); if (f) aller(adresseNouveau(f.module, 'fonctionnalite' in f ? f.fonctionnalite : f.nom)); else setChoisir(true); };
  const e = r.element?.sorte === 'scenario' ? r.element : null;
  const transition = r.requete.get('transition');
  return (
    <>
      <ListeEtFiche resume titre="Scénarios" groupes={groupes} actif={r.element ?? (r.creation ? elementScenario(r.creation) : null)} ajouter={{ libelle: 'Écrire un scénario', faire: nouveau }}
        vide={<Vide titre="Aucun scénario"><p>Un scénario montre un cas concret : qui agit, ce qu'il fait, et ce qu'on en attend.</p></Vide>}>
        {r.creation ? <Creation key={r.adresse} {...r.creation} transition={transition} exigence={r.requete.get('exigence')} essai={r.requete.has('essai')} />
          : r.invalide ? <Vide titre="Cette adresse ne désigne aucun scénario"><p>Choisissez-en un dans la liste.</p></Vide>
            : e ? <FicheScenario key={`${e.module}:${e.nom}`} element={e} />
              : <Bilan key={module ?? ''} module={module} fonctionnalites={fonctionnalites.filter((f) => !module || f.module === module)} nouveau={nouveau} />}
      </ListeEtFiche>
      {choisir && <Fenetre titre="Écrire un scénario" fermer={() => setChoisir(false)}><ChampChoix label="Pour quelle fonctionnalité ?" valeur={null} options={fonctionnalites.map((f) => ({ valeur: adresseNouveau(f.module, f.nom), libelle: f.label, ...(index.modules.length > 1 ? { detail: f.moduleLabel } : {}) }))} changer={(a) => { setChoisir(false); aller(a); }} /></Fenetre>}
    </>
  );
}

function Bilan({ module, fonctionnalites, nouveau }: { module: string | null; fonctionnalites: Fonctionnalite[]; nouveau: () => void }) {
  const { data: liste } = useScenarios();
  const { data: essai } = useFiche({ sorte: 'jeuEssai' });
  const du = <T extends { module: string }>(l: T[]) => l.filter((x) => !module || x.module === module);
  const tous = du(liste?.scenarios ?? []);
  const rouges = tous.filter((s) => s.etat === 'rouge');
  const jamais = du(liste?.nonVerifiees ?? []);
  const sans = fonctionnalites.filter((f) => !tous.some((s) => s.module === f.module && s.fonctionnalite === f.nom));
  const m = module ? fonctionnalites[0]?.moduleLabel ?? module : null;
  const role = (r: string) => essai?.rolesApplicatifs?.find((x: any) => x.nom === r)?.label ?? r;
  const ecrire = (href: string, quoi: string) => <a href={href}>Écrire un scénario<span className="sr"> pour {quoi}</span></a>;
  const plusieurs = !module && new Set(fonctionnalites.map((f) => f.module)).size > 1;
  return (
    <article className="fiche" aria-labelledby="titre-fiche">
      <header className="fiche-tete">
        {module && <a className="fiche-retour" href="#/modele/scenarios">Scénarios</a>}
        <div className="fiche-titre"><div><h2 id="titre-fiche" tabIndex={-1}>{m ?? 'Tous les scénarios'}</h2></div>{tous.length > 0 && <div className="gestes"><BoutonJouer id={TOUS} deja={tous.some((s) => s.etat !== 'non joué')} /></div>}</div>
        {tous.length > 0 && <p className="compte-etats" aria-live="polite">{(Object.keys(ETATS) as EtatScenario[]).map((e) => { const n = tous.filter((s) => s.etat === e).length; return n > 0 && <Marque key={e} ton={TONS[e]}>{n} {e === 'vert' ? (n > 1 ? 'verts' : 'vert') : e === 'rouge' ? (n > 1 ? 'rouges' : 'rouge') : e === 'périmé' ? 'à jouer de nouveau' : n > 1 ? 'non joués' : 'non joué'}</Marque>; })}</p>}
        <p className="aide">Joués avec les données du jeu d'essai. Un passage n'est gardé que tant que le studio reste ouvert : seul le bon de livraison fait preuve.</p>
      </header>
      <div className="alertes-fiche"><AlertesDuJeu id={TOUS} /><DepuisMonEssai /></div>
      {!tous.length && <Vide titre="Montrez un premier cas" action={<LienBouton variante="principal" href={fonctionnalites[0] ? adresseNouveau(fonctionnalites[0].module, fonctionnalites[0].nom) : '#/modele/regles'}>Écrire un scénario</LienBouton>}><p>Par exemple : Awa demande une salle, sa responsable accepte, et la demande passe à « Validée ».</p></Vide>}
      {rouges.length > 0 && <Partie id="rouges" titre="À regarder" compte={rouges.length}><ul className="lignes">{rouges.map((s) => <li key={`${s.module}:${s.nom}`}><LienElement element={elementScenario(s)}>{s.label}</LienElement> <small>{etatEnClair(s)}</small></li>)}</ul></Partie>}
      {tous.length > 0 && (
        <Partie id="jamais" titre="Ce qu'aucun scénario ne vérifie" compte={jamais.length + sans.length} estVide={!jamais.length && !sans.length} vide="Rien : chaque fonctionnalité a son scénario, chaque transition est franchie.">
          <ul className="lignes">
            {jamais.map((t) => <li key={t.cle} className="ligne-regle"><div>La transition <LienElement element={elementTransition(t)}>{t.label}</LienElement> <small>{t.cycleLabel}</small></div>{ecrire(adresseNouveau(t.module, t.fonctionnalite, { cycle: t.cycle, nom: t.nom }), t.label)}</li>)}
            {sans.map((f) => <li key={`${f.module}/${f.nom}`} className="ligne-regle"><div>La fonctionnalité <LienElement element={{ sorte: 'fonctionnalite', module: f.module, nom: f.nom }}>{f.label}</LienElement>{plusieurs && <small> {f.moduleLabel}</small>}</div>{ecrire(adresseNouveau(f.module, f.nom), f.label)}</li>)}
          </ul>
        </Partie>
      )}
      {essai && <Partie id="personnes" titre="Personnes du jeu d'essai" compte={essai.personas.length} estVide={!essai.personas.length} vide="Personne encore." outils={<a href="#/modele/essai">Jeu d'essai</a>}><ul className="lignes">{essai.personas.map((p: any) => <li key={p.nom}>{p.label} <small>{p.roles.length ? p.roles.map(role).join(', ') : 'aucun rôle'}</small></li>)}</ul></Partie>}
      {tous.length > 0 && <p className="aide">{pluriel(tous.length, 'scénario')} pour {pluriel(fonctionnalites.length - sans.length, 'fonctionnalité')}. <button type="button" className="lien-bouton" onClick={nouveau}>Écrire un scénario…</button></p>}
    </article>
  );
}
