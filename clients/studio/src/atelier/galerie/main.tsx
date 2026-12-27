// Galerie du système « Atelier », en développement seulement (npm run dev, puis /galerie.html) : chaque composant dans ses
// états, et les quatre gabarits avec des données fictives. Elle sert aux contrôles d'accessibilité et aux captures.
import '../../styles';
import { QueryClientProvider } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { I18nProvider } from 'react-aria-components';
import { clientRequetes, useFiche } from '../../api/requetes';
import type { Element } from '../../api/types';
import { Cadre } from '../../cadre/Cadre';
import { inscrirePanneau, Panneau } from '../../cadre/Panneau';
import { ouvrirPanneau, useRoute } from '../../cadre/route';
import { Decision, Fiche, ListeEtFiche, Page, PageSchema, Partie, SelonFiche } from '../../gabarits';
import { Schema, useVueSchema } from '../../schema';
import { Alerte, Bouton, BoutonIcone, Ligne, LigneAjouter, Marque, MenuActions, Replie, Segmente, Silhouette, Tableau, Vide } from '../base';
import { Case, ChampChoix, ChampEtiquettes, ChampTexte, ChoixPhrases, Interrupteur } from '../champs';
import { confirmer, Formulaire, Propriete } from '../saisie';
import { ATTRIBUTS, DEMANDE, ETATS, INDEX, installer, LIENS, NOEUDS, TRANSITIONS } from './donnees';

installer();

const ROLES = ['Demandeur', 'Chef de service', 'Service achats', 'Directeur', 'Contrôleur'].map((l) => ({ valeur: l, libelle: l }));
const TYPES = ['Texte', 'Texte long', 'Nombre entier', 'Montant', 'Date', 'Date et heure', 'Oui ou non'].map((l) => ({ valeur: l, libelle: l }));
const LONGUE = Array.from({ length: 26 }, (_, i) => ({ valeur: i, libelle: `Règle ${i + 1}`, detail: i % 2 ? 'condition' : 'calcul' }));
const supprimer = () => void confirmer({ titre: 'Supprimer l\'objet « Demande d\'achat » ?', element: DEMANDE, op: { op: 'supprimerEntite', module: 'achats', entite: 'Demande' } });

const Bloc = ({ titre, children }: { titre: string; children: ReactNode }) => <section style={{ display: 'grid', gap: 12 }}><h2>{titre}</h2>{children}</section>;

