// Créer un objet depuis ce qu'on tient déjà : un tableau, ou un formulaire PDF à champs (docs/refonte-studio-defar.md,
// section 6.2, points 4 et 5 ; maquette UX-P). Le studio lit et devine la sorte de chaque colonne ; l'analyste corrige, voit
// ce que la proposition contiendra, puis tout part en une proposition à relire. L'assistant n'y prend aucune part.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { appeler } from '../../api/client';
import { useIndex } from '../../api/requetes';
import type { Operation } from '../../api/types';
import { Alerte, Bouton, LienBouton, Marque, pluriel } from '../../atelier/base';
import { Case, ChampChoix, ChampTexte, type Option } from '../../atelier/champs';
import { useLecture } from '../../atelier/saisie';
import { noterEnCours } from '../../cadre/route';
import { useWeb } from '../../api/etat';
import { Decision, Page } from '../../gabarits';
import { confierALAssistant } from '../../metier/assistant';
import { enBase64 } from '../../metier/fichiers';
import { ChampFichier, type Depot } from '../../metier/Depot';
import { auPluriel, nomDeChamp, nomDObjet, valeursDuTexte } from '../../metier/noms';
import { optionsDeType } from '../../metier/objets';
import { proposer as envoyerProposition } from '../../metier/proposer';

export type Source = 'tableau' | 'formulaire';
interface Sorte { type?: string; enum?: string; multiline?: boolean; nouvelleListe?: boolean; lien?: string; visa?: boolean }
interface Colonne { titre: string; label: string; sorte: Sorte; requis: boolean; raison: string; devine?: boolean; pris: boolean; valeurs?: string[]; champ?: string }
interface PagePdf { page: number; cadre: [number, number, number, number]; champs: { numero: number; rect: [number, number, number, number] }[] }
interface Lecture { colonnes: Colonne[]; lignes?: number; feuille?: string; feuilles?: string[]; pages?: PagePdf[]; nombreDePages?: number; objets: { cible: string; label: string; dans?: string }[]; listes: { nom: string; label: string }[] }
/** Une ligne à vérifier : ce qui est lu, et le texte des valeurs d'une liste, une par ligne. */
interface Ligne extends Colonne { cle: number; texteValeurs: string }

const TEXTE: Sorte = { type: 'text' };
const TEXTE_LONG: Sorte = { type: 'text', multiline: true };
const LISTE: Sorte = { nouvelleListe: true };
const VISA: Sorte = { visa: true };
const phrase = (t: string) => `${t.charAt(0).toUpperCase()}${t.slice(1)}`.replace(/([^.!?…])$/, '$1.');
const adresse = (module: string, source?: Source) => `#/modele/objets/${module}${source ? `?depuis=${source}` : ''}`;

// ---- Lire ---------------------------------------------------------------------------------------------------------

interface Entree { texte: string; fichier: { nom: string; contenu: string } | null; titres: boolean }
const nomDuFichier = (nom: string) => { const t = nom.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').replace(/\s*\(\d+\)$/, '').trim(); return t.charAt(0).toUpperCase() + t.slice(1); };

function LireTableau({ module, entree, poser, lire }: { module: string; entree: Entree; poser: (e: Partial<Entree>) => void; lire: () => Promise<void> }) {
  const [refus, setRefus] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);
  const choisir = async (f: File | undefined) => {
    setRefus(null);
    if (!f) { poser({ fichier: null }); return; }
    if (f.size > 1024 * 1024) { poser({ fichier: null }); setRefus('Ce fichier dépasse 1 Mio. Quelques lignes suffisent : copiez-les et collez-les ici.'); return; }
    try { poser({ fichier: { nom: f.name, contenu: await enBase64(f) }, texte: '' }); } catch (e) { setRefus(phrase((e as Error).message)); }
  };
  const partir = async () => { setOccupe(true); setRefus(null); try { await lire(); } catch (e) { setRefus(phrase((e as Error).message)); setOccupe(false); } };
  return (
    <Page titre="Créer un objet depuis un tableau" phrase="Copiez les cellules dans Excel, titres compris, et collez-les ici. Quelques lignes suffisent.">
      <div className="existant">
        <div className="existant-colle"><ChampTexte type="zone" label="Cellules collées" valeur={entree.texte} focus changer={(texte) => poser({ texte, ...(texte.trim() ? { fichier: null } : {}) })} aide="Les valeurs servent à deviner la sorte de chaque colonne, puis sont oubliées, sauf si vous gardez les lignes comme données d'essai à l'étape suivante." /></div>
        <div className="champ">
          <label className="champ-label" htmlFor="fichier-tableau">Ou un fichier</label>
          <input id="fichier-tableau" type="file" accept=".xlsx,.csv,.tsv,.txt" className="champ-controle" aria-describedby="fichier-tableau-a" onChange={(e) => void choisir(e.target.files?.[0])} />
          <p id="fichier-tableau-a" className="aide">Excel (.xlsx) ou CSV. S'il a plusieurs feuilles, vous choisirez laquelle.{entree.fichier && <span role="status"> Choisi : {entree.fichier.nom}.</span>}</p>
        </div>
        <Case label="La première ligne donne les titres" valeur={entree.titres} changer={(titres) => poser({ titres })} />
        {refus && <p className="champ-erreur" role="alert">{refus}</p>}
        <div className="gestes">
          <Bouton variante="principal" isPending={occupe} empeche={!entree.texte.trim() && !entree.fichier ? 'Collez des cellules, ou choisissez un fichier' : null} onPress={() => void partir()}>Lire le tableau</Bouton>
          <LienBouton href={adresse(module)} variante="nu">Annuler</LienBouton>
        </div>
      </div>
    </Page>
  );
}

