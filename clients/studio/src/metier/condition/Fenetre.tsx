// Fenêtre d'une condition : une phrase, son résultat sur le jeu d'essai, et la règle nommée qu'elle écrit dans le modèle.
import { useMemo, useRef, useState } from 'react';
import { A_COMPOSER, memeExpression } from '../../../../../src/studio/composeur-regle.js';
import { expressionDeLaPhrase, nomDeLaPhrase, phraseDeLExpression } from '../../../../../src/studio/phrase-condition.js';
import { useFiche, useIndex } from '../../api/requetes';
import type { AFaire } from '../../api/saisies';
import type { Operation } from '../../api/types';
import { Bouton } from '../../atelier/base';
import { Case, ChampChoix, ChampTexte } from '../../atelier/champs';
import { Fenetre, Formulaire } from '../../atelier/saisie';
import { aller } from '../../cadre/route';
import { SelonFiche } from '../../gabarits';
import { useMagasin } from '../../magasin';
import { sansSoi, useVocabulaire } from '../composeur/Composeur';
import type { RegleOfferte, VocabulaireDeRegle } from '../composeur/contexte';
import { creerUneRegle } from '../LienCreerRegle';
import { nomDeChamp } from '../noms';
import { adresseComposer, elementRegle, phraseComplete, type Ligne } from '../regles';
import { conditionAEcrire, type ConditionPourQuoi } from './LienCondition';
import { LignesDeCondition, premiereLigne, Resultat } from './Phrase';

const fermer = () => conditionAEcrire.poser(null);
type Connue = RegleOfferte;

export default function FenetreCondition() {
  const p = useMagasin(conditionAEcrire);
  return p && <Contenu key={JSON.stringify([p.element, p.si])} p={p} />;
}

function Contenu({ p }: { p: ConditionPourQuoi }) {
  const requete = useVocabulaire(p.module, p.entite);
  return <Fenetre large titre={p.si} fermer={fermer}><SelonFiche frais requete={requete}>{(voc) => <Avant p={p} voc={p.sauf ? sansSoi(voc, p.sauf) : voc} />}</SelonFiche></Fenetre>;
}

/** Règle du module que la condition nomme aujourd'hui, s'il y en a une qu'on peut relire. */
function regleActuelle(p: ConditionPourQuoi, voc: VocabulaireDeRegle): Connue | null {
  const a = p.actuelle as any;
  const nom = typeof a === 'string' ? a : a && typeof a === 'object' && Object.keys(a).length === 1 && typeof a.rule === 'string' ? a.rule : null;
  return nom ? (voc.regles as Connue[]).find((r) => r.ref === nom && r.fonctionnalite) ?? null : null;
}

function Avant({ p, voc }: { p: ConditionPourQuoi; voc: VocabulaireDeRegle }) {
  const regle = useMemo(() => regleActuelle(p, voc), []); // eslint-disable-line react-hooks/exhaustive-deps
  const expr = regle ? regle.expr : p.actuelle && typeof p.actuelle === 'object' && !('rule' in (p.actuelle as object)) ? p.actuelle : undefined;
  const phrase = expr === undefined ? null : phraseDeLExpression(expr) as { lignes: Ligne[]; refuse: boolean } | null;
  const [neuve, setNeuve] = useState(false);
  const la = p.actuelle !== undefined && p.actuelle !== null;
  if (la && !phrase && !neuve) {
    return (
      <div className="pile">
        <p>{regle ? <>« {regle.label} » dit plus qu'une phrase : elle se lit et se modifie dans le composeur.</> : 'Cette condition vient de la bibliothèque, ou a été écrite par l\'assistant.'}</p>
        <div className="gestes">
          {regle && <Bouton variante="principal" onPress={() => { fermer(); aller(adresseComposer(elementRegle({ module: p.module, fonctionnalite: regle.fonctionnalite!, nom: regle.ref }))); }}>Ouvrir le composeur</Bouton>}
          <Bouton onPress={() => setNeuve(true)}>La remplacer par une phrase</Bouton>
        </div>
      </div>
    );
  }
  return <Saisie p={p} voc={voc} regle={neuve ? null : regle} depart={neuve ? null : phrase} />;
}

interface Saisi { lignes: Ligne[]; nom: string | null; ici: boolean; fonctionnalite: string | null }

