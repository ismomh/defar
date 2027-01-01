// Relier ce que le besoin dit au modèle : d'abord ce que le studio reconnaît dans la phrase, puis une recherche. Rien
// ne se relie tout seul : chaque suggestion dit pourquoi elle est là, et c'est l'analyste qui la retient.
import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { appeler } from '../../api/client';
import { useIndex } from '../../api/requetes';
import type { Element } from '../../api/types';
import { Bouton } from '../../atelier/base';
import { ChampChoix, ChampTexte } from '../../atelier/champs';
import { Fenetre, Formulaire, useSaisie } from '../../atelier/saisie';
import { sansAccents } from '../../atelier/base';
import { aller } from '../../cadre/route';
import { libelleCite, numeroSuivant, referenceDe, SORTES_LIABLES, type Citante, type Exigence, type ScenarioCite } from '../../metier/besoin';
import { useLibelleModule } from '../../metier/Liens';
import { adresseNouveau } from '../../metier/scenarios';
import { BESOIN } from './commun';

interface Suggestions { elements: { reference: string; libelle: string; /** Fonctionnalité où il est. */ lieu?: string; raison: string }[]; scenarios: { id: string; label: string; holdout: boolean; raison: string }[] }

/** Une seule recherche pour ce qui réalise et ce qui vérifie ; la fenêtre reste ouverte pour en relier plusieurs. */
export function Relier({ e, scenarios, quoi = 'l\'exigence', fermer }: { e: Citante; scenarios: ScenarioCite[]; quoi?: string; fermer: () => void }) {
  const [texte, setTexte] = useState('');
  const [demande, setDemande] = useState('');
  const module = useLibelleModule();
  const { occupe, saisir } = useSaisie(BESOIN);
  useEffect(() => { const h = window.setTimeout(() => setDemande(texte.trim()), 150); return () => window.clearTimeout(h); }, [texte]);
  const { data: idees } = useQuery({ queryKey: ['besoin-suggestions', e.id], queryFn: () => appeler<Suggestions>('GET', `/api/besoin/suggestions?pour=${encodeURIComponent(e.id)}`), placeholderData: (avant) => avant });
  const { data, error } = useQuery({ queryKey: ['recherche', demande], queryFn: () => appeler<any>('GET', `/api/modele/recherche?q=${encodeURIComponent(demande)}`), enabled: Boolean(demande), placeholderData: (avant: any) => (demande ? avant : undefined) });
  const liee = (ref: string) => e.elements.some((x) => x.reference === ref) || e.scenarios.some((x) => x.id === ref);
  const elements: (Element & { label?: string; ref: string })[] = demande ? (data?.resultats ?? []).map((x: Element) => ({ ...x, ref: referenceDe(x) })).filter((x: any) => x.ref && !liee(x.ref)).slice(0, 16) : [];
  const mots = sansAccents(demande).split(' ');
  const libres = scenarios.filter((s) => !liee(s.id) && mots.every((m) => sansAccents(s.label).includes(m))).slice(0, 12);
  const lier = (lien: Record<string, string>) => void saisir({ op: 'lierExigence', identifiant: e.id, ...lien });
  const ligne = (cle: string, nom: string, detail: string, lien: Record<string, string>) => <li key={cle}><span>{nom} <small>{detail}</small></span><Bouton petit isDisabled={occupe} onPress={() => lier(lien)}>Relier<span className="sr"> {nom}, {detail}</span></Bouton></li>;
  const ideesElements = (idees?.elements ?? []).filter((x) => !liee(x.reference));
  const ideesScenarios = (idees?.scenarios ?? []).filter((x) => !liee(x.id));
  const parent = (x: Element) => (x.sorte === 'membre' ? `${x.entiteLabel ?? x.entite} · ` : '');
  return (
    <Fenetre titre={`Relier ${quoi} ${e.id}`} fermer={fermer} large>
      <div className="relier">
        <p>{e.texte}</p>
        <ChampTexte label="Chercher ce qui la réalise ou la vérifie" valeur={texte} invite="Un objet, un champ, un écran, une règle, un scénario…" changer={setTexte} />
        {!demande && ideesElements.length > 0 && <section aria-label="Suggestions d'éléments"><h3>Peut-être réalisée par</h3><ul className="lignes lignes-gestes">{ideesElements.map((x) => ligne(x.reference, libelleCite(x.libelle), [x.lieu, x.raison].filter(Boolean).join(' · '), { element: x.reference }))}</ul></section>}
        {!demande && ideesScenarios.length > 0 && <section aria-label="Suggestions de scénarios"><h3>Peut-être vérifiée par</h3><ul className="lignes lignes-gestes">{ideesScenarios.map((x) => ligne(x.id, x.label, `${x.raison}${x.holdout ? ', tenu à l\'écart' : ''}`, { scenario: x.id }))}</ul></section>}
        {elements.length > 0 && <section aria-label="Éléments du modèle"><h3>Ce qui la réalise</h3><ul className="lignes lignes-gestes">{elements.map((x) => ligne(x.ref, x.label ?? x.nom!, `${SORTES_LIABLES[x.sorte]} · ${parent(x)}${module(x.module)}`, { element: x.ref }))}</ul></section>}
        {demande && libres.length > 0 && <section aria-label="Scénarios"><h3>Ce qui la vérifie</h3><ul className="lignes lignes-gestes">{libres.map((s) => ligne(s.id, s.label, `Scénario${s.holdout ? ' tenu à l\'écart' : ''}`, { scenario: s.id }))}</ul></section>}
        <p className="aide" role="status">{error ? (error as Error).message : demande ? (data && !elements.length && !libres.length ? `Rien à relier pour « ${demande} ».` : '') : ideesElements.length || ideesScenarios.length ? 'Le studio rapproche les mots de la phrase de ceux du modèle et des scénarios. À vous de retenir ce qui est juste.' : idees ? 'Rien ne ressemble à cette phrase dans le modèle : écrivez un nom pour chercher.' : ''}</p>
        <div className="gestes"><Bouton variante="principal" onPress={fermer}>Terminé</Bouton></div>
      </div>
    </Fenetre>
  );
}