function Composants() {
  const [vue, setVue] = useState<'schema' | 'liste'>('schema');
  const [choix, setChoix] = useState<string | null>('Montant');
  const [regle, setRegle] = useState<number | null>(3);
  const [roles, setRoles] = useState<string[]>(['Demandeur', 'Chef de service']);
  const [oui, setOui] = useState(true);
  const [lien, setLien] = useState<'un' | 'plusieurs' | 'contient'>('un');
  return (
    <Page titre="Galerie Atelier" phrase="Les composants du studio, dans leurs états. Les données sont fictives." principale={<Bouton variante="principal" icone="plus">Action principale</Bouton>} actions={[{ libelle: 'Demander à l\'assistant', icone: 'assistant' }, { libelle: 'Renommer', icone: 'crayon' }, { libelle: 'Supprimer', icone: 'corbeille', danger: true, faire: supprimer }]}>
      <Bloc titre="Boutons"><div className="gestes"><Bouton variante="principal">Principal</Bouton><Bouton variante="accent">Accent</Bouton><Bouton icone="jouer">Simple</Bouton><Bouton variante="nu">Nu</Bouton><Bouton variante="danger" icone="corbeille" onPress={supprimer}>Supprimer…</Bouton><Bouton isDisabled>Inactif</Bouton><Bouton empeche="Un brouillon est ouvert par une autre personne">Empêché, avec sa raison</Bouton><Bouton petit>Petit</Bouton><BoutonIcone nom="Ajouter" icone="plus" /><MenuActions sujet="Demande" actions={[{ libelle: 'Renommer', icone: 'crayon' }]} /></div>
        <Segmente label="Présentation" valeur={vue} changer={setVue} options={[{ valeur: 'schema', libelle: 'Schéma', icone: 'schema' }, { valeur: 'liste', libelle: 'Liste', icone: 'liste' }]} /></Bloc>
      <Bloc titre="Marques et messages"><div className="gestes"><Marque>Neutre</Marque><Marque ton="accent">À relire</Marque><Marque ton="ajoute">Ajouté</Marque><Marque ton="modifie">Modifié</Marque><Marque ton="retire">Retiré</Marque><Marque ton="hypothese">Hypothèse</Marque></div>
        <Alerte titre="L'assistant prépare des changements" actions={<Bouton>Arrêter</Bouton>}><p>Vos saisies reprendront à la fin.</p></Alerte>
        <Alerte ton="attention" titre="Cette proposition a vieilli"><p>Le projet a changé depuis. Recalculez-la pour relire ce qui change.</p></Alerte>
        <Alerte ton="erreur" titre="La publication n'a pas abouti"><p>Rien n'a été publié. Corrigez les deux anomalies, puis recommencez.</p></Alerte>
        <Alerte ton="succes" titre="Version publiée" fermer={() => {}} />
        <Vide titre="Aucun document pour l'instant" action={<Bouton icone="plus">Ajouter un document</Bouton>}><p>Un document remplit un gabarit PDF avec les données d'une demande. Par exemple, un bon de sortie signé à la clôture.</p></Vide>
        <Silhouette lignes={3} /></Bloc>
      <Bloc titre="Champs d'un formulaire"><ChampTexte label="Nom" valeur="Demande d'achat" requis aide="Le nom que les utilisateurs liront." /><ChampTexte label="Description" type="zone" valeur="" invite="Ce que l'objet représente" /><ChampTexte label="Seuil" type="nombre" valeur="abc" erreur="Saisissez un nombre." /><ChampTexte label="À partir du" type="date" valeur="2027-01-04" />
        <ChampChoix label="Type" valeur={choix} options={TYPES} changer={setChoix} /><ChampChoix label="Règle (longue liste)" valeur={regle} options={LONGUE} changer={setRegle} vide="Aucune" aide="On y cherche en tapant." />
        <ChampEtiquettes label="Rôles qui peuvent valider" valeurs={roles} options={ROLES} changer={setRoles} ajouter="Ajouter un rôle…" /><Interrupteur label="Garder l'historique" valeur={oui} changer={setOui} /><Case label="Obligatoire" valeur={oui} changer={setOui} />
        <ChoixPhrases label="Quel est le lien ?" valeur={lien} changer={setLien} options={[{ valeur: 'un', phrase: <>Une demande concerne <strong>un</strong> fournisseur</>, aide: 'Un fournisseur sert à plusieurs demandes.' }, { valeur: 'plusieurs', phrase: <>Une demande concerne <strong>plusieurs</strong> fournisseurs</> }, { valeur: 'contient', phrase: 'Une demande contient des fournisseurs', empeche: 'Possible dans un même module seulement.' }]} /></Bloc>
      <Bloc titre="Réglages rares"><Replie titre="Autres réglages" modifies={['historique', 'cloisonnement']}><Ligne label="Historique"><p>Activé</p></Ligne></Replie></Bloc>
    </Page>
  );
}

