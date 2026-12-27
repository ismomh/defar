// Dupliquer une fonctionnalité : faire le deuxième formulaire à partir du premier. On nomme la copie, on lit ce qui sera
// repris et ce qui ne le sera pas, puis tout part en une proposition à relire (docs/refonte-studio-defar.md, 6.2).
import { useQuery } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { appeler } from '../../api/client';
import { perimer } from '../../api/requetes';
import { ecrireEnFile, Refus } from '../../api/saisies';
import type { Element, Operation } from '../../api/types';
import { Alerte, Bouton, Silhouette } from '../../atelier/base';
import { Case, ChampTexte } from '../../atelier/champs';
import { Formulaire, useLecture } from '../../atelier/saisie';
import { aller } from '../../cadre/route';
import { auPluriel, nomDObjet, nomEnTirets } from '../../metier/noms';
import { fenetre, fermerFenetre } from './commun';

interface Depart { label: string; singulier: string; pluriel: string | null; autres: { nom: string; label: string }[]; empeche?: string; principale?: { nom: string; label: string }; pris: { fonctionnalites: string[]; objets: string[] } }
interface Preparee { label: string; operations: Operation[]; repris: { sorte: string; noms: string[] }[]; remarques: string[] }

/** Ce que la copie contiendra, avant de la proposer. */
function Resume({ element, original, copie, retour }: { element: Element; original: string; copie: Preparee; retour: () => void }) {
  const [occupe, setOccupe] = useState(false);
  const [refus, setRefus] = useState<string | null>(null);
  const fermee = useLecture();
  const proposer = async () => {
    setOccupe(true);
    try {
      const demande = `Dupliquer « ${original} » en « ${copie.label} »`;
      // Le menu et les droits de la copie font partie de la demande : ce sont ceux que l'analyste vient de lire.
      const perimetre = [{ module: element.module }, { application: true }, ...[...new Set(copie.operations.map((op) => op.role ?? /^\/roles\/([^/]+)\//.exec(String(op.chemin))?.[1]).filter(Boolean))].map((role) => ({ module: element.module, role }))];
      const p = await ecrireEnFile('/api/propositions', { demande, perimetre, operations: copie.operations.map((op, i) => ({ ...op, pourquoi: i ? demande : [`${demande}.`, ...copie.remarques].join(' ') })) });
      void perimer();
      fermerFenetre();
      requestAnimationFrame(() => aller(`#/propositions/${p.id}`));
    } catch (e) { setRefus((e as Error).message); setOccupe(false); }
  };
  return (
    <div className="copie">
      <p>« {copie.label} » reprendra de « {original} » :</p>
      <dl className="copie-repris">{copie.repris.map((r) => <div key={r.sorte}><dt>{r.sorte.charAt(0).toUpperCase() + r.sorte.slice(1)}</dt><dd>{r.noms.length > 6 ? <>{r.noms.slice(0, 4).join(' ; ')}, et {r.noms.length - 4} autres</> : r.noms.join(r.sorte === 'scénarios' || r.sorte === 'messages' ? ' ; ' : ', ')}</dd></div>)}</dl>
      {copie.remarques.length > 0 && <Alerte ton="attention" titre="À savoir"><ul>{copie.remarques.map((r) => <li key={r}>{r}</li>)}</ul></Alerte>}
      <p className="aide">Rien n'est encore écrit : la proposition se relit ligne à ligne.</p>
      <p className="formulaire-refus" role="status">{refus ?? fermee ?? ''}</p>
      <div className="gestes">
        <Bouton variante="principal" isPending={occupe} empeche={fermee} autoFocus onPress={() => void proposer()}>Préparer la proposition</Bouton>
        <Bouton variante="nu" onPress={retour}>Revenir aux noms</Bouton>
      </div>
    </div>
  );
}

export function Dupliquer({ element }: { element: Element }) {
  const { data: d, error } = useQuery({ queryKey: ['copie', element.module, element.nom], queryFn: () => appeler<Depart>('GET', `/api/fonctionnalites/copie?${new URLSearchParams({ module: element.module!, nom: element.nom! })}`), staleTime: 0, gcTime: 0 });
  const [copie, setCopie] = useState<Preparee | null>(null);
  const [saisie, setSaisie] = useState<{ label: string; singulier: string; pluriel: string; avec: string[] } | null>(null);
  const prete = useRef(false);
  if (error) return <Alerte ton="erreur" titre="La copie ne peut pas être préparée"><p>{(error as Error).message}</p></Alerte>;
  if (!d) return <Silhouette lignes={4} annonce="Lecture de la fonctionnalité…" />;
  if (d.empeche) return (
    <div className="copie">
      <p>{d.empeche}</p>
      <div className="gestes">
        {d.principale && <Bouton variante="principal" onPress={() => fenetre.poser({ sorte: 'dupliquer', fonctionnalite: { ...element, nom: d.principale!.nom } })}>Dupliquer « {d.principale.label} »</Bouton>}
        <Bouton variante="nu" onPress={fermerFenetre}>Fermer</Bouton>
      </div>
    </div>
  );
  if (copie) return <Resume element={element} original={d.label} copie={copie} retour={() => { prete.current = false; setCopie(null); }} />;
  const requis = (t: string) => (t.trim() ? null : 'Ce champ est obligatoire.');
  return (
    <Formulaire sujet="Copie d'une fonctionnalité" element={element} fermer={() => { if (!prete.current) fermerFenetre(); }} bouton="Voir ce qui sera repris"
      depart={saisie ?? { label: '', singulier: '', pluriel: '', avec: d.autres.map((x) => x.nom) }}
      controler={(v) => ({ label: requis(v.label), singulier: requis(v.singulier) })}
      op={() => ({ operations: [] })}
      envoyer={async (v) => {
        const label = v.label.trim();
        const singulier = v.singulier.trim();
        const r = await appeler('POST', '/api/fonctionnalites/preparer', {
          module: element.module, fonctionnalite: element.nom, avec: v.avec,
          copie: { nom: nomEnTirets(label, d.pris.fonctionnalites), label, objet: nomDObjet(singulier, d.pris.objets), singulier, pluriel: v.pluriel.trim() || auPluriel(singulier) },
        });
        if (r.refus) throw new Refus(r.refus.message, r.refus.champ);
        prete.current = true;
        setSaisie(v);
        setCopie({ label, operations: r.operations, repris: r.repris, remarques: r.remarques });
        return true;
      }}>
      {({ v, poser, erreurs }) => <>
        <p>Une seconde fonctionnalité faite comme « {d.label} » : son objet, son cycle de vie, ses écrans, ses droits et ses scénarios, sous de nouveaux noms.</p>
        <ChampTexte label="Nom de la nouvelle fonctionnalité" requis valeur={v.label} invite={`Comme « ${d.label} »`} erreur={erreurs.label} changer={(label) => poser({ label })} />
        <ChampTexte label="Ce qu'on y gère, au singulier" requis valeur={v.singulier} invite={`Au lieu de « ${d.singulier} »`} erreur={erreurs.singulier} changer={(singulier) => poser({ singulier })} />
        <ChampTexte label="Au pluriel" valeur={v.pluriel} invite={v.singulier.trim() ? auPluriel(v.singulier) : d.pluriel ?? ''} changer={(pluriel) => poser({ pluriel })} aide="Laissez vide si la proposition convient." />
        {d.autres.length > 0 && <fieldset className="copie-autres"><legend>Reprendre aussi, sur le même objet</legend>{d.autres.map((x) => <Case key={x.nom} label={x.label} valeur={v.avec.includes(x.nom)} changer={(oui) => poser({ avec: oui ? [...v.avec, x.nom] : v.avec.filter((n) => n !== x.nom) })} />)}</fieldset>}
      </>}
    </Formulaire>
  );
}
