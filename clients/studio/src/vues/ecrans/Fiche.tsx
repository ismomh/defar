// Fiche d'un écran : son rendu et son plan côte à côte, comment on y arrive, qui y a droit, ce qui s'en sert, ses
// réglages ; et le panneau qui la résume ailleurs, depuis le parcours ou une autre page.
import { useCallback, useMemo, useState } from 'react';
import { useFiche, useIndex } from '../../api/requetes';
import type { Element, Fiche as TypeFiche } from '../../api/types';
import { Alerte, Bouton, LienBouton, Ligne, LigneAjouter, pluriel, Replie, type Action } from '../../atelier/base';
import { confirmer, Propriete, useLecture, useSaisie } from '../../atelier/saisie';
import { Panneau } from '../../cadre/Panneau';
import { aller, useRoute } from '../../cadre/route';
import { Fiche, Partie, SelonFiche } from '../../gabarits';
import { useMagasin } from '../../magasin';
import { ajouter, composantsDe, elementEcran, lusDansLEnTete, MODELES, PARTIES_EN_TETE, planDeLEcran, surEnTete, trouver } from '../../metier/ecrans';
import { LienElement, useActionsAide, useLibelleModule, UtilisePar } from '../../metier/Liens';
import { noeudsDuRendu } from '../../metier/Rendu';
import { Apercu } from './Apercu';
import { adresseAtelier, adresseComparaison, choisi, choisir, elementDuSchema, entreesDe, fenetre, useApercu, useReglagesEcran, useSchemaEcrans } from './commun';
import { creerUnEcran } from './Fenetres';
import { Plan } from './Plan';
import { Reglages } from './Reglages';

/** Personne de l'adresse (?persona=) : un lien partagé montre la même. */
export function usePersonne(): [string | null, (id: string) => void] {
  const r = useRoute();
  const poser = useCallback((id: string) => {
    const [chemin, q = ''] = location.hash.split('?');
    const p = new URLSearchParams(q);
    p.set('persona', id);
    aller(`${chemin}?${p}`, { remplacer: true });
  }, []);
  return [r.requete.get('persona'), poser];
}

const objetDe = (f: TypeFiche): Element | null => { if (!f.entite) return null; const [a, b] = String(f.entite).split(':'); return { sorte: 'entite', module: b ? a : f.module, nom: b ?? a }; };

function Contenu({ f }: { f: TypeFiche }) {
  const element = elementEcran(f);
  const [persona, poserPersonne] = usePersonne();
  const [dossier, setDossier] = useState<string | null>(null);
  const requete = useApercu(element, persona, dossier);
  const c = useMagasin(choisi);
  const actuel = c?.ecran === `${f.module}:${f.nom}` ? trouver(f, c.pointeur) : null;
  const html = requete.data?.ecrans?.[0]?.rendu;
  const vus = useMemo(() => (html ? noeudsDuRendu(html) : null), [html]);
  const choisissables = useMemo(() => new Set((planDeLEcran(composantsDe(f)) as any[]).filter((l) => l.c).map((l) => l.pointeur as string)), [f]);
  return (
    <Partie id="contenu" titre="Contenu">
      <div className="ecran-et-plan">
        <div className="ecran-rendu"><Apercu ecran={element} titre={f.label!} requete={requete} choisirPersonne={poserPersonne} choisirDossier={setDossier} choisi={actuel?.pointeur ?? null} choisissables={choisissables} choisir={(p) => choisir(f, p)} /></div>
        <div className={`ecran-plan${actuel ? ' est-en-reglage' : ''}`}><ASavoir f={f} /><Plan f={f} actuel={actuel} vus={vus} />{actuel && <Reglages key={actuel.pointeur} f={f} c={actuel} vus={vus} />}</div>
      </div>
    </Partie>
  );
}