function ExempleFiche() {
  const r = useRoute();
  const requete = useFiche(DEMANDE);
  const { vue, choix } = useVueSchema('galerie');
  const [ajoute, setAjoute] = useState(false);
  const actif = r.panneau?.nom ?? null;
  const ouvrir = (nom: string) => ouvrirPanneau({ sorte: 'membre', module: 'achats', entite: 'Demande', nom });
  return (
    <ListeEtFiche titre="Objets gérés" actif={r.element} ajouter={{ libelle: 'Créer un objet', faire: () => setAjoute(true) }} vide={null}
      groupes={INDEX.modules.map((m) => ({ cle: m.nom, titre: m.label, lignes: (m.entites ?? []).map((e) => ({ element: { sorte: 'entite', module: m.nom, nom: e.nom }, titre: e.label })) }))}>
      {!r.element ? <Vide titre="Choisissez un objet" /> : (
        <SelonFiche requete={requete}>{(f) => (
          <Fiche element={DEMANDE} sorte="Objet" nom={f.label!} etat={<Marque ton="modifie">Modifié dans ce brouillon</Marque>} liste={{ href: '#/modele/objets', libelle: 'Objets gérés' }}
            titre={<Propriete seul type="titre" label="Nom de l'objet" valeur={f.label} requis op={(label) => ({ op: 'modifierEntite', changements: { label } })} />}
            phrase={<Propriete seul type="zone" label="Description" valeur={f.description} invite="Dire ce que cet objet représente" op={(description) => ({ op: 'modifierEntite', changements: { description } })} />}
            principale={<Bouton icone="jouer">Voir à l'essai</Bouton>} actions={[{ libelle: 'Demander à l\'assistant', icone: 'assistant' }, { libelle: 'Supprimer', icone: 'corbeille', danger: true, faire: supprimer }]}>
            <Partie id="attributs" titre="Attributs" compte={ATTRIBUTS.length} outils={choix} ajouter={{ libelle: 'Ajouter un attribut', faire: () => setAjoute(true) }}>
              {vue === 'schema' ? <Schema nom="Demande d'achat" cle="galerie" noeuds={NOEUDS} liens={LIENS} actif={actif} ouvrirNoeud={() => {}} ouvrirLigne={(_, l) => ouvrir(l)} relier={() => {}} poser={() => setAjoute(true)} legende={<span>Bloc estompé : un autre module</span>} />
                : <Tableau legende="Attributs de Demande d'achat" origine="attribut" lignes={ATTRIBUTS} cle={(a) => a.nom} actif={actif} ouvrir={(a) => ouvrir(a.nom)} pied={<LigneAjouter faire={() => setAjoute(true)}>Ajouter un attribut…</LigneAjouter>}
                  colonnes={[{ cle: 'nom', titre: 'Attribut', cellule: (a) => a.label }, { cle: 'type', titre: 'Type', cellule: (a) => a.type }, { cle: 'req', titre: 'Obligatoire', cellule: (a) => (a.obligatoire ? 'Oui' : '') }]} />}
              {ajoute && <Formulaire titre="Nouvel attribut" sujet="Nouvel attribut" element={DEMANDE} depart={{ label: '', type: 'Texte' }} fermer={() => setAjoute(false)} controler={(v) => ({ label: v.label ? null : 'Donnez un nom à cet attribut.' })} op={() => ({ op: 'ajouterAttribut' })} enchainer="Ajouter et continuer">
                {({ v, poser, erreurs }) => <><ChampTexte label="Nom" requis valeur={v.label} erreur={erreurs.label} changer={(label) => poser({ label })} /><ChampChoix label="Type" valeur={v.type} options={TYPES} changer={(type) => poser({ type })} /></>}
              </Formulaire>}
            </Partie>
            <Partie id="regles" titre="Règles" compte={1}><p>Le motif du refus est obligatoire quand la demande est refusée.</p></Partie>
            <Partie id="droits" titre="Qui y a droit" compte={3}><p>Demandeur écrit ; chef de service et service achats lisent.</p></Partie>
            <Partie id="utilise" titre="Utilisé par" estVide vide="Aucun écran ni règle ne s'en sert encore." />
            <Partie id="reglages" titre="Réglages"><Replie titre="Comportements" modifies={f.audit ? ['trace des modifications'] : []}><Propriete label="Garder la trace des modifications" type="bascule" valeur={f.audit} op={(audit) => ({ op: 'modifierEntite', changements: { audit } })} /><Propriete label="Ce qui la désigne" type="choix" valeur={f.affichage} options={ATTRIBUTS.map((a) => ({ valeur: a.nom, libelle: a.label }))} op={(affichage) => ({ op: 'modifierEntite', changements: { affichage } })} /></Replie></Partie>
          </Fiche>)}</SelonFiche>
      )}
    </ListeEtFiche>
  );
}

