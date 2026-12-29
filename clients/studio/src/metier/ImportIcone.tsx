// Importer un dessin SVG dans les icônes du projet (docs/icones.md, « Importer »). Le fichier est lu ici, dans la page :
// il n'est ni envoyé, ni enregistré, ni affiché. On en recopie des formes (src/icones/lire-svg.js) ; ce sont elles
// qu'on montre et qu'on enregistre, et le serveur les contrôle de nouveau.
import { useId, useMemo, useState } from 'react';
import { FileTrigger, Heading } from 'react-aria-components';
import { dessinDuProjet, PREFIXE_DU_PROJET, TAILLE_MAX } from '../../../../src/icones/dessin.js';
import { lireSvg } from '../../../../src/icones/lire-svg.js';
import { saisir } from '../api/saisies';
import { Alerte, Bouton, BoutonIcone, pluriel } from '../atelier/base';
import { ChampTexte, ChoixPhrases } from '../atelier/champs';
import { Icone } from '../atelier/Icone';
import { useLecture } from '../atelier/saisie';
import { APPLICATION, EnPlace, Trace, useIcones, type Dessin, type Forme, type IconeDuProjet } from './icones';
import { nomEnTirets } from './noms';

type LectureSvg = { refus: string } | { icone: { viewBox: string; attrs?: Record<string, string>; shapes: Forme[] }; formes: number; retires: { code: number; liens: number; effets: number }; couleurs: string[]; allonge: boolean };