/** Ce qui empêcherait l'écran de servir, dit là où on le compose, avec de quoi le corriger d'un geste. */
export function ASavoir({ f }: { f: TypeFiche }) {
  const element = elementEcran(f);
  const fermee = useLecture();
  const { data } = useReglagesEcran(element);
  const { occupe, saisir } = useSaisie(element);
  const remarques = data?.remarques ?? [];
  if (!remarques.length) return null;
  const champs = (membres: string[]) => membres.filter((m) => (f.chemins ?? []).some((x: any) => x.chemin === m));
  return (
    <Alerte ton="attention" titre="À corriger sur cet écran">
      <ul className="lignes">{remarques.map((r) => {
        const manquants = champs(r.membres ?? []);
        const enregistrer = r.code === 'sans-enregistrement' ? (f.ajouts?.boutons ?? []).findIndex((b: any) => b.button?.operation === 'save') : -1;
        const vide = { chemins: [] as string[], libelle: '', titre: '', rang: 0, objet: null };
        return (
          <li key={r.code}>{r.message}
            {!fermee && manquants.length > 0 && <div className="gestes"><Bouton petit icone="plus" isDisabled={occupe} onPress={() => void saisir((x) => ajouter(x ?? f, null, { ...vide, sorte: 'champ', chemins: manquants }))}>{manquants.length > 1 ? 'Ajouter ces champs' : 'Ajouter ce champ'}</Bouton></div>}
            {!fermee && enregistrer >= 0 && <div className="gestes"><Bouton petit icone="plus" isDisabled={occupe} onPress={() => void saisir((x) => ajouter(x ?? f, null, { ...vide, sorte: 'bouton', rang: enregistrer }))}>Ajouter « Enregistrer »</Bouton></div>}
          </li>
        );
      })}</ul>
    </Alerte>
  );
}