/** Fonctionnalités où écrire un scénario ; celles que l'exigence cite d'abord. */
export function useFonctionnalites(e?: Citante) {
  const { data: index } = useIndex();
  const citees = new Set((e?.elements ?? []).flatMap(({ element: x }) => (!x ? [] : x.sorte === 'fonctionnalite' ? [`${x.module}/${x.nom}`] : x.fonctionnalite ? [`${x.module}/${x.fonctionnalite}`] : [])));
  const toutes = (index?.modules ?? []).flatMap((m) => (m.fonctionnalites ?? []).map((f: any) => ({ cle: `${m.nom}/${f.nom}`, module: m.nom, nom: f.nom as string, label: f.label as string, moduleLabel: m.label })));
  return { toutes: [...toutes.filter((f) => citees.has(f.cle)), ...toutes.filter((f) => !citees.has(f.cle))], citees: toutes.filter((f) => citees.has(f.cle)) };
}

/** Écrire le scénario d'une exigence : droit au formulaire si une seule fonctionnalité est en cause. */
export function ChoisirFonctionnalite({ e, fermer }: { e: Citante; fermer: () => void }) {
  const { toutes, citees } = useFonctionnalites(e);
  return (
    <Fenetre titre={`Écrire un scénario pour ${e.id}`} fermer={fermer}>
      <p className="aide">{e.texte}</p>
      <ChampChoix label="Dans quelle fonctionnalité ?" valeur={null} options={toutes.map((f) => ({ valeur: adresseNouveau(f.module, f.nom, null, e.id), libelle: f.label, detail: [f.moduleLabel, citees.includes(f) && 'déjà citée par l\'exigence'].filter(Boolean).join(' · ') }))} changer={(a) => { fermer(); aller(a); }} />
    </Fenetre>
  );
}

/** Rattacher au besoin ce dont il ne parle pas : à une exigence existante, ou à une nouvelle. */
export function Rattacher({ quoi, lien, propose, exigences, besoin, fermer }: { quoi: string; lien: Record<string, string>; propose: string; exigences: Exigence[]; besoin: Parameters<typeof numeroSuivant>[0]; fermer: () => void }) {
  return (
    <Fenetre titre={`Rattacher ${quoi} au besoin`} fermer={fermer}>
      <Formulaire<{ exigence: string | null; texte: string }> sujet="Rattachement au besoin" element={BESOIN} depart={{ exigence: null, texte: '' }} fermer={fermer}
        bouton={(v) => (v.exigence ? 'Relier' : 'Ajouter l\'exigence et relier')} controler={(v) => ({ texte: v.exigence || v.texte.trim() ? null : 'Choisissez une exigence, ou écrivez celle qui manque.' })}
        op={(v) => { const id = v.exigence ?? numeroSuivant(besoin, 'E'); const relie = { op: 'lierExigence', identifiant: id, ...lien }; return v.exigence ? relie : { operations: [{ op: 'ajouterExigence', identifiant: id, texte: v.texte.trim() }, relie] }; }}>
        {({ v, poser, erreurs }) => (
          <>
            <ChampChoix label="À une exigence déjà écrite" valeur={v.exigence} vide="Aucune : j'écris celle qui manque" options={exigences.map((e) => ({ valeur: e.id, libelle: `${e.id} · ${e.texte}` }))} changer={(exigence) => poser({ exigence })} />
            {!v.exigence && <ChampTexte label="Exigence qui manque" type="zone" valeur={v.texte} invite={propose} erreur={erreurs.texte} aide="Si personne ne l'a demandé, posez la question avant de l'ajouter." changer={(texte) => poser({ texte })} />}
          </>
        )}
      </Formulaire>
    </Fenetre>
  );
}
