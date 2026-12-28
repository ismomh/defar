// « Découper un texte » : un compte rendu ou un courriel collé, une exigence par phrase, relue avant d'entrer dans le
// besoin. Le découpage se fait dans le navigateur ; un document Word est lu par le studio puis oublié.
import { useEffect, useId, useState } from 'react';
import { appeler } from '../../api/client';
import { saisir } from '../../api/saisies';
import { Alerte, Bouton, pluriel } from '../../atelier/base';
import { Case, ChampTexte, Interrupteur } from '../../atelier/champs';
import { Fenetre, useLecture } from '../../atelier/saisie';
import { noterEnCours } from '../../cadre/route';
import { numeroSuivant, type Exigence, type Hypothese } from '../../metier/besoin';
import { decouper, MORCEAUX_MAX, type Morceau } from '../../metier/decoupe';
import { enBase64 } from '../../metier/fichiers';
import { BESOIN } from './commun';

interface Ligne extends Morceau { cle: number; pris: boolean }
const DOCX_MAX = 5 * 1024 * 1024;

export function Decouper({ besoin, fermer }: { besoin: { enonce: string | null; exigences: Exigence[]; hypotheses: Hypothese[] }; fermer: () => void }) {
  const cle = useId();
  const [texte, setTexte] = useState('');
  const [lignes, setLignes] = useState<Ligne[] | null>(null);
  const [garder, setGarder] = useState(!besoin.enonce);
  const [refus, setRefus] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);
  const fermee = useLecture();
  useEffect(() => { noterEnCours(cle, texte.trim() ? 'Texte à découper' : null); return () => noterEnCours(cle, null); }, [cle, texte]);
  const choisir = async (f: File | undefined) => {
    setRefus(null);
    if (!f) return;
    try {
      if (/\.docx$/i.test(f.name)) {
        if (f.size > DOCX_MAX) throw new Error('Ce document dépasse 5 Mio : collez plutôt son texte.');
        setOccupe(true);
        const r = await appeler<{ texte: string; coupe?: boolean }>('POST', '/api/besoin/lire', { contenu: await enBase64(f) });
        setTexte(r.texte);
        if (r.coupe) setRefus('Seul le début de ce long document est lu.');
        else if (!r.texte) setRefus('Ce document ne contient pas de texte.');
      } else if (/\.(txt|md)$/i.test(f.name) && f.size < DOCX_MAX) setTexte(await f.text());
      else throw new Error('Un document Word (.docx) ou un fichier texte est attendu. Pour un PDF, copiez son texte et collez-le ici.');
    } catch (e) { const m = (e as Error).message; setRefus(`${m.charAt(0).toUpperCase()}${m.slice(1)}`); } finally { setOccupe(false); }
  };
  const partir = () => {
    const l = decouper(texte, [...besoin.exigences, ...besoin.hypotheses].map((x) => x.texte));
    let n = 0;
    setLignes(l.map((m, i) => ({ ...m, cle: i, pris: !m.doute && (n += 1) <= MORCEAUX_MAX })));
    setRefus(null);
  };
  const prises = (lignes ?? []).filter((l) => l.pris && l.texte.trim());
  const poser = (c: number, x: Partial<Ligne>) => setLignes((l) => l!.map((y) => (y.cle === c ? { ...y, ...x } : y)));
  const enregistrer = async () => {
    setOccupe(true);
    setRefus(null);
    // Les numéros se suivent : chacun compte ceux qu'on vient de donner.
    const pris = { exigences: [...besoin.exigences] as { id: string }[], hypotheses: [...besoin.hypotheses] as { id: string }[] };
    const operations = prises.map((l) => {
      const hypothese = l.sorte === 'hypothese';
      const identifiant = numeroSuivant(pris, hypothese ? 'H' : 'E');
      (hypothese ? pris.hypotheses : pris.exigences).push({ id: identifiant });
      return hypothese ? { op: 'ajouterHypothese', identifiant, texte: l.texte.trim(), origine: 'analyst' } : { op: 'ajouterExigence', identifiant, texte: l.texte.trim() };
    });
    try {
      await saisir(BESOIN, { operations: [...(garder ? [{ op: 'modifierEnonce', texte: texte.trim() }] : []), ...operations] }, { libelle: 'Texte découpé en exigences' });
      noterEnCours(cle, null);
      fermer();
    } catch (e) { setRefus((e as Error).message); setOccupe(false); }
  };
  if (!lignes) {
    return (
      <Fenetre titre="Découper un texte en exigences" fermer={fermer} large>
        <div className="relier decouper">
          <ChampTexte label="Compte rendu, courriel ou note" type="zone" focus valeur={texte} changer={setTexte} aide="Une phrase ou une puce par demande. Vous relirez et corrigerez tout avant l'ajout. N'y laissez pas de noms ni de données de vraies personnes." key={lignes === null ? 'texte' : 'x'} />
          <div className="champ">
            <label className="champ-label" htmlFor={`${cle}-f`}>Ou un fichier</label>
            <input id={`${cle}-f`} type="file" accept=".docx,.txt,.md" className="champ-controle" aria-describedby={`${cle}-a`} onChange={(e) => void choisir(e.target.files?.[0])} />
            <p id={`${cle}-a`} className="aide">Word (.docx) ou texte. Le fichier est lu puis oublié.</p>
          </div>
          {refus && <p className="champ-erreur" role="alert">{refus}</p>}
          <div className="gestes"><Bouton variante="principal" isPending={occupe} empeche={texte.trim() ? null : 'Collez un texte, ou choisissez un fichier'} onPress={partir}>Découper</Bouton><Bouton variante="nu" onPress={fermer}>Annuler</Bouton></div>
        </div>
      </Fenetre>
    );
  }
  const trop = prises.length > MORCEAUX_MAX;
  return (
    <Fenetre titre="Relire avant d'ajouter" fermer={fermer} large>
      <div className="relier decouper">
        <p className="aide">Corrigez, décochez ce qui n'est pas une demande. Ce qui est supposé ou reste une question devient une hypothèse, à trancher plus tard.</p>
        {!lignes.length && <Alerte titre="Aucune phrase n'a été trouvée dans ce texte" />}
        <ul className="morceaux">{lignes.map((l, i) => (
          <li key={l.cle} className={l.pris ? undefined : 'est-ecarte'}>
            {l.titre && l.titre !== lignes[i - 1]?.titre && <h3>{l.titre}</h3>}
            <div className="morceau">
              <Case labelCache label={`Garder la phrase ${i + 1}`} valeur={l.pris} changer={(pris) => poser(l.cle, { pris })} />
              <ChampTexte label={`Phrase ${i + 1}`} labelCache discret type="zone" valeur={l.texte} changer={(t) => poser(l.cle, { texte: t })} />
              <Interrupteur label="Hypothèse" valeur={l.sorte === 'hypothese'} changer={(v) => poser(l.cle, { sorte: v ? 'hypothese' : 'exigence' })} />
              {l.doute && <small className="aide">{l.doute}</small>}
            </div>
          </li>
        ))}</ul>
        <Case label={besoin.enonce ? 'Remplacer le texte du besoin par ce texte' : 'Garder ce texte comme texte du besoin'} valeur={garder} changer={setGarder} />
        {(refus || trop) && <p className="champ-erreur" role="alert">{refus ?? `${MORCEAUX_MAX} phrases à la fois au plus : décochez-en ${prises.length - MORCEAUX_MAX}, vous ajouterez le reste ensuite.`}</p>}
        <div className="gestes">
          <Bouton variante="principal" isPending={occupe} empeche={fermee ?? (trop ? 'Trop de phrases à la fois' : prises.length ? null : 'Gardez au moins une phrase')} onPress={() => void enregistrer()}>{prises.length ? `Ajouter ${pluriel(prises.length, 'phrase')} au besoin` : 'Ajouter au besoin'}</Bouton>
          <Bouton onPress={() => setLignes(null)}>Revenir au texte</Bouton>
          <Bouton variante="nu" onPress={fermer}>Annuler</Bouton>
        </div>
      </div>
    </Fenetre>
  );
}
