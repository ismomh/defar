// Notes de l'analyste sur un schéma de la relecture : elles guident le relecteur et ne touchent jamais au modèle
// (docs/refonte-studio-defar.md, section 6.2). Une note se pose sur un bloc ou un lien, choisi dans le dessin ou dans la liste.
import { useState } from 'react';
import { ecrireEnFile } from '../../api/saisies';
import { BoutonIcone, Bouton, date } from '../../atelier/base';
import { ChampChoix, ChampTexte } from '../../atelier/champs';
import type { Cible, Note } from '../../metier/annotations';

export interface Annotable { notes: Note[]; /** Où les écrire ; absent, elles se lisent seulement. */ chemin: string | null }

export function Notes({ a, schema, titre, cibles, actif, choisir, perdu }: { a: Annotable; schema: string; titre: string; cibles: Cible[]; actif: string | null; choisir: (cle: string | null) => void; /** Ce schéma ne change plus : ses notes se lisent et se retirent. */ perdu?: boolean }) {
  const [ouvert, setOuvert] = useState(false);
  const [texte, setTexte] = useState('');
  const [refus, setRefus] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);
  const notes = a.notes.filter((n) => n.schema === schema);
  const vise = cibles.find((c) => c.cle === actif);
  if (!notes.length && !a.chemin) return null;
  const ecrire = async (corps: Record<string, unknown>) => {
    setOccupe(true);
    setRefus(null);
    try { await ecrireEnFile(a.chemin!, corps); return true; } catch (e) { setRefus((e as Error).message); return false; } finally { setOccupe(false); }
  };
  const ajouter = async () => {
    if (!vise || !texte.trim()) { setRefus(vise ? 'Écrivez ce que le relecteur doit regarder.' : 'Choisissez ce que vous annotez.'); return; }
    if (await ecrire({ schema, titre, cible: vise.cle, sur: vise.label.slice(0, 200), texte })) { setTexte(''); setOuvert(false); }
  };
  return (
    <section className="notes-schema" aria-label="Notes pour le relecteur">
      <h3>Notes pour le relecteur{perdu && ` : ${titre}`}</h3>
      {perdu && <p className="aide">Ce schéma ne change plus : ces notes ne se voient plus dans un dessin.</p>}
      {notes.length > 0 ? <ul className="lignes">{notes.map((n) => {
        const la = cibles.some((c) => c.cle === n.cible);
        return (
          <li key={n.n} className="ligne-regle"><div>
            <p><span className="repere-note" aria-hidden="true">{n.n}</span> {la ? <button type="button" className="lien-bouton" aria-label={`Note ${n.n}, sur ${n.sur} : montrer dans le schéma`} onClick={() => choisir(n.cible)}>{n.sur}</button> : <strong>{n.sur}</strong>}{!la && <small> · absent de ce dessin</small>}</p>
            <p>{n.texte}</p><small className="aide">{n.acteur?.nom ? `${n.acteur.nom}, ` : ''}{date(n.date)}</small></div>
            {a.chemin && <BoutonIcone petit nom={`Retirer la note ${n.n}`} icone="corbeille" isDisabled={occupe} onPress={() => void ecrire({ retirer: n.n })} />}</li>
        );
      })}</ul> : <p className="aide">Aucune note. Elles accompagnent la relecture et sa page, sans rien changer au projet.</p>}
      {a.chemin && !perdu && (ouvert ? (
        <form className="formulaire" aria-label="Nouvelle note" noValidate onSubmit={(e) => { e.preventDefault(); void ajouter(); }}>
          <ChampChoix label="Sur" valeur={vise?.cle ?? null} vide="Choisissez ici ou dans le schéma" options={cibles.map((c) => ({ valeur: c.cle, libelle: c.label, detail: c.sorte }))} changer={choisir} />
          <ChampTexte label="Ce que le relecteur doit regarder" type="zone" valeur={texte} changer={setTexte} requis />
          {refus && <p className="formulaire-refus est-faute" role="alert">{refus}</p>}
          <div className="gestes"><Bouton type="submit" variante="principal" isPending={occupe}>Ajouter la note</Bouton><Bouton variante="nu" onPress={() => { setOuvert(false); setRefus(null); }}>Annuler</Bouton></div>
        </form>
      ) : <>{refus && <p className="est-faute" role="alert">{refus}</p>}<div><Bouton petit icone="plus" onPress={() => setOuvert(true)}>Annoter le schéma</Bouton></div></>)}
    </section>
  );
}
