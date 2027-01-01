// Panneaux de détail d'un cycle de vie : un état, une transition, un circuit d'approbation, une étape. Les mêmes depuis
// le schéma, la fiche ou une autre page.
import { useFiche } from '../../api/requetes';
import { saisir } from '../../api/saisies';
import type { Element, Fiche, Operation } from '../../api/types';
import { BoutonIcone, Ligne, LigneAjouter, Replie } from '../../atelier/base';
import { confirmer, Propriete, useLecture, useSaisie } from '../../atelier/saisie';
import { Panneau } from '../../cadre/Panneau';
import { adresseDePage, parentDe, route } from '../../cadre/route';
import { Partie, SelonFiche } from '../../gabarits';
import { LienCondition } from '../../metier/condition/LienCondition';
import { LienElement, useActionsAide, UtilisePar } from '../../metier/Liens';
import {
  approbateurChoisi, avecActuel, base, changerCircuit, changerTransition, circuitsDe, conditionEtape, departs, elementCycle, ecransDuCycle, ecransPourUnBouton, elementDuCycle, joursDe, liste, objetLocal, optionsApprobateursPlus, optionsConditions, optionsEtats, optionsMembres, optionsRoles, poserLeBouton, quiDe, retirerSuite, suitesDeLaTransition, siCondition, surEtape, texteApprobateur,
  modifiablesDe, texteDelai, trajetDe, transitionLue, transitionsDe,
} from '../../metier/cycles';
import { citablesDeLaFiche, enLibelles } from '../../metier/messages';
import { adresseNouveau, cleTransition, elementScenario, etatEnClair } from '../../metier/scenarios';
import { useScenarios } from '../scenarios/commun';
import { fenetre } from './commun';
import { actionsDeLEtat } from './Gestes';

const Absent = ({ sorte, element, quoi }: { sorte: string; element: Element; quoi: string }) => <Panneau sorte={sorte} titre={element.nom!} element={element}><p>{quoi} n'existe pas, ou n'existe plus.</p></Panneau>;
/** Où aller après une suppression : la page, sans son panneau. */
const page = () => adresseDePage(route.lire());

// ---- État ---------------------------------------------------------------------------------------------------------

export function PanneauEtat({ element }: { element: Element }) {
  const requete = useFiche(parentDe(element));
  const assistant = useActionsAide();
  const fermee = useLecture();
  return (
    <SelonFiche requete={requete}>{(f) => {
      const code = element.nom!;
      const e = (f.etats ?? []).find((x: any) => x.code === code);
      if (!e) return <Absent sorte={`État de ${f.label}`} element={element} quoi="Cet état" />;
      const def = f.definition ?? {};
      const op = (faire: (v: any) => Record<string, unknown>) => (v: any) => ({ op: 'modifierEtat', ...base(f), code, changements: faire(v) });
      const sortantes = transitionsDe(f).filter((t) => liste(t.from).includes(code));
      const entrantes = transitionsDe(f).filter((t) => t.to === code);
      const lignes = (ts: any[]) => <ul className="lignes">{ts.map((t) => <li key={t.id}><LienElement element={elementDuCycle(f, 'transition', t.id)}>{t.label ?? t.id}</LienElement> <small>{trajetDe(f, t)}</small></li>)}</ul>;
      return (
        <Panneau sorte={`État de ${f.label}`} titre={e.label} element={element} actions={[...assistant(elementCycle(f), `${e.label} (${f.label})`), ...(fermee ? [] : actionsDeLEtat(f, code))]}>
          <div>
            <Propriete label="Nom" valeur={e.label} requis op={op((label) => ({ label }))} />
            {def.initial === code && <Ligne label="Départ"><p>Chaque fiche commence ici.</p></Ligne>}
            <Propriete label="Le cycle s'arrête là" type="bascule" valeur={liste(def.final).includes(code)} op={op((final) => ({ final }))} />
            <Propriete label="Fiche modifiable" aide="Les personnes qui ont le droit de modifier peuvent encore changer la fiche dans cet état." type="bascule" valeur={modifiablesDe(f).includes(code)} op={op((modifiable) => ({ modifiable }))} />
          </div>
          <Partie id="sorties" titre="On en sort par" compte={sortantes.length} estVide={!sortantes.length} vide="Aucune transition." ajouter={{ libelle: 'Ajouter une transition depuis cet état', faire: () => fenetre.poser({ sorte: 'transition', cycle: elementCycle(f), de: code }) }}>{lignes(sortantes)}</Partie>
          <Partie id="entrees" titre="On y arrive par" compte={entrantes.length} estVide={!entrantes.length} vide={def.initial === code ? 'La création de la fiche.' : 'Aucune transition.'}>{lignes(entrantes)}</Partie>
          <Replie titre="Autres réglages"><Ligne label="Nom technique" aide="Il ne change pas : les données en service s'en servent."><p><code>{code}</code></p></Ligne></Replie>
        </Panneau>
      );
    }}</SelonFiche>
  );
}

