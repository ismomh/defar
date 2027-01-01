// « Créer une règle » : depuis la page de sa fonctionnalité, ou près d'un champ de condition, où la règle créée est
// aussitôt choisie. Une fenêtre pour tout le studio, sans formule : une phrase, une règle de la bibliothèque, ou un
// texte pour un développeur.
import { useMemo, useRef } from 'react';
import type { AFaire } from '../api/saisies';
import { useFiche, useIndex } from '../api/requetes';
import type { Fiche, Operation } from '../api/types';
import { Icone } from '../atelier/Icone';
import { ChampChoix, ChampTexte, lireTexte } from '../atelier/champs';
import { Fenetre, Formulaire } from '../atelier/saisie';
import { aller } from '../cadre/route';
import { SelonFiche } from '../gabarits';
import { useMagasin } from '../magasin';
import { regleACreer, type ReglePourQuoi } from './LienCreerRegle';
import { MESSAGE_MEMBRE, MOTIF_MEMBRE } from './noms';
import { A_DEVELOPPER, adresseComposer, comparables, COMPARAISONS, COMPOSEE, definirRegle, elementRegle, manquesDeLaRegle, parametre, regleVide, saisieDeLaValeur, SIMPLE, sortesDeRegle, USAGES, valeurDeDepart, type NouvelleRegle } from './regles';

export default function FenetreRegle() {
  const p = useMagasin(regleACreer);
  const { data: index } = useIndex();
  const fonctionnalites = index?.modules.find((m) => m.nom === p?.module)?.fonctionnalites ?? [];
  // Objets, champs, rôles et bibliothèque sont ceux du module : la fiche d'une de ses fonctionnalités les donne.
  const source = p?.fonctionnalite ?? fonctionnalites[0]?.nom;
  const requete = useFiche(p && source ? { sorte: 'fonctionnalite', module: p.module, nom: source } : null);
  if (!p) return null;
  const fermer = () => regleACreer.poser(null);
  return (
    <Fenetre key={JSON.stringify([p.element, p.sujet])} titre="Créer une règle" fermer={fermer}>
      {index && !source ? <p>Une règle se range dans une fonctionnalité, et ce module n'en a pas encore. Créez-la sur la page <a href={`#/modele/regles/${p.module}`} onClick={fermer}>Fonctionnalités</a>.</p>
        : <SelonFiche frais requete={requete}>{(f) => <Saisie p={p} choix={f} fonctionnalites={fonctionnalites.map((x) => ({ valeur: x.nom, libelle: x.label }))} fermer={fermer} />}</SelonFiche>}
    </Fenetre>
  );
}

