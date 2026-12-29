// Gestes du schéma des objets (docs/design/maquettes/UX-G) : créer un objet lié, écrire un attribut dans un bloc,
// renommer, rebrancher, supprimer. Chacun écrit les opérations de la fiche, et reste possible depuis la liste.
import { useMemo, useRef, useState, type FormEvent } from 'react';
import { adresseDe } from '../../../../../src/studio/adresses.js';
import { clientRequetes, ficheConnue, requeteFiche, useFiche } from '../../api/requetes';
import type { Element, Fiche, Operation } from '../../api/types';
import { Bouton, Silhouette } from '../../atelier/base';
import { ChampTexte, ChoixPhrases } from '../../atelier/champs';
import { confirmer, Formulaire, useLecture, useSaisie } from '../../atelier/saisie';
import { adresseDePage, aller, ouvrirPanneau, route } from '../../cadre/route';
import { useMagasin } from '../../magasin';
import { auPluriel, nomDeChamp, nomDObjet } from '../../metier/noms';
import { optionsDeType, PhraseDuSens, type Sens } from '../../metier/objets';
import type { CarteSchema, GestesSchema } from '../../schema';
import { elementObjet, fenetre, fermerFenetre, nomsPris, type FenetreObjets, type SchemaObjets } from './commun';
import { adresseGenerer } from './Invitation';
import { CreerObjet, definirObjet, operationsDeRelation, Relier } from './Formulaires';

const requis = (v: string) => (v.trim() ? null : 'Ce champ est obligatoire.');
export const elementDe = (id: string): Element => { const i = id.indexOf(':'); return { sorte: 'entite', module: id.slice(0, i), nom: id.slice(i + 1) }; };
const montrer = (e: Element) => requestAnimationFrame(() => ouvrirPanneau(e));

// ---- Cartes -------------------------------------------------------------------------------------------------------

/** Objet lié à un autre : son nom et la phrase qui les relie. Un objet du module déjà connu est seulement relié. */
function ObjetLie({ depuis, d }: { depuis: Element; d: SchemaObjets }) {
  const { data } = useFiche(depuis);
  return data ? <FormulaireObjetLie f={data} depuis={depuis} d={d} /> : <Silhouette lignes={3} annonce="Lecture de l'objet…" />;
}
function FormulaireObjetLie({ f, depuis, d }: { f: Fiche; depuis: Element; d: SchemaObjets }) {
  const suite = useRef('');
  const module = f.module!;
  const locaux = d.noeuds.filter((n) => !n.voisin);
  const connu = (nom: string) => locaux.find((n) => n.label.trim().toLocaleLowerCase('fr') === nom.trim().toLocaleLowerCase('fr'));
  const moi = { label: f.label!, pluriel: f.definition?.label?.plural };
  type V = { nom: string; sens: Sens };
  return (
    <Formulaire<V> sujet="Nouvel objet" element={{ sorte: 'module', module }} depart={{ nom: '', sens: 'un' }} bouton="Créer et relier" fermer={fermerFenetre} controler={(v) => ({ nom: requis(v.nom) })}
      op={(v) => {
        const la = connu(v.nom);
        const cible = la ? { nom: la.nom, label: la.label, pluriel: la.pluriel } : { nom: nomDObjet(v.nom, locaux.map((n) => n.nom)), label: v.nom.trim(), pluriel: auPluriel(v.nom) };
        suite.current = cible.nom;
        const source = ficheConnue(depuis) ?? f;
        return { operations: [
          ...(la ? [] : [{ op: 'ajouterEntite', module, entite: cible.nom, definition: definirObjet(cible.label, cible.pluriel, 'Libellé') }]),
          ...operationsDeRelation(source, { ...cible, module }, { sens: v.sens, label: '', requis: false }),
        ] as Operation[] };
      }}
      apres={() => montrer({ sorte: 'entite', module, nom: suite.current })}>
      {({ v, poser, erreurs }) => {
        const la = connu(v.nom);
        const autre = { label: v.nom.trim() || 'nouvel objet', pluriel: la?.pluriel ?? (v.nom.trim() ? auPluriel(v.nom) : 'nouveaux objets') };
        return (
          <>
            <ChampTexte label="Nom de l'objet" requis valeur={v.nom} erreur={erreurs.nom} invite="Contrat" changer={(nom) => poser({ nom })} aide={la ? 'Cet objet existe déjà : il sera seulement relié.' : undefined} />
            <ChoixPhrases label="Ce qui les relie" valeur={v.sens} changer={(sens) => poser({ sens })} options={(['un', 'plusieurs', 'contient', 'seul'] as Sens[]).map((s) => ({ valeur: s, phrase: <PhraseDuSens s={s} a={moi} b={autre} /> }))} />
          </>
        );
      }}
    </Formulaire>
  );
}