// ---- Transition ---------------------------------------------------------------------------------------------------

const EFFETS: Record<string, string> = { set: 'Remplit un champ', notify: 'Envoie un message', emit: 'Annonce un événement', produce: 'Produit un document', assign: 'Attribue un numéro', call: 'Appelle un service' };
/** Scénarios qui franchissent la transition ; sans aucun, de quoi écrire le premier, déjà commencé. */
function Verification({ element }: { element: Element }) {
  const { data } = useScenarios();
  if (!data) return null;
  const cle = cleTransition(element);
  const scenarios = data.scenarios.filter((s) => s.franchit?.includes(cle));
  return (
    <Partie id="scenarios" titre="Scénarios" compte={scenarios.length} estVide={!scenarios.length} vide="Non vérifiée : aucun scénario ne la franchit." outils={!scenarios.length && <a href={adresseNouveau(element.module!, element.fonctionnalite!, { cycle: element.cycle, nom: element.nom })}>Écrire son scénario</a>}>
      <ul className="lignes">{scenarios.map((s) => <li key={`${s.module}:${s.nom}`}><LienElement element={elementScenario(s)}>{s.label}</LienElement> <small>{etatEnClair(s)}</small></li>)}</ul>
    </Partie>
  );
}

export function PanneauTransition({ element }: { element: Element }) {
  const requete = useFiche(parentDe(element));
  const usages = useFiche(element);
  const assistant = useActionsAide();
  const fermee = useLecture();
  const { occupe, saisir: saisirIci } = useSaisie(parentDe(element)!);
  return (
    <SelonFiche requete={requete}>{(f) => {
      const id = element.nom!;
      const t = transitionsDe(f).find((x) => x.id === id);
      if (!t) return <Absent sorte={`Transition de ${f.label}`} element={element} quoi="Cette transition" />;
      const label = t.label ?? id;
      const op = (faire: (v: any) => Record<string, unknown>) => (v: any) => changerTransition(f, id, faire(v));
      const lue = transitionLue(f, id);
      const circuits = circuitsDe(f);
      const decision = Boolean(t.approval) || circuits.some(([, c]) => c.onReject === id);
      const effets = [...new Set(liste(t.onComplete).flatMap((e) => Object.keys(e ?? {})).filter((k) => k !== 'notify' || !objetLocal(f)).map((k) => EFFETS[k]).filter(Boolean))];
      const messages = suitesDeLaTransition(f, id);
      const absents = t.system || ecransDuCycle(f).some((e) => e.transitions.includes(id)) ? [] : ecransPourUnBouton(f, id);
      const supprimer = () => void confirmer({ titre: `Supprimer la transition « ${label} » ?`, element: elementCycle(f), cible: element, vers: page(), op: { op: 'supprimerTransition', ...base(f), transition: id } });
      return (
        <Panneau sorte={`Transition de ${f.label}`} titre={label} element={element} actions={[...assistant(element, `${label} (${f.label})`), !fermee && !t.approval && !t.system && { libelle: 'Demander une approbation…', icone: 'coche', faire: () => fenetre.poser({ sorte: 'circuit', cycle: elementCycle(f), transition: id }) }, { libelle: 'Supprimer…', icone: 'corbeille', danger: true, faire: supprimer }]}>
          <div>
            <Propriete label="Nom du bouton" valeur={t.label} requis op={op((v) => ({ label: v }))} />
            <Propriete label="De l'état" type="etiquettes" valeur={liste(t.from)} options={optionsEtats(f)} ajouter="Ajouter un état…" op={(v) => (v.length ? changerTransition(f, id, { from: departs(v) }) : { erreur: 'une transition part d\'au moins un état' })} />
            <Propriete label="Vers l'état" type="choix" valeur={t.to} options={optionsEtats(f)} op={op((to) => ({ to }))} />
            {t.system ? <Ligne label="Qui peut le faire"><p>Le système seul, sans personne.</p></Ligne>
              : t.approval ? <Ligne label="Qui peut le faire"><p>{quiDe(f, t)}</p></Ligne>
                : <Propriete label="Qui peut le faire" type="etiquettes" valeur={liste(t.roles)} options={optionsRoles(f)} vide="Toute personne qui peut modifier la fiche" ajouter="Ajouter un rôle…" op={op((v) => ({ roles: v.length ? v : null }))} />}
            <Propriete label="Champs à remplir avant" type="etiquettes" valeur={liste(t.requires)} options={optionsMembres(f)} ajouter="Ajouter un champ…" aide="S'il en manque un, l'application le demande au moment de l'action. Inutile de rouvrir la fiche dans cet état." op={op((v) => ({ requires: v.length ? v : null }))} />
            <Propriete label="Condition" type="choix" valeur={t.when ?? null} vide="Toujours possible" options={avecActuel(optionsConditions(f), t.when, `Écrite par l'assistant : ${lue?.garde ?? 'condition'}`)} op={op((when) => ({ when }))} />
            <LienCondition module={f.module!} fonctionnalite={f.fonctionnalite} usage="condition" entite={objetLocal(f)} element={elementCycle(f)} actuelle={t.when} si={`Montrer « ${label} » si`} oui="Le bouton est montré" sujet={`la condition de « ${label} »`} suite={(r) => changerTransition(f, id, { when: { rule: r.nom } }) as Operation} />
            {!t.system && <Propriete label="Approbation" type="choix" valeur={t.approval ?? null} vide="Sans approbation" options={circuits.map(([c, d]) => ({ valeur: c, libelle: d.label ?? c }))} op={op((approval) => ({ approval }))} />}
            {t.approval && <Ligne label="Circuit"><p><LienElement element={elementDuCycle(f, 'circuit', t.approval)}>Voir ses étapes</LienElement></p></Ligne>}
            {effets.length > 0 && <Ligne label="Ce qui suit aussi" aide="Se modifie par l'assistant."><p>{effets.join(', ')}</p></Ligne>}
          </div>
          {objetLocal(f) && <Partie id="messages" titre="Qui est prévenu" compte={messages.length}>
            {messages.length > 0 && <ul className="lignes">{messages.map((m, i) => (
              <li key={m.place} className="ligne-regle">
                <div><p>{m.qui ?? 'Des personnes calculées par une règle'}</p><p className="aide">{m.message ? enLibelles(m.message.objet, citablesDeLaFiche(f.champsDeMessage ?? [])) : 'Message écrit par l\'assistant'}</p></div>
                {!fermee && <div className="gestes">{m.qui && m.message && <BoutonIcone petit nom={`Modifier le message à « ${m.qui} »`} icone="crayon" isDisabled={occupe} onPress={() => fenetre.poser({ sorte: 'prevenir', cycle: elementCycle(f), transition: id, position: i })} />}<BoutonIcone petit nom={`Ne plus prévenir « ${m.qui ?? 'ces personnes'} »`} icone="corbeille" isDisabled={occupe} onPress={() => void saisirIci((x) => retirerSuite(x ?? f, id, m.place))} /></div>}
              </li>))}</ul>}
            {!fermee && <LigneAjouter faire={() => fenetre.poser({ sorte: 'prevenir', cycle: elementCycle(f), transition: id })}>Prévenir quelqu'un…</LigneAjouter>}
          </Partie>}
          <Replie titre="Autres réglages" modifies={[t.bulk && 'plusieurs dossiers à la fois'].filter(Boolean) as string[]}>
            <div>
              {!t.system && <Propriete label="Sur plusieurs dossiers à la fois" type="bascule" valeur={t.bulk === true} op={op((v) => ({ bulk: v || null }))} aide={`On coche les dossiers dans une liste, puis on les traite ensemble. Chacun garde ses contrôles et son historique.${decision && t.bulk ? ' Un approbateur pourra décider sans ouvrir chaque dossier ; le bon de livraison le mentionnera.' : ''}`} />}
              <Ligne label="Nom technique"><p><code>{id}</code></p></Ligne>
            </div>
          </Replie>
          {!t.system && <Verification element={element} />}
          {absents.length > 0 && usages.data && !usages.data.utilisePar?.length ? (
            <Partie id="utilise" titre="Son bouton">
              <p><strong>Aucun écran ne le montre.</strong> Sans lui, personne ne peut franchir cette transition.</p>
              {!fermee && absents.map((e) => <LigneAjouter key={e.nom} faire={() => void saisir({ sorte: 'ecran', module: f.module, fonctionnalite: e.fonctionnalite, nom: e.nom }, { operations: poserLeBouton(f, [e], { id, label }) }).catch(() => {})}>L'ajouter à «\u00a0{e.titre}\u00a0»</LigneAjouter>)}
            </Partie>
          ) : usages.data && <Partie id="utilise" titre="Utilisée par" compte={usages.data.utilisePar?.length ?? 0} estVide={!usages.data.utilisePar?.length} vide="Aucun bouton d'écran ne la montre encore."><UtilisePar lignes={usages.data.utilisePar ?? []} module={f.module} /></Partie>}
        </Panneau>
      );
    }}</SelonFiche>
  );
}

// ---- Circuit ------------------------------------------------------------------------------------------------------

/** Étapes d'un circuit, en liste : tout ce que montre le dessin, avec l'ordre à changer. */
export function Etapes({ f, circuit }: { f: Fiche; circuit: string }) {
  const { occupe, saisir } = useSaisie(elementCycle(f));
  const fermee = useLecture();
  const c = f.definition?.approvals?.[circuit] ?? {};
  const etapes: any[] = c.steps ?? [];
  const deplacer = (i: number, vers: number) => void saisir(surEtape(circuit, i, () => ({ op: 'deplacerEtapeApprobation', nouvellePosition: vers })));
  return (
    <>
      <ol className="lignes etapes">{etapes.map((e, i) => {
        const cond = conditionEtape(f, circuit, i);
        return (
          <li key={`${i}:${e.label}`} className="ligne-regle">
            <div><p><LienElement element={elementDuCycle(f, 'etape', i, circuit)}>{c.mode === 'parallel' ? e.label : `${i + 1}. ${e.label}`}</LienElement></p><p className="aide">{[texteApprobateur(f, e.approver), cond && siCondition(cond), texteDelai(e)].filter(Boolean).join(' · ')}</p></div>
            {!fermee && etapes.length > 1 && <div className="gestes">{i > 0 && <BoutonIcone petit nom={`Monter « ${e.label} »`} icone="haut" isDisabled={occupe} onPress={() => deplacer(i, i - 1)} />}{i < etapes.length - 1 && <BoutonIcone petit nom={`Descendre « ${e.label} »`} icone="bas" isDisabled={occupe} onPress={() => deplacer(i, i + 1)} />}</div>}
          </li>
        );
      })}</ol>
      {!fermee && <LigneAjouter faire={() => fenetre.poser({ sorte: 'etape', cycle: elementCycle(f), circuit })}>Ajouter une étape…</LigneAjouter>}
    </>
  );
}

export function PanneauCircuit({ element }: { element: Element }) {
  const requete = useFiche(parentDe(element));
  const assistant = useActionsAide();
  return (
    <SelonFiche requete={requete}>{(f) => {
      const nom = element.nom!;
      const c = f.definition?.approvals?.[nom];
      if (!c) return <Absent sorte={`Circuit de ${f.label}`} element={element} quoi="Ce circuit" />;
      const label = c.label ?? nom;
      const op = (faire: (v: any) => Record<string, unknown>) => (v: any) => changerCircuit(f, nom, faire(v));
      const cite = transitionsDe(f).filter((t) => t.approval === nom);
      const transitions = transitionsDe(f).map((t) => ({ valeur: t.id, libelle: t.label ?? t.id }));
      const personnes = [...(f.personnes ?? []), ...liste(c.excludeApprovers).filter((x) => !(f.personnes ?? []).some((p: any) => p.nom === x)).map((x) => ({ nom: x, label: x }))];
      const remplacants = avecActuel([{ valeur: true, libelle: 'Oui, par tout utilisateur' }, ...(f.rolesModule ?? []).map((r: any) => ({ valeur: { role: r.nom }, libelle: `Oui, par un porteur du rôle « ${r.label} »` }))], c.delegation || null, 'Oui, par un porteur d\'un rôle disparu');
      const modifies = [c.quorum === 'any' && 'un seul suffit', c.onNoApprover === 'skip' && 'étape passée sans approbateur', c.allowSelfApproval && 'le demandeur peut approuver', c.delegation && 'remplacement', liste(c.excludeApprovers).length > 0 && 'personnes écartées'].filter(Boolean) as string[];
      const supprimer = () => void confirmer({ titre: `Supprimer le circuit « ${label} » ?`, sansUtilise: true, element: elementCycle(f), op: { op: 'supprimerCircuit', ...base(f), circuit: nom }, vers: page() });
      return (
        <Panneau sorte={`Circuit d'approbation de ${f.label}`} titre={label} element={element} actions={[...assistant(elementCycle(f), `${label} (${f.label})`), { libelle: 'Supprimer…', icone: 'corbeille', danger: true, empeche: cite.length ? 'Une transition le demande : choisissez d\'abord « Sans approbation » sur elle.' : null, faire: supprimer }]}>
          <div>
            <Propriete label="Nom" valeur={c.label} invite={nom} op={op((v) => ({ label: v }))} />
            <Ligne label="Demandé par"><p>{cite.length ? cite.map((t, i) => <span key={t.id}>{i > 0 && ', '}<LienElement element={elementDuCycle(f, 'transition', t.id)}>{t.label ?? t.id}</LienElement></span>) : 'Aucune transition encore : choisissez-le dans « Approbation » d\'une transition.'}</p></Ligne>
            <Propriete label="Les étapes se font" type="choix" valeur={c.mode ?? 'sequential'} options={[{ valeur: 'sequential', libelle: 'L\'une après l\'autre' }, { valeur: 'parallel', libelle: 'En même temps' }]} op={op((mode) => ({ mode }))} />
            <Propriete label="Refuser déclenche" type="choix" valeur={c.onReject ?? null} vide="Aucune transition" options={transitions} op={op((onReject) => ({ onReject }))} />
          </div>
          <Partie id="etapes" titre="Étapes" compte={liste(c.steps).length} ajouter={{ libelle: 'Ajouter une étape', faire: () => fenetre.poser({ sorte: 'etape', cycle: elementCycle(f), circuit: nom }) }}><Etapes f={f} circuit={nom} /></Partie>
          <Replie titre="Autres réglages" modifies={modifies}>
            <div>
              <Propriete label="Pour approuver une étape" type="choix" valeur={c.quorum ?? 'all'} options={[{ valeur: 'all', libelle: 'Tous les approbateurs' }, { valeur: 'any', libelle: 'Un seul suffit' }]} op={op((quorum) => ({ quorum }))} />
              <Propriete label="Étape sans approbateur" type="choix" valeur={c.onNoApprover ?? 'block'} options={[{ valeur: 'block', libelle: 'L\'étape attend' }, { valeur: 'skip', libelle: 'L\'étape est passée' }]} op={op((onNoApprover) => ({ onNoApprover }))} />
              <Propriete label="Remplacer une personne absente" type="choix" valeur={c.delegation || null} vide="Non" options={remplacants} op={op((delegation) => ({ delegation }))} />
              <Propriete label="Le demandeur peut approuver lui-même" type="bascule" valeur={c.allowSelfApproval === true} op={op((v) => ({ allowSelfApproval: v || null }))} />
              {personnes.length > 0 && <Propriete label="N'approuvent jamais" type="etiquettes" valeur={liste(c.excludeApprovers)} options={personnes.map((p: any) => ({ valeur: p.nom, libelle: p.label }))} vide="Personne d'écarté" ajouter="Écarter…" op={op((v) => ({ excludeApprovers: v.length ? v : null }))} aide="Une étape dont la personne écartée est la seule à pouvoir approuver attend un autre approbateur." />}
              <Ligne label="Nom technique"><p><code>{nom}</code></p></Ligne>
            </div>
          </Replie>
        </Panneau>
      );
    }}</SelonFiche>
  );
}

// ---- Étape --------------------------------------------------------------------------------------------------------

export function PanneauEtape({ element }: { element: Element }) {
  const requete = useFiche(parentDe(element));
  const assistant = useActionsAide();
  const fermee = useLecture();
  return (
    <SelonFiche requete={requete}>{(f) => {
      const [circuit, position] = [element.circuit!, Number(element.nom)];
      const c = f.definition?.approvals?.[circuit];
      const e = c?.steps?.[position];
      if (!e) return <Panneau sorte={`Étape de ${f.label}`} titre="Étape introuvable" element={element}><p>Cette étape n'existe pas, ou n'existe plus.</p></Panneau>;
      const op = (faire: (v: any) => Record<string, unknown>) => (v: any) => surEtape(circuit, position, () => ({ op: 'modifierEtapeApprobation', changements: faire(v) }));
      // « Le responsable de… » crée sa règle dans la même saisie.
      const choisirApprobateur = (cle: 'approver' | 'escalateTo') => (v: any) => (fiche?: Fiche) => {
        const r = approbateurChoisi(fiche ?? f, v);
        const o = surEtape(circuit, position, () => ({ op: 'modifierEtapeApprobation', changements: { [cle]: r.approver } }))(fiche ?? f);
        return 'erreur' in o ? o as { erreur: string } : r.avant.length ? { operations: [...r.avant, o as Operation] } : o as Operation;
      };
      const jours = joursDe(e.timeout);
      const cond = conditionEtape(f, circuit, position);
      const approbateurs = optionsApprobateursPlus(f);
      const retirer = () => void confirmer({ titre: `Retirer l'étape « ${e.label} » ?`, verbe: 'Retirer', sansUtilise: true, element: elementCycle(f), op: surEtape(circuit, position, () => ({ op: 'retirerEtapeApprobation' })), vers: page() });
      return (
        <Panneau sorte={`Étape ${position + 1} sur ${c.steps.length}`} titre={e.label} element={element} actions={[...assistant(elementCycle(f), `${e.label} (${c.label ?? circuit})`), !fermee && { libelle: 'Retirer…', icone: 'corbeille', danger: true, empeche: c.steps.length < 2 ? 'Un circuit garde au moins une étape.' : null, faire: retirer }]}>
          <div>
            <Ligne label="Circuit"><p><LienElement element={elementDuCycle(f, 'circuit', circuit)}>{c.label ?? circuit}</LienElement></p></Ligne>
            <Propriete label="Nom" valeur={e.label} requis op={op((label) => ({ label }))} />
            <Propriete label="Qui approuve" type="choix" valeur={e.approver} options={avecActuel(approbateurs, e.approver, texteApprobateur(f, e.approver))} op={choisirApprobateur('approver')} />
            <Propriete label="Seulement si" type="choix" valeur={e.when ?? null} vide="Toujours" options={avecActuel(optionsConditions(f), e.when, `Écrite par l'assistant : ${cond ?? 'condition'}`)} op={op((when) => ({ when }))} />
            <LienCondition module={f.module!} fonctionnalite={f.fonctionnalite} usage="condition" entite={objetLocal(f)} element={elementCycle(f)} actuelle={e.when} si={`Passer par « ${e.label} » si`} oui="L'étape aura lieu" sujet={`la condition de l'étape « ${e.label} »`} suite={(r, x) => { const o = surEtape(circuit, position, () => ({ op: 'modifierEtapeApprobation', changements: { when: { rule: r.nom } } })); return (typeof o === 'function' ? o(x ?? f) : o) as Operation; }} />
            <Propriete label="Délai, en jours" type="nombre" valeur={jours} invite={e.timeout && jours === null ? `${e.timeout}, écrit par l'assistant` : 'Sans délai'} op={(v) => (v !== null && (!Number.isInteger(v) || v < 1) ? { erreur: 'le délai est un nombre entier de jours, au moins 1' } : surEtape(circuit, position, () => ({ op: 'modifierEtapeApprobation', changements: v === null ? { timeout: null, onTimeout: null, escalateTo: null } : { timeout: `P${v}D` } })))} />
            {e.timeout && <Propriete label="Le délai passé" type="choix" valeur={e.onTimeout ?? null} vide="Rien" options={[{ valeur: 'remind', libelle: 'Relancer l\'approbateur' }, { valeur: 'escalate', libelle: 'Escalader' }]} op={op((v) => ({ onTimeout: v, ...(v === 'escalate' ? {} : { escalateTo: null }) }))} />}
            {e.onTimeout === 'escalate' && <Propriete label="Escalader vers" type="choix" valeur={e.escalateTo ?? null} vide="À choisir" options={avecActuel(approbateurs, e.escalateTo, texteApprobateur(f, e.escalateTo))} op={choisirApprobateur('escalateTo')} />}
          </div>
        </Panneau>
      );
    }}</SelonFiche>
  );
}