/** Ce que dit le schéma des écrans, pour un seul : par où on y arrive, et où il mène. */
export function Parcours({ f }: { f: TypeFiche }) {
  const { data } = useSchemaEcrans(f.module ?? null);
  const fermee = useLecture();
  const id = `${f.module}:${f.nom}`;
  const moi = data?.noeuds.find((n) => n.id === id);
  const lien = (autre: string, texte: string) => { const n = data!.noeuds.find((x) => x.id === autre); return n ? <><LienElement element={elementDuSchema(n)}>{n.label}</LienElement><small> {texte}</small></> : null; };
  const arrivees = (data?.liens ?? []).filter((l) => l.cible === id);
  const departs = (data?.liens ?? []).filter((l) => l.source === id);
  const relier = () => fenetre.poser({ sorte: 'relier', source: elementEcran(f) });
  return (
    <Partie id="parcours" titre="Parcours" ajouter={{ libelle: 'Relier à un autre écran', faire: relier }}>
      {moi && <>
        <Ligne label="On y arrive par"><ul className="lignes">{entreesDe(moi).map((t) => <li key={t}>{t}</li>)}{arrivees.map((l) => <li key={l.id}>{lien(l.source, l.label)}</li>)}{!entreesDe(moi).length && !arrivees.length && <li>Rien encore : aucun menu ni aucun écran n'y mène. Ajoutez une entrée de menu sur la page de <a href={`#/modele/regles/${f.module}/${f.fonctionnalite}`}>sa fonctionnalité</a>, ou un bouton sur un autre écran.</li>}</ul></Ligne>
        <Ligne label="Il mène à"><ul className="lignes">{departs.map((l) => <li key={l.id}>{lien(l.cible, l.label)}</li>)}{!departs.length && <li>Aucun autre écran.</li>}</ul></Ligne>
        {!fermee && <LigneAjouter faire={relier}>Relier à un autre écran…</LigneAjouter>}
      </>}
    </Partie>
  );
}

export function EnTeteDeFiche({ f }: { f: TypeFiche }) {
  if (!f.enTete) return null;
  const { actuel, chemins } = f.enTete;
  const nombre = PARTIES_EN_TETE.reduce((n, p) => n + lusDansLEnTete(actuel, p.partie).length, 0);
  return (
    <Replie titre="En-tête de la fiche" niveau={4} resume={nombre ? pluriel(nombre, 'champ mis en avant', 'champs mis en avant') : 'Le titre seul'}>
      <p className="aide">Ce qui se lit en premier, autour du titre d'un dossier déjà enregistré. Aucun droit n'en dépend.</p>
      {PARTIES_EN_TETE.map((p) => {
        const choisis = lusDansLEnTete(actuel, p.partie);
        const options = chemins.filter((c: any) => c.marque === (p.partie === 'marks')).map((c: any) => ({ valeur: c.chemin, libelle: c.label }));
        if (!options.length && !choisis.length) return null;
        const aide = 'aide' in p ? p.aide : undefined;
        return p.max === 1
          ? <Propriete key={p.partie} label={p.titre} type="choix" vide={p.vide} valeur={choisis[0] ?? null} options={options} aide={aide} op={(v) => (x) => surEnTete(x ?? f, p.partie, v ? [v] : [], 1)} />
          : <Propriete key={p.partie} label={p.titre} type="etiquettes" vide={p.vide} ajouter={'ajouter' in p ? p.ajouter : undefined} valeur={choisis} options={options} aide={[aide, `${p.max} au plus.`].filter(Boolean).join(' ')} op={(v) => (x) => surEnTete(x ?? f, p.partie, v, p.max)} />;
      })}
    </Replie>
  );
}

function Droits({ f }: { f: TypeFiche }) {
  const { data } = useFiche({ sorte: 'fonctionnalite', module: f.module, nom: f.fonctionnalite });
  const roles: any[] = (data?.utilisePar ?? []).filter((x: any) => x.sorte === 'role');
  return (
    <Partie id="droits" titre="Qui y a droit" compte={roles.length} estVide={Boolean(data) && !roles.length} vide="Personne encore : aucun rôle n'ouvre sa fonctionnalité. Donnez-la sur la page Droits.">
      {roles.length > 0 && <ul className="lignes">{roles.map((r) => <li key={r.nom}><LienElement element={{ sorte: 'role', module: r.module, nom: r.nom }}>{r.label ?? r.nom}</LienElement></li>)}</ul>}
    </Partie>
  );
}

export const nature = (f: TypeFiche) => MODELES[f.modele] ?? 'Écran';
const supprimer = (f: TypeFiche): Action => ({ libelle: 'Supprimer…', icone: 'corbeille', danger: true, faire: () => void confirmer({ titre: `Supprimer l'écran « ${f.label} » ?`, element: elementEcran(f), cible: elementEcran(f), op: { op: 'supprimerEcran', module: f.module, ecran: f.nom }, vers: `#/modele/ecrans/${f.module}` }) });

export function FicheEcran({ element }: { element: Element }) {
  const requete = useFiche(element);
  const module = useLibelleModule();
  const { data: index } = useIndex();
  const nomObjet = (o: Element) => (index?.modules.find((m) => m.nom === o.module)?.entites ?? index?.entitesCatalogue?.filter((x: any) => x.module === o.module))?.find((x: any) => x.nom === o.nom)?.label ?? o.nom;
  const assistant = useActionsAide();
  const [persona] = usePersonne();
  return (
    <SelonFiche requete={requete} retour="#/modele/ecrans">{(f) => {
      const op = (faire: (v: any) => Record<string, unknown>) => (v: any) => ({ op: 'modifierEcran', module: f.module, ecran: f.nom, changements: faire(v) });
      const objet = objetDe(f);
      const conditionnee = f.utilisePar?.length ?? 0;
      return (
        <Fiche element={element} large nom={f.label!} sorte={`${nature(f)} · ${module(f.module)}`} liste={{ href: '#/modele/ecrans', libelle: 'Écrans' }}
          titre={<Propriete seul type="titre" label="Titre de l'écran" valeur={f.titreEcrit ?? f.label} requis op={op((title) => ({ title }))} />}
          phrase={<><Propriete seul type="zone" label="Description" valeur={f.description} invite="Dire à quoi sert cet écran" op={op((description) => ({ description }))} /><p className="aide">Dans la fonctionnalité <a href={`#/modele/regles/${f.module}/${f.fonctionnalite}`}>{f.fonctionnaliteLabel ?? f.fonctionnalite}</a>{objet && <>, sur l'objet <LienElement element={objet}>{nomObjet(objet)}</LienElement></>}.</p></>}
          principale={<LienBouton href={adresseAtelier(element, persona)} variante="principal" icone="crayon">Composer</LienBouton>}
          actions={[{ libelle: 'Voir le parcours', icone: 'schema', href: `#/modele/ecrans/${f.module}?vue=schema` }, { libelle: 'Comparer deux personnes', icone: 'membres', href: adresseComparaison(element, persona) }, ...assistant(element, `Écran ${f.label}`), { libelle: 'Créer un autre écran ici', icone: 'plus', faire: () => creerUnEcran(f.module, f.fonctionnalite) }, { libelle: 'Dupliquer…', icone: 'copier', faire: () => fenetre.poser({ sorte: 'dupliquer', ecran: elementEcran(f) }) }, supprimer(f)]}>
          <Contenu f={f} />
          <Parcours f={f} />
          <Droits f={f} />
          <Partie id="utilise" titre="Utilisé par" compte={conditionnee} estVide={!conditionnee} vide="Rien d'autre dans le modèle ne s'en sert encore."><UtilisePar lignes={f.utilisePar ?? []} module={f.module} sujet={{ sorte: 'Écran', titre: f.label! }} /></Partie>
          <Partie id="reglages" titre="Réglages">
            <EnTeteDeFiche f={f} />
            <Replie titre="Mise en page et nom technique" niveau={4} resume={pluriel(composantsDe(f).length, 'composant')}>
              <Ligne label="Nom technique"><p><code>{f.nom}</code></p></Ligne>
              <Ligne label="Mise en page fine"><p>Les colonnes d'une section se règlent dans le plan de l'écran. Pour une largeur particulière, l'éditeur de wf reste possible sur votre poste : exportez les écrans avec <code>npm run ecrans-wf -- &lt;projet&gt; --catalogue … --sortie …</code>, puis reprenez-les avec <code>--importer &lt;app.json&gt;</code> : la reprise est contrôlée comme une saisie.</p></Ligne>
            </Replie>
          </Partie>
        </Fiche>
      );
    }}</SelonFiche>
  );
}

export function PanneauEcran({ element }: { element: Element }) {
  const requete = useFiche(element);
  const [persona, poserPersonne] = usePersonne();
  const apercu = useApercu(element, persona);
  const assistant = useActionsAide();
  return (
    <SelonFiche requete={requete}>{(f) => {
      const op = (faire: (v: any) => Record<string, unknown>) => (v: any) => ({ op: 'modifierEcran', module: f.module, ecran: f.nom, changements: faire(v) });
      return (
        <Panneau sorte={`${nature(f)} · ${f.fonctionnaliteLabel ?? f.fonctionnalite}`} titre={f.label!} element={element} actions={[...assistant(element, `Écran ${f.label}`), supprimer(f)]}>
          <Apercu ecran={element} titre={f.label!} requete={apercu} choisirPersonne={poserPersonne} bref />
          <Propriete label="Titre" valeur={f.titreEcrit ?? f.label} requis op={op((title) => ({ title }))} />
          <Parcours f={f} />
          <div className="gestes"><Bouton icone="crayon" onPress={() => aller(adresseAtelier(element, persona))}>Composer</Bouton></div>
        </Panneau>
      );
    }}</SelonFiche>
  );
}