interface Props {
  /** Élément qui prendra l'icône ; sans lui, elle rejoint seulement les icônes du projet. */
  sujet?: string;
  /** Icône dont on remplace le dessin. */
  remplace?: IconeDuProjet;
  retour?: () => void;
  fermer: () => void;
  fini: (nom: string) => void;
}
export function ImportIcone({ sujet, remplace, retour, fermer, fini }: Props) {
  const { projet } = useIcones();
  const fermee = useLecture();
  const code = useId();
  const [texte, setTexte] = useState('');
  const [lu, setLu] = useState<LectureSvg | null>(null);
  const [nom, setNom] = useState(remplace?.label ?? '');
  const [propres, setPropres] = useState(Boolean(remplace?.ownColors));
  const [dessus, setDessus] = useState(false);
  const [refus, setRefus] = useState<string | null>(null);
  const [manque, setManque] = useState(false);
  const [occupe, setOccupe] = useState(false);
  const recevoir = (t: string, nomDuFichier?: string) => {
    setTexte(t.length > TAILLE_MAX ? '' : t);
    setLu(t.trim() ? (lireSvg(t) as unknown as LectureSvg) : null);
    setRefus(null);
    if (nomDuFichier && !nom.trim()) { const n = nomDuFichier.replace(/\.svg$/i, '').replace(/[-_]+/g, ' ').trim(); setNom(n.charAt(0).toUpperCase() + n.slice(1)); }
  };
  const lire = async (f: File | null | undefined) => {
    if (!f) return;
    // Trop lourd : refusé sans même le lire.
    recevoir(f.size > TAILLE_MAX ? ' '.repeat(TAILLE_MAX + 1) + '<' : await f.text(), f.name);
  };
  const icone = lu && 'icone' in lu ? lu.icone : null;
  const dessin = useMemo(() => (icone ? dessinDuProjet({ ...icone, ownColors: propres } as never) as Dessin : null), [icone, propres]);
  const ajouter = async () => {
    if (!icone) return;
    const label = nom.trim();
    setManque(!label);
    if (!label) return;
    setOccupe(true);
    setRefus(null);
    const cle = remplace?.nom ?? PREFIXE_DU_PROJET + nomEnTirets(label, projet.map((i) => i.nom.slice(PREFIXE_DU_PROJET.length)));
    try {
      await saisir(APPLICATION, remplace ? { op: 'modifierIcone', icone: cle, changements: { label, couleursPropres: propres, dessin: icone } } : { op: 'ajouterIcone', icone: cle, label, dessin: icone, ...(propres ? { couleursPropres: true } : {}) }, { libelle: 'Icône du projet', valeur: label });
      fini(cle);
    } catch (e) { setRefus((e as Error).message); setOccupe(false); }
  };
  const verbe = remplace ? 'Remplacer le dessin' : sujet ? 'Ajouter et choisir' : 'Ajouter au projet';
  return (
    <>
      <div className="icone-tete">{retour && <BoutonIcone nom="Revenir au choix" icone="retour" onPress={retour} />}<Heading slot="title">{remplace ? `Remplacer « ${remplace.label} »` : 'Importer une icône'}</Heading><BoutonIcone nom="Fermer" icone="fermer" onPress={fermer} /></div>
      <div className="import-icone">
        <div>
          <div className={`icone-depot${dessus ? ' est-dessus' : ''}`} onDragOver={(e) => { e.preventDefault(); setDessus(true); }} onDragLeave={() => setDessus(false)} onDrop={(e) => { e.preventDefault(); setDessus(false); void lire(e.dataTransfer.files[0]); }}>
            <Icone nom="image" taille={26} /><p>Déposez un fichier SVG ici</p>
            <FileTrigger acceptedFileTypes={['.svg', 'image/svg+xml']} onSelect={(l) => void lire(l?.[0])}><Bouton autoFocus>Choisir un fichier…</Bouton></FileTrigger>
            <p className="aide">64 Ko au plus, de préférence carré</p>
          </div>
          <div className="champ"><label className="champ-label" htmlFor={code}>Ou collez le code du dessin</label><textarea id={code} className="champ-controle" rows={6} spellCheck={false} placeholder="<svg …>" value={texte} onChange={(e) => recevoir(e.target.value)} /></div>
        </div>
        <div>
          {!lu ? <section className="icone-resultat"><h3>Résultat</h3><p className="aide">Le dessin s'affiche ici, à la taille d'un menu et d'un bouton. Seules ses formes sont gardées : le code, les liens et tout le reste ne sont jamais enregistrés.</p></section>
            : 'refus' in lu ? <Alerte ton="erreur" titre="Icône refusée"><p>{lu.refus}</p></Alerte>
              : (
                <section className="icone-resultat">
                  <h3>Résultat</h3>
                  <div className="icone-tailles">{[64, 32, 18].map((t) => <Trace key={t} dessin={dessin!} taille={t} />)}</div>
                  <EnPlace usage="menu" sujet={sujet ?? (nom.trim() || 'Entrée du menu')} dessin={(t) => <Trace dessin={dessin!} taille={t} />} />
                  <div role="status"><ul className="icone-bilan"><li><Icone nom="coche" taille={15} />{pluriel(lu.formes, 'forme gardée', 'formes gardées')}</li><li><Icone nom="coche" taille={15} />{retraits(lu.retires)}</li></ul></div>
                  {lu.retires.effets > 0 && <Alerte ton="attention" titre="Des effets ont été retirés"><p>Vérifiez que le dessin reste reconnaissable.</p></Alerte>}
                  {lu.allonge && <p className="aide">Ce dessin est très allongé : il paraîtra petit à côté des autres.</p>}
                  <ChoixPhrases label="Couleur" valeur={propres ? 'siennes' : 'application'} changer={(v) => setPropres(v === 'siennes')} options={[
                    { valeur: 'application', phrase: 'Celle de l\'application', aide: 'Suit le thème clair, le thème sombre et la couleur des boutons.' },
                    { valeur: 'siennes', phrase: 'Les siennes', aide: 'Pour un emblème dont les couleurs comptent.' },
                  ]} />
                  <ChampTexte label="Nom" requis valeur={nom} changer={setNom} invite="Emblème du magasin" aide="Sert à la retrouver." erreur={manque && !nom.trim() ? 'Donnez-lui un nom.' : null} />
                </section>
              )}
        </div>
      </div>
      <div className="icone-pied"><p className="formulaire-refus" role="status">{refus ?? fermee ?? ''}</p><Bouton onPress={retour ?? fermer}>Annuler</Bouton><Bouton variante="principal" isPending={occupe} empeche={fermee ?? (icone ? null : 'Donnez d\'abord un dessin SVG')} onPress={() => void ajouter()}>{verbe}</Bouton></div>
    </>
  );
}
function retraits({ code, liens, effets }: { code: number; liens: number; effets: number }): string {
  const l = [code && pluriel(code, 'morceau de code', 'morceaux de code'), liens && pluriel(liens, 'lien'), effets && pluriel(effets, 'effet (dégradé, ombre…)', 'effets (dégradés, ombres…)')].filter(Boolean);
  return l.length ? `Retiré : ${l.join(', ')}` : 'Rien à retirer';
}