function PanneauAttribut({ element }: { element: Element }) {
  const a = ATTRIBUTS.find((x) => x.nom === element.nom);
  return (
    <Panneau sorte="Attribut de Demande d'achat" titre={a?.label ?? element.nom!} element={element} actions={[{ libelle: 'Renommer', icone: 'crayon' }, { libelle: 'Supprimer', icone: 'corbeille', danger: true, faire: supprimer }]}>
      <div><Propriete label="Libellé" valeur={a?.label} requis op={() => ({ op: 'modifierAttribut' })} /><Propriete label="Type" type="choix" valeur={a?.type} options={TYPES} op={() => ({ op: 'modifierAttribut' })} /><Propriete label="Obligatoire" type="bascule" valeur={a?.obligatoire} op={() => ({ op: 'modifierAttribut' })} /></div>
      <Replie titre="Autres réglages" modifies={['longueur maximale']}><Propriete label="Longueur maximale" type="nombre" valeur={200} op={() => ({ op: 'modifierAttribut' })} /></Replie>
      <p><button type="button" className="bouton est-nu" onClick={() => ouvrirPanneau({ sorte: 'entite', module: 'achats', nom: 'Fournisseur' })}>Voir Fournisseur</button></p>
    </Panneau>
  );
}
inscrirePanneau('membre', PanneauAttribut);
inscrirePanneau('entite', ({ element }) => <Panneau sorte="Objet" titre={element.nom!} element={element}><p>Trois attributs, une relation.</p></Panneau>);

const ExempleDecision = () => (
  <Decision titre="Relire le brouillon" etat={<>Brouillon <Marque ton="accent">3 étapes</Marque></>} phrase="Ce qui changera dans le projet une fois publié." actions={[{ libelle: 'Exporter la relecture', icone: 'documents' }]}
    changements={<Tableau legende="Changements" lignes={ATTRIBUTS} cle={(a) => a.nom} colonnes={[{ cle: 'n', titre: 'Changement', cellule: (a) => `Attribut « ${a.label} » ajouté` }, { cle: 'm', titre: 'Sorte', cellule: () => <Marque ton="ajoute">Ajouté</Marque> }]} />}
    effet={<><h2>Sur le cycle de vie</h2><Schema nom="Cycle d'une demande" cle="galerie-decision" noeuds={ETATS} liens={TRANSITIONS} hauteur={320} /></>}
    compte="2 changements sur 3 décidés" decision={<><Bouton>Refuser…</Bouton><Bouton variante="principal">Garder ces changements</Bouton></>} />
);

const ExempleSchema = () => <PageSchema titre="Cycle d'une demande" phrase="Le parcours, de la saisie à la commande."><Schema nom="Cycle d'une demande" cle="galerie-cycle" noeuds={ETATS} liens={TRANSITIONS} relier={() => {}} poser={() => {}} ouvrirNoeud={() => {}} ouvrirLien={() => {}} legende={<span>Double contour : état final</span>} /></PageSchema>;

function Galerie() {
  const r = useRoute();
  return <Cadre>{r.vue === 'objets' ? <ExempleFiche /> : r.vue === 'relecture' ? <ExempleDecision /> : r.vue === 'cycles' ? <ExempleSchema /> : <Composants />}</Cadre>;
}
createRoot(document.getElementById('studio')!).render(<I18nProvider locale="fr-FR"><QueryClientProvider client={clientRequetes}><Galerie /></QueryClientProvider></I18nProvider>);
