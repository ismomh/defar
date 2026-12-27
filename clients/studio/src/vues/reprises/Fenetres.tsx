// Ajouter une reprise, déposer un fichier d'essai fictif, lier une colonne, fixer une valeur, changer le nom technique.
import { useState } from 'react';
import { adresseDe } from '../../../../../src/studio/adresses.js';
import { useFiche, useIndex } from '../../api/requetes';
import type { Element, Fiche } from '../../api/types';
import { Bouton } from '../../atelier/base';
import { ChampChoix, ChampTexte, lireTexte } from '../../atelier/champs';
import { confirmer, Fenetre, Formulaire, useLecture, useSaisie } from '../../atelier/saisie';
import { SelonFiche } from '../../gabarits';
import { useMagasin } from '../../magasin';
import { NonActivee } from '../../metier/Capacite';
import { ChampFichier, type Depot } from '../../metier/Depot';
import { nomEnTirets } from '../../metier/noms';
import { changerColonne, ENCODAGES, estNombre, fixerValeur, membresAFixer, membresRemplissables, SEPARATEURS } from '../../metier/reprises';
import { fenetre, fermerFenetre } from './commun';

const requis = (v: unknown) => (v !== null && String(v ?? '').trim() ? null : 'Ce champ est obligatoire.');
const elementDe = (d: Fiche): Element => ({ sorte: 'reprise', module: d.module, nom: d.nom });

type Saisie = { label: string; entite: string | null; encodage: string; separateur: string };
function Creer({ module }: { module: string }) {
  const { data: index } = useIndex();
  const m = index?.modules.find((x) => x.nom === module);
  const objets = m?.entites ?? [];
  const nom = (v: Saisie) => nomEnTirets(v.label, (m?.reprises ?? []).map((r) => r.nom));
  const requete = useFiche({ sorte: 'module', module });
  return (
    <SelonFiche frais requete={requete}>{() => (
      <Formulaire<Saisie> sujet="Nouvelle reprise" element={{ sorte: 'module', module }} bouton="Ajouter la reprise" fermer={fermerFenetre} depart={{ label: '', entite: objets.length === 1 ? objets[0]!.nom : null, encodage: 'utf-8', separateur: ';' }}
        controler={(v) => ({ label: requis(v.label), entite: requis(v.entite) })}
        op={(v) => ({ op: 'ajouterReprise', module, reprise: nom(v), label: v.label.trim(), entite: v.entite, source: { format: 'csv', encoding: v.encodage, separator: v.separateur } })}
        ouvrir={(v) => ({ sorte: 'reprise', module, nom: nom(v) })}>
        {({ v, poser, erreurs }) => <>
          <ChampTexte label="Nom" requis valeur={v.label} erreur={erreurs.label} invite="Demandes de l'ancien registre" changer={(label) => poser({ label })} />
          <ChampChoix label="Objet qu'elle remplit" requis valeur={v.entite} erreur={erreurs.entite} options={objets.map((e) => ({ valeur: e.nom, libelle: e.label }))} changer={(entite) => poser({ entite })} />
          <div className="champs-cote"><ChampChoix label="Encodage du fichier" valeur={v.encodage} options={ENCODAGES} changer={(encodage) => poser({ encodage })} /><ChampChoix label="Séparateur" valeur={v.separateur} options={SEPARATEURS} changer={(separateur) => poser({ separateur })} /></div>
        </>}
      </Formulaire>
    )}</SelonFiche>
  );
}

function Deposer({ module }: { module: string }) {
  const [depot, setDepot] = useState<Depot | null>(null);
  const requete = useFiche({ sorte: 'module', module });
  const { occupe, saisir } = useSaisie({ sorte: 'module', module });
  const fermee = useLecture();
  const envoyer = async () => { if (depot && await saisir({ op: 'deposerFichierDImport', module, depot: depot.depot, nom: depot.nom })) fermerFenetre(); };
  return (
    <SelonFiche frais requete={requete}>{() => (
      <form className="formulaire" noValidate onSubmit={(e) => { e.preventDefault(); void envoyer(); }}>
        <p><strong>Fichiers fictifs seulement : le vrai fichier n'entre jamais dans le studio.</strong> Prenez les mêmes colonnes que l'ancien outil, avec des valeurs inventées.</p>
        <ChampFichier label="Fichier d'essai" aide="Un fichier CSV, 2 000 lignes au plus." sorte="fichier-d-import" module={module} accept="text/csv,.csv" changer={setDepot} />
        <div className="gestes"><Bouton type="submit" variante="principal" empeche={fermee ?? (depot ? null : 'Choisissez d\'abord un fichier.')} isPending={occupe}>Déposer</Bouton><Bouton variante="nu" onPress={fermerFenetre}>Annuler</Bouton></div>
      </form>
    )}</SelonFiche>
  );
}

function Lier({ d }: { d: Fiche }) {
  return (
    <Formulaire<{ colonne: string; membre: string | null }> sujet="Lier une colonne" element={elementDe(d)} bouton="Lier" fermer={fermerFenetre} depart={{ colonne: '', membre: null }} controler={(v) => ({ colonne: requis(v.colonne), membre: requis(v.membre) })} op={(v) => changerColonne(d, v.colonne.trim(), v.membre)}>
      {({ v, poser, erreurs }) => <>
        <ChampTexte label="Titre de la colonne" requis valeur={v.colonne} erreur={erreurs.colonne} aide="Tel qu'il est écrit dans le fichier." changer={(colonne) => poser({ colonne })} />
        <ChampChoix label="Remplit" requis valeur={v.membre} erreur={erreurs.membre} options={membresRemplissables(d)} changer={(membre) => poser({ membre })} />
      </>}
    </Formulaire>
  );
}