function Saisie({ p, choix, fonctionnalites, fermer }: { p: ReglePourQuoi; choix: Fiche; fonctionnalites: { valeur: string; libelle: string }[]; fermer: () => void }) {
  const nom = useRef('');
  const depart = useMemo(() => ({ ...regleVide(p.usage ?? 'condition', p.entite ?? null), fonctionnalite: p.fonctionnalite ?? fonctionnalites[0]?.valeur ?? null }), []); // eslint-disable-line react-hooks/exhaustive-deps
  const lire = (v: NouvelleRegle) => {
    const s = sortesDeRegle(choix, v.usage, v.entite);
    const sorte = s.sortes.some((x) => x.valeur === v.sorte) ? v.sorte! : s.sortes[0].valeur;
    const membres = comparables(s.membres);
    const membre = membres.find((m) => m.nom === v.membre) ?? membres[0];
    // La phrase part du premier champ, et de la première valeur du champ choisi.
    const complete: NouvelleRegle = sorte === SIMPLE ? { ...v, membre: membre?.nom ?? null, valeur: v.membre === membre?.nom && v.valeur !== null ? v.valeur : valeurDeDepart(membre) } : v;
    return { ...s, sorte, membre, complete };
  };
  const op = (v: NouvelleRegle): AFaire => (fiche) => {
    const l = lire(v);
    const r = definirRegle(l.complete, l.sorte, l.bibliotheque, (choix.regles ?? []).map((x: any) => x.nom));
    nom.current = r.nom;
    const creation = { op: 'ajouterRegle', module: p.module, fonctionnalite: v.fonctionnalite!, regle: r.nom, definition: r.definition };
    const suite = p.suite?.({ nom: r.nom, label: v.label.trim() }, fiche);
    if (suite && 'erreur' in suite) return suite as { erreur: string };
    return { operations: [creation, ...(suite ? [suite as Operation] : [])] };
  };
  return (
    <Formulaire<NouvelleRegle> sujet="Nouvelle règle" element={p.element} depart={depart} bouton={(v) => (lire(v).sorte === COMPOSEE ? 'Créer et composer' : 'Créer la règle')} fermer={fermer} op={op}
      apres={(v) => { p.choisie?.({ nom: nom.current, label: v.label.trim() }); if (lire(v).sorte === COMPOSEE) requestAnimationFrame(() => aller(adresseComposer(elementRegle({ module: p.module, fonctionnalite: v.fonctionnalite!, nom: nom.current })))); }}
      controler={(v) => { const l = lire(v); return { ...manquesDeLaRegle(l.complete, l.sorte, l.bibliotheque), nom: v.nom.trim() ? lireTexte(v.nom, { motif: MOTIF_MEMBRE, messageMotif: MESSAGE_MEMBRE }).erreur : null, fonctionnalite: v.fonctionnalite ? null : 'Choisissez où la ranger.' }; }}
      ouvrir={(v) => (p.suite || p.choisie || lire(v).sorte === COMPOSEE ? null : elementRegle({ module: p.module, fonctionnalite: v.fonctionnalite!, nom: nom.current }))}>
      {({ v, poser, erreurs }) => {
        const l = lire(v);
        const r = l.bibliotheque.find((x) => x.ref === l.sorte);
        const saisie = saisieDeLaValeur(l.membre);
        return (
          <>
            {p.sujet && <p>Pour {p.sujet}. La règle créée y sera choisie.</p>}
            <ChampTexte label="Nom de la règle" requis valeur={v.label} erreur={erreurs.label} invite="Montant élevé" changer={(label) => poser({ label })} />
            {!p.usage && <ChampChoix label="À quoi sert-elle" valeur={v.usage} options={Object.entries(USAGES).map(([valeur, libelle]) => ({ valeur, libelle }))} changer={(usage) => poser({ usage, sorte: null })} />}
            {p.entite === undefined && <ChampChoix label="Objet sur lequel elle porte" valeur={v.entite} vide="Aucun objet" options={(choix.entitesModule ?? []).map((e: any) => ({ valeur: e.nom, libelle: e.label }))} changer={(entite) => poser({ entite, sorte: null, membre: null, valeur: null, avec: {} })} />}
            <ChampChoix label="Ce qu'elle dit" valeur={l.sorte} options={l.sortes} changer={(sorte) => poser({ sorte, avec: {} })} />
            {l.sorte === SIMPLE && l.membre && (
              <div className="phrase-guidee" role="group" aria-label="La condition, en phrase">
                <ChampChoix label="Le champ" valeur={l.membre.nom} options={comparables(l.membres).map((m) => ({ valeur: m.nom, libelle: m.label }))} changer={(membre) => poser({ membre, valeur: null })} />
                <ChampChoix label="Comparaison" valeur={v.comparaison} options={COMPARAISONS} changer={(comparaison) => poser({ comparaison })} />
                {saisie.type === 'choix' ? <ChampChoix label="Valeur" valeur={l.complete.valeur} options={saisie.options} changer={(valeur) => poser({ membre: l.membre!.nom, valeur })} />
                  : <ChampTexte key={l.membre.nom} label="Valeur" type={saisie.type} requis valeur={v.valeur === null ? '' : String(v.valeur)} erreur={erreurs.valeur} changer={(t) => poser({ membre: l.membre!.nom, valeur: saisie.type === 'nombre' ? lireTexte(t, { type: 'nombre' }).valeur ?? '' : t })} />}
              </div>
            )}
            {l.sorte === A_DEVELOPPER && <ChampTexte label="Ce que fait la règle" type="zone" requis valeur={v.texte} erreur={erreurs.texte} aide="Écrivez-le pour un développeur : ce qu'elle regarde, et quand elle est vraie." changer={(texte) => poser({ texte })} />}
            {r?.description && <p className="aide">{r.description}</p>}
            {r?.params.map((x) => { const c = parametre(r, x, l.membres, choix.rolesModule ?? []); return <ChampChoix key={`${r.ref}:${x.nom}`} label={c.label} requis={x.requis} valeur={v.avec[x.nom] ?? null} erreur={erreurs[`p:${x.nom}`]} options={c.options} vide={x.requis ? undefined : 'Aucun'} changer={(valeur) => poser({ avec: { ...v.avec, [x.nom]: valeur } })} />; })}
            {v.usage === 'validation' && <ChampTexte label="Message quand elle n'est pas respectée" requis valeur={v.message} erreur={erreurs.message} invite="Le montant dépasse le plafond." changer={(message) => poser({ message })} />}
            {!p.fonctionnalite && fonctionnalites.length > 1 && <ChampChoix label="Fonctionnalité qui la range" requis valeur={v.fonctionnalite} erreur={erreurs.fonctionnalite} options={fonctionnalites} changer={(fonctionnalite) => poser({ fonctionnalite })} />}
            <details className="replie"><summary><Icone nom="droite" taille={14} />Autres réglages</summary><div className="replie-contenu formulaire-champs">
              {l.sorte !== A_DEVELOPPER && <ChampTexte label="Description" type="zone" valeur={v.description} changer={(description) => poser({ description })} />}
              <ChampTexte label="Nom technique" valeur={v.nom} erreur={erreurs.nom} aide="Vide : tiré du nom. Il ne se change plus ensuite." changer={(x) => poser({ nom: x })} />
            </div></details>
          </>
        );
      }}
    </Formulaire>
  );
}