function LireFormulaire({ module, lire, sansChamp }: { module: string; lire: (d: Depot) => Promise<void>; sansChamp: number | null }) {
  const [depot, setDepot] = useState<Depot | null>(null);
  const [refus, setRefus] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);
  const w = useWeb();
  const assistant = !w || Boolean(w.assistant);
  const partir = async () => { setOccupe(true); setRefus(null); try { await lire(depot!); } catch (e) { setRefus(phrase((e as Error).message)); } setOccupe(false); };
  return (
    <Page titre="Créer un objet depuis un formulaire" phrase="Choisissez un PDF à champs : celui qu'on remplit directement à l'écran.">
      <div className="existant">
        <ChampFichier label="Formulaire" sorte="gabarit" module={module} accept=".pdf,application/pdf" erreur={refus} changer={(d) => { setDepot(d); setRefus(null); }} aide="5 Mio au plus. Il est lu par le studio, sans l'assistant." />
        {sansChamp !== null && (
          <Alerte titre="Ce PDF n'a aucun champ à remplir" actions={<><LienBouton href={adresse(module, 'tableau')}>Passer par un tableau</LienBouton>{assistant && <Bouton onPress={() => confierALAssistant({ demande: 'Décrire l\'objet de ce formulaire, avec ses renseignements et ses écrans. Il demande : ', suite: false, mode: 'proposer' })}>Confier à l'assistant…</Bouton>}</>}>
            <p>C'est un texte ou un scan. {assistant ? 'Trois' : 'Deux'} façons de continuer :</p>
            <ul className="lignes">
              <li>l'exporter à nouveau avec ses champs, depuis le logiciel qui l'a produit ;</li>
              <li>écrire un titre de colonne par renseignement dans un tableau, et passer par lui{assistant ? ' ;' : '.'}</li>
              {assistant && <li>le décrire à l'assistant, s'il est public ou fictif. Jamais un document qui porte de vraies personnes.</li>}
            </ul>
          </Alerte>
        )}
        <div className="gestes">
          <Bouton variante="principal" isPending={occupe} empeche={depot ? null : 'Choisissez un PDF'} onPress={() => void partir()}>Lire le formulaire</Bouton>
          <LienBouton href={adresse(module)} variante="nu">Annuler</LienBouton>
        </div>
      </div>
    </Page>
  );
}

// ---- Vérifier -----------------------------------------------------------------------------------------------------

/** Plan d'une page : chaque champ à sa place, sous le numéro de sa ligne. */
function Plan({ page, lignes, nom, plusieurs }: { page: PagePdf; lignes: Ligne[]; nom: string; plusieurs: boolean }) {
  const [x0, bas, l, hauteur] = page.cadre;
  // Le bas de la feuille sans champ n'apprend rien : le plan s'arrête un peu après le dernier.
  const y0 = Math.max(bas, Math.min(...page.champs.map((c) => c.rect[1])) - hauteur * 0.06);
  const h = bas + hauteur - y0;
  return (
    <figure className="plan-pdf">
      <div className="plan-pdf-page" style={{ aspectRatio: `${l} / ${h}` }} role="img" aria-label={`Plan de la page ${page.page} : ${pluriel(page.champs.length, 'champ')} à leur place, repérés par leur numéro`}>
        {page.champs.map(({ numero, rect: [x, y, w, k] }) => (
          <span key={numero} className={`plan-pdf-champ${lignes[numero - 1]?.sorte.visa ? ' est-visa' : ''}${lignes[numero - 1]?.pris ? '' : ' est-ecarte'}`} style={{ left: `${((x - x0) / l) * 100}%`, top: `${(1 - (y - y0 + k) / h) * 100}%`, width: `${(w / l) * 100}%`, height: `${(k / h) * 100}%` }}><b>{numero}</b></span>
        ))}
      </div>
      <figcaption className="aide">{nom}{plusieurs || page.page > 1 ? `, page ${page.page}` : ''} : chaque champ à sa place, avec son numéro</figcaption>
    </figure>
  );
}

function Verifier({ module, source, lecture, document, propose, tableau, revenir, changerFeuille }: { module: string; source: Source; lecture: Lecture; document: Depot | null; propose: string; /** Ce qui a été collé ou choisi, pour en garder les lignes. */ tableau?: Record<string, unknown>; revenir: () => void; changerFeuille?: (f: string) => void }) {
  const pdf = source === 'formulaire';
  const { data: index } = useIndex();
  const fermee = useLecture();
  const [objet, setObjet] = useState(propose);
  const [lignes, setLignes] = useState<Ligne[]>(() => lecture.colonnes.map((c, cle) => ({ ...c, cle, texteValeurs: (c.valeurs ?? []).join('\n') })));
  const [ecrans, setEcrans] = useState(true);
  const [garder, setGarder] = useState(true);
  const [essai, setEssai] = useState(false);
  const [occupe, setOccupe] = useState(false);
  const [refus, setRefus] = useState<{ message: string; champ: string | null } | null>(null);
  const [fautes, setFautes] = useState<Record<string, string>>({});
  const zone = useRef<HTMLDivElement>(null);
  useEffect(() => { noterEnCours('depuis-existant', pdf ? 'Objet lu dans le formulaire' : 'Objet lu dans le tableau'); return () => noterEnCours('depuis-existant', null); }, [pdf]);

  const poser = (cle: number, d: Partial<Ligne>) => { setRefus(null); setFautes({}); setLignes((l) => l.map((x) => (x.cle === cle ? { ...x, ...d } : x))); };
  /** Une colonne changée en liste reprend les valeurs qu'elle a dans le tableau. */
  const changerSorte = (l: Ligne, sorte: Sorte) => {
    poser(l.cle, { sorte, devine: false, ...(sorte.nouvelleListe && !l.texteValeurs ? { texteValeurs: (l.valeurs ?? []).join('\n') } : {}) });
    if (!sorte.nouvelleListe || l.texteValeurs || l.valeurs?.length || !tableau) return;
    appeler<{ valeurs: string[] }>('POST', '/api/objets/lire', { module, ...tableau, valeursDe: l.titre })
      .then(({ valeurs }) => setLignes((x) => x.map((y) => (y.cle === l.cle && !y.texteValeurs ? { ...y, texteValeurs: valeurs.join('\n') } : y))))
      .catch(() => {}); // les valeurs se saisissent à la main
  };
  const sortes: Option[] = [
    { valeur: TEXTE, libelle: 'Texte' }, { valeur: TEXTE_LONG, libelle: 'Texte long' },
    ...optionsDeType(lecture.listes).slice(1),
    { valeur: LISTE, libelle: 'Nouvelle liste' },
    ...lecture.objets.map((o) => ({ valeur: { lien: o.cible }, libelle: `Lien vers ${o.label}`, detail: o.dans ?? 'Un autre objet de ce module' })),
    ...(pdf ? [{ valeur: VISA, libelle: 'Visa ou signature', detail: 'Une étape de validation, pas un renseignement' }] : []),
  ];
  const mot = (s: Sorte) => (s.visa ? 'visa' : s.nouvelleListe ? 'liste de choix' : (sortes.find((o) => JSON.stringify(o.valeur) === JSON.stringify(s))?.libelle ?? '').replace(/^\p{Lu}/u, (m) => (s.lien || !s.enum ? m.toLowerCase() : m)));

  const prises = lignes.filter((l) => l.pris);
  const champs = prises.filter((l) => !l.sorte.visa);
  const visas = prises.filter((l) => l.sorte.visa);
  const listes = champs.filter((l) => l.sorte.nouvelleListe);
  const devines = prises.filter((l) => l.devine && !l.sorte.visa);

  const proposer = async () => {
    const f: Record<string, string> = {};
    if (!objet.trim()) f.objet = 'Ce champ est obligatoire.';
    for (const l of champs) {
      if (!l.label.trim()) f[`n${l.cle}`] = 'Donnez-lui un nom.';
      if (l.sorte.nouvelleListe && !valeursDuTexte(l.texteValeurs).length) f[`v${l.cle}`] = 'Écrivez au moins une valeur.';
    }
    setFautes(f);
    if (Object.keys(f).length) { requestAnimationFrame(() => zone.current?.querySelector<HTMLElement>('[aria-invalid="true"], [data-invalid] button')?.focus()); return; }
    setOccupe(true);
    setRefus(null);
    try {
      const m = index?.modules.find((x) => x.nom === module);
      const types = [...(m?.entites ?? []).map((e) => e.nom), ...lecture.listes.map((l) => l.nom)];
      const nom = nomDObjet(objet, types);
      types.push(nom);
      const membres: string[] = [];
      const envoyees = prises.map((l) => {
        const membre = nomDeChamp(l.label || l.titre, membres);
        membres.push(membre);
        const base = { titre: l.titre, nom: membre, label: l.label.trim(), sorte: l.sorte, requis: l.requis && !l.sorte.visa, raison: l.raison, ...(l.devine || l.sorte.visa ? { devine: true } : {}), ...(l.champ ? { champ: l.champ, choixDuChamp: l.valeurs } : {}) };
        if (!l.sorte.nouvelleListe) return base;
        const liste = nomDObjet(l.label, types);
        types.push(liste);
        return { ...base, liste, valeurs: valeursDuTexte(l.texteValeurs) };
      });
      const r = await appeler<{ operations: Operation[]; remarques: string[]; refus: { message: string; champ: string | null } | null }>('POST', '/api/objets/preparer', {
        module, objet: { nom, label: objet.trim(), pluriel: auPluriel(objet) }, lignes: envoyees, ecrans, ...(essai && tableau ? { essai: tableau } : {}),
        ...(pdf && garder && document ? { document: { depot: document.depot, fichier: document.nom }, vides: lignes.filter((l) => !l.pris && l.champ !== 'signature').map((l) => l.titre) } : {}),
      });
      if (r.refus) { setRefus(r.refus); setOccupe(false); return; }
      const demande = `Créer « ${objet.trim()} » depuis ${pdf ? 'un formulaire PDF' : 'un tableau'}`;
      await envoyerProposition(demande, [{ module }, { application: true }], r.operations, { remarques: r.remarques, fermer: () => noterEnCours('depuis-existant', null) });
    } catch (e) { setRefus({ message: phrase((e as Error).message), champ: null }); setOccupe(false); }
  };

  const nombre = lecture.colonnes.length;
  const quoi = pdf ? 'champ' : 'colonne';
  const entete: [string, string][] = [['', pdf ? 'Champ du PDF' : 'Colonne'], ['nom', 'Nom à l\'écran'], ['sorte', 'Sorte'], ['requis', 'Obligatoire']];
  const changements = (
    <div ref={zone} className="verifier">
      {lecture.pages?.map((p) => <Plan key={p.page} page={p} lignes={lignes} nom={document?.nom ?? 'Formulaire'} plusieurs={lecture.pages!.length > 1} />)}
      <div className="verifier-objet">
        <ChampTexte label={pdf ? 'Ce formulaire décrit' : 'Une ligne décrit'} requis valeur={objet} erreur={fautes.objet ?? (refus?.champ === 'objet' ? refus.message : null)} focus={!propose} invite={pdf ? 'Demande de travaux' : 'Équipement'} changer={(x) => { setObjet(x); setFautes({}); setRefus(null); }} />
        {changerFeuille && lecture.feuilles!.length > 1 && <ChampChoix label="Feuille" valeur={lecture.feuille} options={lecture.feuilles!.map((f) => ({ valeur: f, libelle: f }))} changer={changerFeuille} />}
      </div>
      <div className="tableau-cadre" tabIndex={-1}>
        <table className="tableau est-a-verifier">
          <caption className="sr">{pdf ? 'Champs du formulaire' : 'Colonnes du tableau'}</caption>
          <thead><tr>{entete.map(([cle, t]) => <th key={t} scope="col" className={cle ? `est-${cle}` : undefined}>{t}</th>)}</tr></thead>
          <tbody>{lignes.map((l) => {
            const nom = l.label || l.titre;
            return (
              <tr key={l.cle} className={l.pris ? undefined : 'est-ecarte'}>
                <th scope="row"><Case label={<span className="verifier-titre">{pdf ? `${l.cle + 1}. ` : ''}{l.titre}</span>} valeur={l.pris} changer={(pris) => poser(l.cle, { pris })} /><small>{l.devine && <Marque ton="modifie">deviné</Marque>} {l.raison.replace(/« /g, '«\u00a0').replace(/ »/g, '\u00a0»')}</small></th>
                <td data-titre="Nom à l'écran">{!l.pris ? l.label : <ChampTexte label={`Nom à l'écran de « ${l.titre} »`} labelCache valeur={l.label} erreur={fautes[`n${l.cle}`] ?? (refus?.champ === l.titre ? refus.message : null)} changer={(label) => poser(l.cle, { label })} />}</td>
                <td data-titre="Sorte">
                  <ChampChoix label={`Sorte de « ${nom} »`} labelCache valeur={l.sorte} options={sortes} lecture={!l.pris} changer={(sorte) => changerSorte(l, sorte)} />
                  {l.pris && l.sorte.nouvelleListe && <ChampTexte type="zone" label="Choix, un par ligne" valeur={l.texteValeurs} erreur={fautes[`v${l.cle}`]} changer={(texteValeurs) => poser(l.cle, { texteValeurs })} />}
                </td>
                <td data-titre="Obligatoire" className="est-requis">{!l.pris ? null : l.sorte.visa ? <small>sans objet</small> : <Case label={`« ${nom} » est obligatoire`} labelCache valeur={l.requis} changer={(requis) => poser(l.cle, { requis })} />}</td>
              </tr>
            );
          })}</tbody>
        </table>
      </div>
      <div className="verifier-options">
        <Case label="Créer aussi une liste et une fiche" valeur={ecrans} changer={setEcrans} />
        {tableau && (lecture.lignes ?? 0) > 0 && <Case label={`Garder ${lecture.lignes! > 1 ? `ces ${Math.min(lecture.lignes!, 50)} lignes` : 'cette ligne'} comme données d'essai`} valeur={essai} changer={setEssai} />}
        {essai && <p className="aide">Seulement si elles sont inventées ou publiques : elles restent dans le projet, et l'assistant peut les lire.</p>}
        {pdf && <Case label="Garder ce PDF comme document à remplir" valeur={garder} changer={setGarder} />}
      </div>
    </div>
  );
  const contenu: [string, ReactNode][] = [
    ['objet', <><strong>1 objet, {pluriel(champs.length, 'renseignement')}</strong>{listes.length > 0 && <>, et {listes.length > 1 ? 'les listes' : 'la liste'} {listes.map((l) => `« ${l.label || l.titre} »`).join(', ')}</>}</>],
    ...(ecrans ? [['ecrans', <><strong>2 écrans</strong> : une liste et une fiche</>] as [string, ReactNode]] : []),
    ...(essai ? [['essai', <><strong>{pluriel(Math.min(lecture.lignes!, 50), 'enregistrement')} d'essai</strong>, tirés de vos lignes</>] as [string, ReactNode]] : []),
    ...(pdf && garder ? [['document', <><strong>1 document</strong> : le PDF d'origine, que l'application saura remplir</>] as [string, ReactNode]] : []),
    ...(visas.length ? [['visas', <><strong>{pluriel(visas.length, 'étape')} à décider</strong>, dans « Besoin » : qui donne {visas.map((v) => `« ${v.label || v.titre} »`).join(', puis ')} ?</>] as [string, ReactNode]] : []),
    ['hypotheses', devines.length ? <><strong>{pluriel(devines.length, 'hypothèse')}</strong> à confirmer : ce qui est marqué « deviné » et que vous n'avez pas changé</> : 'Aucune hypothèse : rien n\'est resté deviné'],
    ['droits', `Aucun droit : personne n'ouvre ${ecrans ? 'ces écrans' : 'cet objet'} tant que vous n'avez pas choisi les rôles`],
  ];
  return (
    <div className="existant-decision">
      <Decision titre={pdf ? 'Vérifier les champs du formulaire' : 'Vérifier les colonnes'}
        phrase={pdf ? `${pluriel(nombre, 'champ trouvé', 'champs trouvés')} dans le PDF, sans l'assistant. Le texte imprimé autour n'est pas lu.` : `${pluriel(nombre, 'colonne')} et ${pluriel(lecture.lignes ?? 0, 'ligne lue', 'lignes lues')}. Les sortes sont devinées d'après les valeurs : corrigez ce qui ne va pas.`}
        changements={changements} titreEffet="Ce que la proposition contiendra"
        effet={<>
          <h2>Ce que la proposition contiendra</h2>
          <div className="bloc-lu"><p>{objet.trim() || 'Objet sans nom'}</p><ul>{champs.map((l) => <li key={l.cle}><span>{l.label || l.titre}{!l.requis && <small> facultatif</small>}</span><small>{mot(l.sorte)}</small></li>)}</ul></div>
          <ul className="lignes">{contenu.map(([cle, c]) => <li key={cle}>{c}</li>)}</ul>
        </>}
        compte={refus ? <span className="champ-erreur" role="alert">{refus.champ && refus.champ !== 'objet' ? `« ${refus.champ} » : ` : ''}{phrase(refus.message)}</span> : `${prises.length} ${quoi}${prises.length > 1 ? 's' : ''} sur ${nombre}. Rien n'est encore écrit.`}
        decision={<><Bouton onPress={revenir}>Revenir</Bouton><Bouton variante="principal" isPending={occupe} empeche={fermee ?? (champs.length ? null : 'Gardez au moins un renseignement')} onPress={() => void proposer()}>Préparer la proposition</Bouton></>} />
    </div>
  );
}

// ---- Page ---------------------------------------------------------------------------------------------------------

export default function DepuisExistant({ module, source }: { module: string; source: Source }) {
  const fermee = useLecture();
  const [entree, setEntree] = useState<Entree>({ texte: '', fichier: null, titres: true });
  const [lu, setLu] = useState<{ n: number; lecture: Lecture; document: Depot | null; propose: string; tableau?: Record<string, unknown> } | null>(null);
  const [sansChamp, setSansChamp] = useState<number | null>(null);
  const n = useRef(0);
  const montrer = (lecture: Lecture, document: Depot | null, propose: string, tableau?: Record<string, unknown>) => { n.current += 1; setLu({ n: n.current, lecture, document, propose, tableau }); };
  const lireTableau = async (feuille?: string) => {
    const tableau = { titres: entree.titres, ...(entree.fichier ? { fichier: entree.fichier, feuille } : { texte: entree.texte }) };
    const r = await appeler<Lecture>('POST', '/api/objets/lire', { module, ...tableau });
    montrer(r, null, entree.fichier ? nomDuFichier(entree.fichier.nom) : '', tableau);
  };
  const lireFormulaire = async (d: Depot) => {
    const r = await appeler<Lecture>('POST', '/api/objets/lire', { module, depot: d.depot });
    if (r.colonnes.length) montrer(r, d, nomDuFichier(d.nom)); else setSansChamp(r.nombreDePages ?? 0);
  };
  if (fermee) return <Page titre="Créer un objet"><Alerte titre="Ce projet s'ouvre en lecture"><p>{fermee}</p></Alerte></Page>;
  if (lu) return <Verifier key={lu.n} module={module} source={source} lecture={lu.lecture} document={lu.document} propose={lu.propose} tableau={lu.tableau} revenir={() => setLu(null)} {...(lu.lecture.feuilles ? { changerFeuille: (f: string) => void lireTableau(f) } : {})} />;
  return source === 'tableau' ? <LireTableau module={module} entree={entree} poser={(e) => setEntree((x) => ({ ...x, ...e }))} lire={() => lireTableau()} /> : <LireFormulaire module={module} lire={lireFormulaire} sansChamp={sansChamp} />;
}