function NommerRelation({ element }: { element: Element }) {
  const source = { sorte: 'entite', module: element.module, nom: element.entite };
  const { data: f } = useFiche(source);
  if (!f) return <Silhouette lignes={2} annonce="Lecture de la relation…" />;
  return (
    <Formulaire sujet="Nom de la relation" element={source} depart={{ label: String(f.relations?.find((r: any) => r.nom === element.nom)?.label ?? element.nom) }} bouton="Renommer" fermer={fermerFenetre} controler={(v) => ({ label: requis(v.label) })}
      op={(v) => ({ op: 'modifierRelation', module: element.module, entite: element.entite, relation: element.nom, changements: { label: v.label.trim() } })}>
      {({ v, poser, erreurs }) => <ChampTexte label="Nom de la relation" requis valeur={v.label} erreur={erreurs.label} changer={(label) => poser({ label })} />}
    </Formulaire>
  );
}

function carteDesObjets(d: SchemaObjets, o: FenetreObjets | null): CarteSchema | null {
  if (!o || !('carte' in o) || !o.carte) return null;
  const commun = { fermer: fermerFenetre, ...(typeof o.carte === 'string' ? { pres: o.carte } : {}) };
  if (o.sorte === 'lie') return { ...commun, titre: `Lié à « ${d.noeuds.find((n) => n.module === o.source.module && n.nom === o.source.nom)?.label ?? o.source.nom} »`, contenu: <ObjetLie depuis={o.source} d={d} /> };
  if (o.sorte === 'objet') return { ...commun, titre: 'Nouvel objet', contenu: <CreerObjet module={o.module} dansLeSchema /> };
  if (o.sorte === 'nommer') return { ...commun, titre: 'Renommer la relation', contenu: <NommerRelation element={o.element} /> };
  return o.sorte === 'relation' ? { ...commun, titre: 'Relier deux objets', contenu: <Relier source={o.source} cible={o.cible} /> } : null;
}

/** Module sans objet : un nom suffit pour commencer. */
export function PremierObjet({ module }: { module: string }) {
  const [nom, setNom] = useState('');
  const [erreur, setErreur] = useState<string | null>(null);
  const { occupe, saisir } = useSaisie({ sorte: 'module', module });
  const creer = async (e: FormEvent) => {
    e.preventDefault();
    const faute = requis(nom);
    setErreur(faute);
    if (faute || occupe) return;
    const entite = nomDObjet(nom);
    if (await saisir({ op: 'ajouterEntite', module, entite, definition: definirObjet(nom.trim(), auPluriel(nom), 'Libellé') })) montrer({ sorte: 'entite', module, nom: entite });
  };
  return (
    <form className="amorce" aria-label="Premier objet" noValidate onSubmit={(e) => void creer(e)}>
      <h2>Quel est votre premier objet ?</h2>
      <p className="aide">Ce que l'application gère : une demande, un contrat, un équipement. Vous le compléterez dans le schéma.</p>
      <ChampTexte label="Nom" requis valeur={nom} erreur={erreur} invite="Demande d'achat" changer={(v) => { setNom(v); setErreur(null); }} />
      <div className="gestes"><Bouton type="submit" variante="principal" isPending={occupe}>Créer l'objet</Bouton></div>
    </form>
  );
}

// ---- Gestes -------------------------------------------------------------------------------------------------------