function Saisie({ p, voc, regle, depart }: { p: ConditionPourQuoi; voc: VocabulaireDeRegle; regle: Connue | null; depart: { lignes: Ligne[]; refuse: boolean } | null }) {
  const { data: index } = useIndex();
  const fonctionnalites = index?.modules.find((m) => m.nom === p.module)?.fonctionnalites ?? [];
  // Une règle qui sert ailleurs : la changer change aussi ces autres endroits.
  const { data: fiche } = useFiche(regle ? elementRegle({ module: p.module, fonctionnalite: regle.fonctionnalite!, nom: regle.ref }) : null);
  const ailleurs = Math.max(0, (fiche?.utilisePar?.length ?? 0) - 1);
  const refuse = depart?.refuse ?? false;
  const automatique = !regle || Boolean(depart?.lignes.length && regle.label === nomDeLaPhrase(depart, voc));
  const composer = useRef(false);
  const cree = useRef<{ fonctionnalite: string; nom: string } | null>(null);
  const initial = useMemo<Saisi>(() => ({ lignes: depart?.lignes.length ? depart.lignes : premiereLigne(voc), nom: automatique ? null : regle!.label, ici: false, fonctionnalite: p.fonctionnalite ?? regle?.fonctionnalite ?? null }), []); // eslint-disable-line react-hooks/exhaustive-deps
  const ranger = (v: Saisi) => v.fonctionnalite ?? fonctionnalites[0]?.nom ?? null;
  const label = (v: Saisi) => v.nom?.trim() || (phraseComplete(v.lignes) ? nomDeLaPhrase({ lignes: v.lignes, refuse }, voc) : 'Condition à composer');
  const op = (v: Saisi): AFaire => (f) => {
    const expr = phraseComplete(v.lignes) ? expressionDeLaPhrase({ lignes: v.lignes, refuse }) : A_COMPOSER;
    if (p.ecrire) return p.ecrire(expr);
    if (regle && !v.ici) {
      cree.current = { fonctionnalite: regle.fonctionnalite!, nom: regle.ref };
      const changements = { ...(memeExpression(expr, regle.expr) ? {} : { expr }), ...(label(v) === regle.label ? {} : { label: label(v) }) };
      return { op: 'modifierRegle', module: p.module, regle: regle.ref, changements };
    }
    const nom = nomDeChamp(label(v).split(' ').slice(0, 6).join(' '), voc.prises ?? []);
    cree.current = { fonctionnalite: ranger(v)!, nom };
    const creation: Operation = { op: 'ajouterRegle', module: p.module, fonctionnalite: ranger(v)!, regle: nom, definition: { label: label(v), usage: p.usage, entity: p.entite, expr } };
    const suite = p.suite?.({ nom, label: label(v) }, f);
    if (suite && 'erreur' in suite) return suite as { erreur: string };
    return { operations: [creation, ...(suite ? [suite as Operation] : [])] };
  };
  if (!p.ecrire && index && !fonctionnalites.length) return <p>Une condition se range dans une fonctionnalité, et ce module n'en a pas encore. Créez-la sur la page <a href={`#/modele/regles/${p.module}`} onClick={fermer}>Fonctionnalités</a>.</p>;
  const autre = () => { fermer(); creerUneRegle(p); };
  return (
    <div onSubmitCapture={(e) => { composer.current = ((e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null)?.name === 'composer'; }}>
      <Formulaire<Saisi> sujet={p.si} element={regle ? elementRegle({ module: p.module, fonctionnalite: regle.fonctionnalite!, nom: regle.ref }) : p.element} depart={initial} bouton="Enregistrer" fermer={fermer} op={op}
        controler={(v) => ({ lignes: phraseComplete(v.lignes) || composer.current ? null : 'incomplète', nom: v.nom !== null && !v.nom.trim() ? 'Donnez un nom, ou laissez la phrase en tenir lieu.' : null })}
        apres={(v) => { if (p.ecrire) return; const c = cree.current!; if (!regle || v.ici) p.choisie?.({ nom: c.nom, label: label(v) }); if (composer.current) requestAnimationFrame(() => aller(adresseComposer(elementRegle({ module: p.module, ...c })))); }}>
        {({ v, poser, erreurs }) => (
          <div className="condition-et-resultat">
            <section>
              <LignesDeCondition voc={voc} lignes={v.lignes} erreurs={Boolean(erreurs.lignes)} changer={(lignes) => poser({ lignes })} />
              {p.ecrire ? null : v.nom === null ? <Bouton petit variante="nu" onPress={() => poser({ nom: '' })}>Garder sous un nom</Bouton>
                : <ChampTexte label="Nom de la condition" valeur={v.nom} erreur={erreurs.nom} invite="Mission longue et chère" aide="Elle se choisira sous ce nom, ici et ailleurs." changer={(nom) => poser({ nom })} />}
              {regle && ailleurs > 0 && <Case label={`Ne changer qu'ici : cette condition sert aussi à ${ailleurs} autre${ailleurs > 1 ? 's' : ''} endroit${ailleurs > 1 ? 's' : ''}`} valeur={v.ici} changer={(ici) => poser({ ici })} />}
              {!p.ecrire && !p.fonctionnalite && !regle && fonctionnalites.length > 1 && <ChampChoix label="Rangée dans la fonctionnalité" valeur={ranger(v)} options={fonctionnalites.map((x) => ({ valeur: x.nom, libelle: x.label }))} changer={(fonctionnalite) => poser({ fonctionnalite })} />}
              {!p.ecrire && <p className="aide">Un cas plus rare, avec « ou » ou un calcul ? <button type="submit" name="composer" className="lien">Ouvrir le composeur</button>, qui reprend cette phrase. Une règle toute faite, ou à développer ? <button type="button" className="lien" onClick={autre}>La choisir dans la bibliothèque</button>.</p>}
            </section>
            <Resultat module={p.module} entite={p.entite} voc={voc} lignes={v.lignes} refuse={refuse} usage={p.usage} oui={p.oui} />
          </div>
        )}
      </Formulaire>
    </div>
  );
}
