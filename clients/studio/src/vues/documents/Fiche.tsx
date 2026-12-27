// Fiche d'un document : chaque champ du gabarit sur une ligne, avec ce qu'il montre et ce que cela donne à la fin d'un
// scénario. Les champs oubliés sont en tête ; le rendu s'approuve juste après.
import { useState, type ReactNode } from 'react';
import { adresseApi, appeler, ErreurApi, JETON } from '../../api/client';
import { clientRequetes, useFiche } from '../../api/requetes';
import { statut } from '../../api/saisies';
import type { Element, Fiche as TypeFiche } from '../../api/types';
import { Alerte, Bouton, jour, Ligne, LigneAjouter, Marque, pluriel, Tableau, type Action } from '../../atelier/base';
import { ChampChoix, ChampTexte } from '../../atelier/champs';
import { confirmer, Propriete, useLecture } from '../../atelier/saisie';
import { Panneau } from '../../cadre/Panneau';
import { Fiche, Partie, SelonFiche } from '../../gabarits';
import { changerColonne, changerListe, changerSource, champsSimples, optionsDeColonne, optionsDeListe, optionsDeSource, oublis, rangeesRemplies, sourceDe, texteValeur } from '../../metier/documents';
import { changements } from '../../metier/droits';
import { LienElement, useActionAssistant, useLibelleModule, UtilisePar } from '../../metier/Liens';
import { cleApercu, fenetre, parametresApercu, useApercu, type Choix } from './commun';