function Fixer({ d, membre }: { d: Fiche; membre: string | null }) {
  const possibles = membresAFixer(d);
  const type = (nom: string | null) => possibles.find((m) => m.nom === nom);
  const lire = (v: { membre: string | null; valeur: any }) => { const m = type(v.membre); return !m || m.valeurs || m.type === 'boolean' ? { valeur: v.valeur, erreur: v.valeur === null || v.valeur === '' ? 'Ce champ est obligatoire.' : undefined } : lireTexte(String(v.valeur ?? ''), { type: estNombre(m.type) ? 'nombre' : m.type === 'date' ? 'date' : 'texte', requis: true }); };
  return (
    <Formulaire<{ membre: string | null; valeur: any }> sujet="Fixer une valeur" element={elementDe(d)} bouton="Fixer" fermer={fermerFenetre} depart={{ membre, valeur: '' }} controler={(v) => ({ membre: requis(v.membre), valeur: lire(v).erreur })} op={(v) => fixerValeur(d, v.membre, lire(v).valeur)}>
      {({ v, poser, erreurs }) => {
        const m = type(v.membre);
        const choix = m?.valeurs ? m.valeurs.map((x: any) => ({ valeur: x.code, libelle: x.label })) : m?.type === 'boolean' ? [{ valeur: true, libelle: 'Oui' }, { valeur: false, libelle: 'Non' }] : null;
        return <>
          <ChampChoix label="Champ" requis valeur={v.membre} erreur={erreurs.membre} options={possibles.map((x) => ({ valeur: x.nom, libelle: x.label }))} changer={(x) => poser({ membre: x, valeur: '' })} />
          {choix ? <ChampChoix key={v.membre} label="Valeur" requis valeur={v.valeur} erreur={erreurs.valeur} options={choix} changer={(valeur) => poser({ valeur })} aide="Toutes les lignes la reçoivent." />
            : <ChampTexte key={v.membre} label="Valeur" requis type={m?.type === 'date' ? 'date' : 'texte'} valeur={v.valeur} erreur={erreurs.valeur} changer={(valeur) => poser({ valeur })} aide="Toutes les lignes la reçoivent." />}
        </>;
      }}
    </Formulaire>
  );
}

const MOTIF = { requis: true, motif: '^[a-z][a-z0-9]*(-[a-z0-9]+)*$', messageMotif: 'En minuscules, mots séparés par des tirets, sans accent (ex. demandes).' };
function Renommer({ reprise, libelle }: { reprise: Element; libelle: string }) {
  const [nom, setNom] = useState(reprise.nom!);
  const [erreur, setErreur] = useState<string | null>(null);
  const voir = () => {
    const lu = nom.trim() === reprise.nom ? { erreur: 'Donnez un autre nom.' } : lireTexte(nom, MOTIF);
    setErreur(lu.erreur ?? null);
    if (lu.erreur) return;
    fermerFenetre();
    void confirmer({ titre: `Renommer « ${libelle} » en ${lu.valeur} ?`, verbe: 'Renommer', danger: false, element: reprise, op: { op: 'renommer', module: reprise.module, genre: 'reprise', ancien: reprise.nom, nouveau: lu.valeur }, vers: adresseDe({ ...reprise, nom: lu.valeur })! });
  };
  return (
    <form className="formulaire" noValidate onSubmit={(e) => { e.preventDefault(); voir(); }}>
      <ChampTexte focus label="Nom technique" requis valeur={nom} erreur={erreur} changer={setNom} aide="Il change partout où la reprise est citée : rôles, scénarios." />
      <div className="gestes"><Bouton type="submit" variante="principal">Voir ce qui change</Bouton><Bouton variante="nu" onPress={fermerFenetre}>Annuler</Bouton></div>
    </form>
  );
}

export const ReprisesNonActivees = ({ module }: { module: string }) => <NonActivee module={module} op={{ op: 'activerCapacite', capacite: 'import' }} titre="La reprise de données n'est pas activée" texte="L'activer permet de remplir un objet depuis un fichier de l'ancien outil, une fois, au démarrage. Rien ne change tant qu'aucune reprise n'est ajoutée." />;

const TITRES = { creer: 'Ajouter une reprise', fichier: 'Déposer un fichier d\'essai fictif', lier: 'Lier une colonne', fixer: 'Fixer une valeur', renommer: 'Changer le nom technique' };
export function Fenetres({ active }: { active: boolean }) {
  const o = useMagasin(fenetre);
  if (!o) return null;
  return (
    <Fenetre titre={TITRES[o.sorte]} fermer={fermerFenetre}>
      {o.sorte === 'lier' ? <Lier d={o.reprise} /> : o.sorte === 'fixer' ? <Fixer d={o.reprise} membre={o.membre} /> : o.sorte === 'renommer' ? <Renommer reprise={o.reprise} libelle={o.libelle} />
        : !active ? <ReprisesNonActivees module={o.module} /> : o.sorte === 'fichier' ? <Deposer module={o.module} /> : <Creer module={o.module} />}
    </Fenetre>
  );
}