const RAPPEL: [string, string][] = [
  ['Double-clic dans le vide', 'crée un objet'],
  ['+ d\'un objet', 'crée un objet lié'],
  ['Clic droit', 'montre tous les gestes'],
  ['Tirer le rond d\'un objet', 'le relie à un autre, ou à un nouveau'],
  ['Tirer la pointe d\'un trait choisi', 'le mène à un autre objet'],
  ['Double-clic sur un titre, ou F2', 'renomme l\'objet'],
  ['A', 'ajoute un attribut'],
  ['L', 'crée un objet lié'],
  ['Suppr', 'supprime ce qui est choisi'],
  ['Ctrl + Z', 'annule la dernière saisie'],
];
export function useGestesDesObjets(module: string, d: SchemaObjets | undefined) {
  const fermee = useLecture();
  const o = useMagasin(fenetre);
  const { data: fm } = useFiche({ sorte: 'module', module });
  const { saisir } = useSaisie({ sorte: 'module', module });
  const gestes = useMemo((): GestesSchema | undefined => {
    if (fermee || !d) return undefined;
    const types = optionsDeType(fm?.enumerations ?? []);
    const lier = (id: string) => fenetre.poser({ sorte: 'lie', source: elementDe(id), carte: id });
    const relation = (id: string) => d.liens.find((l) => l.id === id);
    return {
      rappel: RAPPEL,
      suivant: { libelle: 'Objet lié', faire: lier },
      renommer: (id, singular) => saisir({ op: 'modifierEntite', module, entite: elementDe(id).nom, changements: { label: { singular } } }),
      ligne: {
        libelle: 'Ajouter un attribut', types: types.map((t) => t.libelle as string),
        ajouter: async (id, label, type) => {
          const e = elementDe(id);
          // Ses noms déjà pris se lisent sur sa fiche, pas dans le schéma, qui n'en tient que les libellés.
          const f = await clientRequetes.fetchQuery(requeteFiche(e)).catch(() => undefined) as Fiche | undefined;
          return Boolean(await saisir({ op: 'ajouterAttribut', module, entite: e.nom, attribut: nomDeChamp(label, nomsPris(f)), definition: { ...(types[type]!.valeur as object), label } }));
        },
      },
      rebrancher: {
        bouts: 'arrivee',
        faire: (id, _bout, vers) => void (async () => {
          const l = relation(id);
          if (!l) return;
          const cible = elementDe(vers);
          const m = d.modules.find((x) => x.module === cible.module);
          const f = await clientRequetes.fetchQuery(requeteFiche({ sorte: 'entite', module: l.module, nom: l.entite })).catch(() => undefined) as Fiche | undefined;
          const def = f?.definition?.relations?.[l.nom];
          const empeche = l.module !== module ? `« ${l.label} » appartient à un autre module : elle se modifie dans le sien.`
            : def?.inverse ? `« ${l.label} » est liée à une relation en retour : supprimez-la, puis reliez les deux objets.`
              : def?.composition && cible.module !== module ? 'Un objet ne contient que des objets de son module.'
                : cible.module !== module && (m?.aDeclarer || m?.objets.find((x) => x.nom === cible.nom)?.aExposer) ? 'Il manque un accord entre les deux modules : tirez une relation neuve, elle sera préparée en proposition.' : null;
          await saisir(empeche ? { erreur: empeche } : { op: 'modifierRelation', module, entite: l.entite, relation: l.nom, changements: { target: cible.module === module ? cible.nom! : vers } });
        })(),
      },
      de: (c) => {
        if (!c) return [{ libelle: 'Créer un objet ici', icone: 'plus', faire: () => fenetre.poser({ sorte: 'objet', module, carte: true }) }];
        if (c.sorte === 'bloc') {
          const n = d.noeuds.find((x) => x.id === c.id);
          if (!n) return [];
          const e = elementDe(c.id);
          if (n.voisin) return [{ libelle: `Ouvrir dans « ${n.moduleLabel ?? n.module} »`, barre: 'Ouvrir', icone: 'ouvrir', faire: () => aller(adresseDe(e)!) }];
          return [
            { libelle: 'Ajouter un attribut', barre: 'Attribut', icone: 'plus', touche: 'A', surPlace: 'ligne' },
            { libelle: 'Créer un objet lié', barre: 'Objet lié', icone: 'objets', touche: 'L', faire: () => lier(c.id) },
            { libelle: 'Générer écrans et cycle…', icone: 'ecrans', faire: () => aller(adresseGenerer(module, n.nom)) },
            { libelle: 'Renommer', barre: 'icone', icone: 'crayon', touche: 'F2', surPlace: 'nom' },
            { libelle: 'Supprimer…', barre: 'icone', icone: 'corbeille', danger: true, touche: 'Suppr', faire: () => void confirmer({ titre: `Supprimer l'objet « ${n.label} » ?`, element: e, op: { op: 'supprimerEntite', module, entite: n.nom }, vers: adresseDePage(route.lire()) }) },
          ];
        }
        const l = relation(c.id);
        if (!l || l.module !== module) return [];
        const e: Element = { sorte: 'membre', module: l.module, entite: l.entite, nom: l.nom };
        return [
          { libelle: 'Renommer', barre: 'Renommer', icone: 'crayon', touche: 'F2', faire: () => fenetre.poser({ sorte: 'nommer', element: e, carte: c.id }) },
          { libelle: 'Supprimer…', barre: 'icone', icone: 'corbeille', danger: true, touche: 'Suppr', faire: () => void confirmer({ titre: `Supprimer la relation « ${l.label} » ?`, element: elementObjet({ module: l.module, nom: l.entite }), cible: e, vers: adresseDePage(route.lire()), op: { op: 'supprimerRelation', module: l.module, entite: l.entite, relation: l.nom } }) },
        ];
      },
    };
  }, [d, module, fermee, fm]); // eslint-disable-line react-hooks/exhaustive-deps
  return { gestes, carte: d ? carteDesObjets(d, o) : null };
}