const vers = (module?: string) => `#/modele/documents/${module}`;
const sansDossier = (nom?: string) => String(nom ?? '').replace(/^templates\//, '');

// ---- Correspondance -------------------------------------------------------------------------------------------------

function Champs({ d, valeurs }: { d: TypeFiche; valeurs: Record<string, any> | null }) {
  return (
    <div className="correspondance">
      <Tableau legende="Ce que montre chaque champ du gabarit" lignes={champsSimples(d)} cle={(c) => c.nom} colonnes={[
        { cle: 'champ', titre: 'Champ du gabarit', cellule: (c) => <>{c.nom} <small>{[c.typeLabel, c.multiligne && 'plusieurs lignes'].filter(Boolean).join(', ')}</small>{c.etat === 'libre' && <Marque ton="modifie">À lier</Marque>}</> },
        { cle: 'source', titre: 'Montre', large: true, cellule: (c) => <Propriete seul label={`Ce que montre « ${c.nom} »`} type="choix" valeur={sourceDe(d, c)} options={optionsDeSource(d, c)} op={(v) => changerSource(d, c.nom, v)} /> },
        ...(valeurs ? [{ cle: 'valeur', titre: 'Dans l\'aperçu', cellule: (c: any) => (c.nom in valeurs ? <span className={valeurs[c.nom] === null ? 'aide' : undefined}>{texteValeur(valeurs[c.nom])}</span> : null) }] : []),
      ]} />
    </div>
  );
}

/** Groupe de rangées du gabarit : une liste de l'objet, une rangée par ligne. */
function Rangees({ d, r, valeurs }: { d: TypeFiche; r: any; valeurs: Record<string, any> | null }) {
  const listes = optionsDeListe(d, r);
  const lie = r.etat === 'lie';
  const remplies = valeurs && lie ? rangeesRemplies(r, valeurs) : null;
  return (
    <div className="sous-partie">
      <h4>Lignes répétées « {r.prefixe} » <small>{pluriel(r.nombre, 'rangée')} dans le gabarit</small></h4>
      {listes.length ? <Propriete label="Montrent la liste" type="choix" valeur={lie ? r.relation : null} vide="Aucune liste" options={listes} op={(v) => changerListe(d, r, v)} aide={`Une rangée par ligne, ${r.nombre} au plus ; les autres restent vides. Une liste sans nombre de lignes au plus n'est pas proposée.`} />
        : <p className="aide">Aucune liste ne convient encore : donnez un « Nombre de lignes au plus » de {r.nombre} ou moins à une liste de {d.entite && <LienElement element={{ sorte: 'entite', module: d.entite.module, nom: d.entite.nom }}>{d.entite.label}</LienElement>}.</p>}
      {lie && <div className="correspondance"><Tableau legende={`Colonnes des lignes « ${r.prefixe} »`} lignes={r.colonnes as any[]} cle={(c) => c.nom} colonnes={[
        { cle: 'colonne', titre: 'Colonne', cellule: (c) => <>{c.nom} <small>{c.typeLabel}</small></> },
        { cle: 'source', titre: 'Montre', large: true, cellule: (c) => <Propriete seul label={`Ce que montre la colonne « ${c.nom} »`} type="choix" vide="À lier" valeur={r.correspondance.find((x: any) => x.colonne === c.nom)?.source ?? null} options={optionsDeColonne(r, c.nom)} op={(v) => changerColonne(d, r, c.nom, v)} /> },
        ...(remplies ? [{ cle: 'valeur', titre: 'Dans l\'aperçu', cellule: (c: any) => { const i = r.colonnes.indexOf(c); return remplies.length ? <ol className="valeurs-rangees">{remplies.map((l, n) => <li key={n}>{l[i]}</li>)}</ol> : 'vide'; } }] : []),
      ]} /></div>}
    </div>
  );
}

const ATTENTE = [{ valeur: '', libelle: 'Calcul de l\'aperçu…' }];
function ChoixApercu({ a, changer }: { a: any; changer: (c: Choix) => void }) {
  // Pendant le calcul, la place est déjà tenue : rien ne bouge sous une liste qu'on vient d'ouvrir.
  if (!a) return <div className="choix-apercu"><ChampChoix label="Aperçu à la fin du scénario" valeur="" options={ATTENTE} changer={() => {}} /><ChampChoix label="Tel que le voit" valeur="" options={ATTENTE} changer={() => {}} /></div>;
  if (!a.choisi) return null;
  const { scenario, persona } = a.choisi;
  return (
    <div className="choix-apercu">
      <ChampChoix label="Aperçu à la fin du scénario" valeur={scenario} options={a.choix.scenarios.map((x: any) => ({ valeur: x.id, libelle: x.label }))} changer={(id) => changer({ scenario: id, persona: a.choix.scenarios.find((x: any) => x.id === id)?.persona ?? persona })} />
      <ChampChoix label="Tel que le voit" valeur={persona} options={a.choix.personas.map((x: any) => ({ valeur: x.id, libelle: x.label }))} changer={(id) => changer({ scenario, persona: id })} />
    </div>
  );
}

// ---- Approbation ----------------------------------------------------------------------------------------------------

const NOM_ANALYSTE = 'defar-studio-analyste';
const nomRetenu = () => { try { return localStorage.getItem(NOM_ANALYSTE) ?? ''; } catch { return ''; } };

function Approbation({ d, a, choix }: { d: TypeFiche; a: any; choix: Choix }) {
  const [par, setPar] = useState(nomRetenu);
  const [erreur, setErreur] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);
  const fermee = useLecture();
  const x = d.approbation;
  const nomDe = (l: any[], id: string) => l.find((y) => y.id === id)?.label ?? id;
  const quand = x && `par ${x.par} le ${jour(x.le)}, à la fin du scénario « ${nomDe(a.choix.scenarios, x.scenario)} », pour ${nomDe(a.choix.personas, x.persona)}`;
  const approuver = async () => {
    const nom = par.trim();
    if (!nom) { setErreur('Indiquez votre nom : il est gardé avec l\'approbation.'); return; }
    try { localStorage.setItem(NOM_ANALYSTE, nom); } catch { /* le nom vaut pour cette fois */ }
    setErreur(null);
    setOccupe(true);
    try {
      await appeler('POST', '/api/documents/approuver', { module: d.module, nom: d.nom, scenario: a.choisi.scenario, enregistrement: a.choisi.enregistrement, persona: a.choisi.persona, par: nom, valeurs: a.rendu.valeurs });
      statut.poser({ etat: 'ecrit', texte: 'Rendu approuvé. Le bon de livraison rejouera ce scénario et recomparera les valeurs.' });
      await clientRequetes.invalidateQueries();
    } catch (e) {
      // Le rendu a changé depuis son affichage : le nouveau est montré, à relire avant d'approuver.
      if (e instanceof ErreurApi && e.code === 'rendu-change' && e.donnees.apercu) clientRequetes.setQueryData(cleApercu(d, choix), e.donnees.apercu);
      setErreur((e as Error).message);
    } finally { setOccupe(false); }
  };
  return (
    <>
      {!x ? <p><Marque ton="modifie">Pas encore approuvé</Marque> Relisez l'aperçu, puis approuvez-le : le bon de livraison vérifiera que le document n'a pas changé depuis.</p>
        : x.etat === 'version-changee' ? <p><Marque ton="modifie">À approuver de nouveau</Marque> Approuvé {quand}, mais {x.raison ?? 'le document a changé depuis'}.</p>
          : <p><Marque ton="ajoute">Approuvé</Marque> {quand}.</p>}
      {a.rendu.ok ? <>
        <p><a href={adresseApi(`/api/documents/apercu?${parametresApercu(d, { ...a.choisi, format: 'pdf', jeton: JETON })}`)} download>Télécharger le PDF de l'aperçu</a> <span className="aide">Il porte la mention « Document non définitif ».</span></p>
        <form className="approuver" noValidate onSubmit={(e) => { e.preventDefault(); void approuver(); }}>
          <ChampTexte label="Votre nom" valeur={par} changer={setPar} erreur={erreur} lecture={Boolean(fermee)} />
          <Bouton type="submit" icone="coche" empeche={fermee} isPending={occupe}>{x ? 'Approuver de nouveau' : 'Approuver ce rendu'}</Bouton>
        </form>
      </> : <p className="aide">L'approbation s'ouvre dès que l'aperçu se remplit.</p>}
    </>
  );
}

// ---- Fiche et panneau -------------------------------------------------------------------------------------------------

function Production({ d }: { d: TypeFiche }) {
  const element: Element = { sorte: 'document', module: d.module, nom: d.nom };
  const fermee = useLecture();
  return (
    <ul className="lignes">{d.productions.map((p: any) => (
      <li key={`${p.fonctionnalite}:${p.transition}`}><span><LienElement element={{ sorte: 'transition', module: d.module, fonctionnalite: p.fonctionnalite, cycle: p.cycle, nom: p.transition }}>{p.label}</LienElement> <small>joint à « {d.choixSources?.fichiers?.find((x: any) => x.nom === p.attribut)?.label ?? p.attribut} »</small></span>
        {!fermee && <Bouton petit variante="nu" aria-label={`Ne plus produire à « ${p.label} »`} onPress={() => void confirmer({ titre: `Ne plus produire « ${d.label} » à la transition « ${p.label} » ?`, verbe: 'Ne plus produire', element, sansUtilise: true, op: { op: 'retirerProductionALaCloture', module: d.module, fonctionnalite: p.fonctionnalite, transition: p.transition, document: d.nom } })}>Retirer</Bouton>}</li>
    ))}</ul>
  );
}
function QuiLObtient({ d }: { d: TypeFiche }) {
  const actuels = d.roles.filter((r: any) => r.autorise).map((r: any) => r.nom);
  const droit = (op: string) => (role: string) => ({ op, module: d.module, role, document: d.nom });
  return d.roles.length ? <Propriete label="Rôles" type="etiquettes" valeur={actuels} vide="Aucun : le document s'obtient seulement une fois produit" options={d.roles.map((r: any) => ({ valeur: r.nom, libelle: r.label }))} op={(v) => changements(actuels, v, droit('autoriserDocument'), droit('retirerAutorisationDeDocument'))} />
    : <p className="aide">Ce module n'a pas encore de rôle. <a href={`#/modele/droits/${d.module}`}>Ouvrir ses droits</a></p>;
}

function Oublis({ d }: { d: TypeFiche }) {
  const g = d.gabarit;
  const manque = oublis(d);
  const deposer = <Bouton onPress={() => fenetre.poser({ sorte: 'gabarit', module: d.module!, nom: g.nom, citee: `« ${d.label} »` })}>Déposer un gabarit</Bouton>;
  if (g?.absent) return <Alerte ton="erreur" titre="Le gabarit manque" actions={deposer}><p>Aucun fichier « {sansDossier(g.nom)} » dans ce module.</p></Alerte>;
  if (g?.illisible) return <Alerte ton="erreur" titre="Le gabarit ne se lit pas" actions={deposer}><p>« {sansDossier(g.nom)} » n'est pas un PDF à champs.</p></Alerte>;
  const hors = d.correspondance.filter((x: any) => x.horsGabarit).map((x: any) => x.champ);
  return <>
    {manque.length > 0 && <Alerte ton="attention" titre={`${pluriel(manque.length, 'champ', 'champs')} à lier`}><p>{manque.join(', ')}. Dites ce que chacun montre, ou qu'il reste vide.</p></Alerte>}
    {hors.length > 0 && <Alerte ton="erreur" titre={`${pluriel(hors.length, 'champ lié', 'champs liés')} absents du gabarit`}><p>{hors.join(', ')}.</p></Alerte>}
  </>;
}

function Contenu({ d }: { d: TypeFiche }) {
  const [choix, setChoix] = useState<Choix>({});
  const { data: a, error, isPlaceholderData } = useApercu(d, choix);
  const attendu = !a && !error;
  const valeurs = a?.rendu?.ok ? a.rendu.valeurs : attendu ? {} : null;
  const simples = champsSimples(d);
  const produisible = d.choixSources?.transitions?.length && d.choixSources?.fichiers?.length;
  const produire = () => fenetre.poser({ sorte: 'produire', document: d });
  const fermee = useLecture();
  return (
    <>
      <Oublis d={d} />
      <Partie id="correspondance" titre="Champs du gabarit" compte={simples.length}>
        {!error && <ChoixApercu a={a} changer={setChoix} />}
        {error ? <p className="aide">Aperçu impossible : {(error as Error).message}.</p> : a && !a.rendu.ok && <Alerte ton={a.choisi ? 'attention' : 'info'} titre={a.choisi ? 'Pas d\'aperçu à la fin de ce scénario' : 'Pas encore d\'aperçu'}><p>{a.rendu.raison}</p></Alerte>}
        {!a && !error && <p className="sr" role="status">Calcul de l'aperçu…</p>}
        <div aria-busy={isPlaceholderData || undefined}>
          {simples.length > 0 && <Champs d={d} valeurs={valeurs} />}
          {(d.rangees ?? []).map((r: any) => <Rangees key={r.prefixe} d={d} r={r} valeurs={valeurs} />)}
        </div>
        {d.specimens && <p className="aide">Les signatures viennent du registre des spécimens : {d.specimens.label}.</p>}
      </Partie>
      {a?.choisi && <Partie id="approbation" titre="Approbation"><Approbation d={d} a={a} choix={choix} /></Partie>}
      <Partie id="production" titre="Document définitif" compte={d.productions.length} estVide={!d.productions.length} vide={produisible ? 'À aucune transition : il s\'obtient seulement à la demande.' : 'À aucune transition. Il faut un cycle de vie, et un attribut de type fichier pour le recevoir.'} ajouter={produisible ? { libelle: 'Produire à une transition', faire: produire } : undefined}>
        {d.productions.length > 0 && <Production d={d} />}
        {produisible && d.productions.length > 0 && !fermee && <LigneAjouter faire={produire}>Produire à une autre transition…</LigneAjouter>}
      </Partie>
    </>
  );
}

const supprimer = (d: TypeFiche, element: Element): Action => ({ libelle: 'Supprimer…', icone: 'corbeille', danger: true, faire: () => void confirmer({ titre: `Supprimer le document « ${d.label} » ?`, element, op: { op: 'supprimerDocument', module: d.module, document: d.nom }, vers: vers(d.module) }) });

export function FicheDocument({ element }: { element: Element }) {
  const requete = useFiche(element);
  const module = useLibelleModule();
  const assistant = useActionAssistant();
  return (
    <SelonFiche requete={requete} retour="#/modele/documents">{(d) => {
      const op = (cle: string) => (v: unknown) => ({ op: 'modifierDocument', module: d.module, document: d.nom, changements: { [cle]: v } });
      const usages = d.utilisePar ?? [];
      const g = d.gabarit;
      return (
        <Fiche large element={element} nom={d.label!} sorte={`Document · ${module(d.module)}`} liste={{ href: vers(d.module), libelle: 'Documents' }}
          actions={[assistant(element, `Document ${d.label}`), g?.nom && { libelle: 'Remplacer le gabarit…', icone: 'documents', faire: () => fenetre.poser({ sorte: 'gabarit', module: d.module!, nom: g.nom, citee: `« ${d.label} »` }) }, supprimer(d, element)]}
          titre={<Propriete seul type="titre" label="Nom du document" valeur={d.label} requis op={op('label')} />}
          phrase={<><Propriete seul type="zone" label="Description" valeur={d.definition?.description} invite="Dire à quoi sert ce document" op={op('description')} />{d.entite && <p>Rempli depuis <LienElement element={{ sorte: 'entite', module: d.entite.module, nom: d.entite.nom }}>{d.entite.label}</LienElement>.</p>}</>}>
          <Contenu key={`${d.module}:${d.nom}`} d={d} />
          <Partie id="qui" titre="Qui l'obtient à la demande" compte={d.roles.filter((r: any) => r.autorise).length}><QuiLObtient d={d} /></Partie>
          <Partie id="utilise" titre="Utilisé par" compte={usages.length} estVide={!usages.length} vide="Rien dans le modèle ne s'en sert encore."><UtilisePar lignes={usages} module={d.module} sujet={{ sorte: 'Document', titre: d.label! }} /></Partie>
          <Partie id="reglages" titre="Réglages"><Ligne label="Gabarit"><p>{sansDossier(g?.nom)}{g?.pages ? `, ${pluriel(g.pages, 'page')}` : ''}</p></Ligne><Ligne label="Nom technique"><p><code>{d.nom}</code></p></Ligne></Partie>
        </Fiche>
      );
    }}</SelonFiche>
  );
}

export function PanneauDocument({ element }: { element: Element }) {
  const requete = useFiche(element);
  return (
    <SelonFiche requete={requete}>{(d) => (
      <Panneau sorte="Document" titre={d.label!} element={element} actions={[supprimer(d, element)]}>
        {d.description && <p>{d.description}</p>}
        <Oublis d={d} />
        <Ligne label="Rempli depuis"><p>{d.entite?.label ?? '—'}</p></Ligne>
        <Ligne label="Champs"><p>{pluriel(champsSimples(d).length, 'champ')} dans le gabarit</p></Ligne>
        {d.productions.length > 0 && <Ligne label="Produit à"><p>{d.productions.map((p: any) => p.label).join(', ')}</p></Ligne>}
        <QuiLObtient d={d} />
      </Panneau>
    )}</SelonFiche>
  );
}

export function DocumentsDuModule({ element, documents, active }: { element: Element; documents: { nom: string; label: string }[]; active: ReactNode }) {
  const requete = useFiche(element);
  const module = element.module!;
  return (
    <SelonFiche requete={requete} retour="#/modele/documents">{(f) => {
      const libres = (f.gabarits ?? []).filter((g: any) => !g.cite);
      return (
        <Fiche element={element} nom={f.label!} sorte="Documents du module" titre={f.label} liste={{ href: '#/modele/documents', libelle: 'Documents' }}>
          {active}
          <Partie id="liste" titre="Documents" compte={documents.length} estVide={!documents.length} vide="Aucun : un document est un PDF rempli depuis un objet, comme un bon de sortie." ajouter={{ libelle: 'Ajouter un document', faire: () => fenetre.poser({ sorte: 'creer', module }) }}>
            {documents.length > 0 && <ul className="lignes">{documents.map((x) => <li key={x.nom}><LienElement element={{ sorte: 'document', module, nom: x.nom }}>{x.label}</LienElement></li>)}</ul>}
          </Partie>
          {libres.length > 0 && <Partie id="gabarits" titre="Gabarits inutilisés" compte={libres.length}><ul className="lignes">{libres.map((g: any) => <li key={g.nom}>{sansDossier(g.nom)}</li>)}</ul></Partie>}
        </Fiche>
      );
    }}</SelonFiche>
  );
}
