// « Effet sur les données » : ce que devient l'application en service, et les questions auxquelles seul l'analyste
// répond. Le même contenu sert la relecture d'un brouillon et la préparation d'une version.
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { appeler } from '../../api/client';
import { rangerReponse } from '../../api/requetes';
import { Alerte, Bouton, date, Marque, pluriel, Replie, Silhouette, Vide } from '../../atelier/base';
import { ChampChoix, ChampTexte, ChoixPhrases, lireTexte } from '../../atelier/champs';
import { nomRetenu, retenirNom } from '../../metier/analyste';

/** `brouillon` : le brouillon relu ; `projet` : la version qu'on prépare. */
export type EtatJuge = 'brouillon' | 'projet';
export const cleMiseAJour = (etat: EtatJuge) => ['mise-a-jour', etat];
export const useMiseAJour = (etat: EtatJuge, enabled = true) => useQuery({ queryKey: cleMiseAJour(etat), queryFn: () => appeler<any>('GET', `/api/mise-a-jour?etat=${etat}`), refetchOnMount: 'always', enabled });

export const decisionsAPrendre = (n: number) => `${pluriel(n, 'décision')} à prendre`;
/** « 4 décisions à prendre, 2 changements automatiques, aucune perte ». */
export function resumeDeLEffet(m: any): string {
  if (!m.questions.length && !m.automatiques.length) return 'Aucun effet sur les données';
  const pertes = m.questions.filter((q: any) => q.decision?.perte).length;
  return [m.enAttente ? decisionsAPrendre(m.enAttente) : m.questions.length ? 'Tout est décidé' : 'Rien à décider', m.automatiques.length ? pluriel(m.automatiques.length, 'changement automatique', 'changements automatiques') : 'aucun changement automatique', pertes ? pluriel(pertes, 'perte de données', 'pertes de données') : 'aucune perte'].join(', ');
}

const Circuit = ({ version, etapes }: { version: string; etapes: any[] }) => <div><p className="aide">Version {version}</p><ol className="lignes">{etapes.map((e, i) => <li key={i}>{e.libelle} {e.neuf && <Marque ton="ajoute">Nouvelle</Marque>}</li>)}</ol></div>;

function Question({ q, m, etat, par, fermee }: { q: any; m: any; etat: EtatJuge; par: string; fermee: string | null }) {
  const [ouverte, setOuverte] = useState(false);
  const [choix, setChoix] = useState<string | null>(q.choix.length === 1 ? q.choix[0].choix : null);
  const [valeur, setValeur] = useState<any>(null);
  const [perte, setPerte] = useState(false);
  const [refus, setRefus] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);
  const c = q.choix.find((x: any) => x.choix === choix);
  const d = q.decision;
  const modifier = () => { setOuverte(true); setChoix(d.choix); setValeur(d.valeur ?? null); };
  const decider = async (confirmePerte: boolean) => {
    if (c.perte && !confirmePerte) { setPerte(true); return; }
    let v = valeur;
    if (c.saisie?.champ === 'number') { const lu = lireTexte(String(valeur), { type: 'nombre', requis: true }); if (lu.erreur) { setRefus(lu.erreur); return; } v = lu.valeur; }
    setRefus(null);
    setOccupe(true);
    try {
      retenirNom(par);
      await rangerReponse(cleMiseAJour(etat), await appeler('POST', '/api/mise-a-jour/decider', { etat, question: q.id, choix: c.choix, ...(c.saisie ? { valeur: v } : {}), confirmePerte, par }));
      setOuverte(false);
      setPerte(false);
    } catch (e) { setPerte(false); setRefus((e as Error).message); } finally { setOccupe(false); }
  };
  return (
    <article className="changement" aria-label={q.texte}>
      <h3>{q.texte} <Marque ton={!d ? 'modifie' : d.perte ? 'retire' : 'ajoute'}>{!d ? 'À décider' : d.perte ? 'Perte' : 'Décidé'}</Marque></h3>
      {q.touches !== null && <p className="aide">{q.touches ? pluriel(q.touches, 'enregistrement concerné', 'enregistrements concernés') : 'Aucun enregistrement concerné'}</p>}
      {q.circuits && <div className="avant-apres"><Circuit version={m.enService.version} etapes={q.circuits.avant} /><Circuit version="à venir" etapes={q.circuits.apres} /></div>}
      {d && !ouverte ? <div className="ligne-regle"><div><p><strong>{d.texte}</strong></p><p className="aide">Décidé par {d.par}, le {date(d.le)}</p></div>{!fermee && <Bouton petit onPress={modifier}>Modifier</Bouton>}</div>
        : fermee ? <p className="aide">En lecture : {fermee}</p> : (
          <>
            <ChoixPhrases label="Que deviennent ces données ?" valeur={choix ?? ''} options={q.choix.map((x: any) => ({ valeur: x.choix, phrase: <>{x.titre}{x.perte ? ' (perte)' : x.propose ? ' (proposé)' : ''}</>, aide: x.detail }))} changer={(x) => { setChoix(x); setValeur(null); setPerte(false); setRefus(null); }} />
            {c?.saisie && (c.saisie.options || c.saisie.champ === 'boolean'
              ? <><ChampChoix label={c.saisie.libelle} valeur={valeur} options={c.saisie.options ?? [{ valeur: true, libelle: 'Oui' }, { valeur: false, libelle: 'Non' }]} changer={setValeur} />{c.saisie.options?.length === 0 && <p className="aide">Aucune relation ne mène à une structure : prenez un autre choix.</p>}</>
              : <ChampTexte label={c.saisie.libelle} type={{ number: 'nombre', date: 'date', time: 'heure', 'datetime-local': 'dateHeure' }[c.saisie.champ as string] as any ?? 'texte'} valeur={valeur === null ? '' : String(valeur)} changer={setValeur} />)}
            {refus && <p className="est-faute" role="alert">{refus}</p>}
            {perte ? (
              <Alerte ton="erreur" titre={`${c.titre} ?`} actions={<><Bouton variante="danger" isPending={occupe} onPress={() => void decider(true)}>{c.titre}</Bouton><Bouton autoFocus onPress={() => setPerte(false)}>Annuler</Bouton></>}><p>Après la mise en service, seule la sauvegarde faite juste avant permettrait de retrouver ces données.</p></Alerte>
            ) : <div className="gestes"><Bouton isPending={occupe} empeche={!c ? 'Choisissez d\'abord une réponse.' : c.saisie && (valeur === null || valeur === '') ? 'Donnez d\'abord la valeur.' : null} onPress={() => void decider(false)}>{c?.perte ? `${c.titre}…` : 'Confirmer ce choix'}</Bouton>{d && <Bouton variante="nu" onPress={() => { setOuverte(false); setRefus(null); }}>Garder la réponse actuelle</Bouton>}</div>}
          </>
        )}
    </article>
  );
}

export function EffetDonnees({ etat, fermee }: { etat: EtatJuge; fermee: string | null }) {
  const { data: m, error } = useMiseAJour(etat);
  const [par, setPar] = useState(nomRetenu);
  if (error) return <Alerte ton="attention" titre="Effet inconnu"><p>{(error as Error).message}</p></Alerte>;
  if (!m) return <Silhouette annonce="Calcul de l'effet sur les données…" />;
  if (!m.enService) return <Vide titre="Aucune version en service"><p>La première version part d'une base vide : il n'y a pas de données à reprendre.</p></Vide>;
  return (
    <div className="effet-donnees">
      <h3>{resumeDeLEffet(m)}</h3>
      <p className="aide">Par rapport à la version {m.enService.version}, en service depuis le {date(m.enService.depuis)}. {m.questions.length > 0 && (m.repetition ? `Nombres relevés le ${date(m.repetition.le)}, lors d'un essai sur une copie des données.` : 'Aucun essai n\'a encore été fait sur une copie des données : le studio ne peut donc pas dire combien d\'enregistrements sont touchés. Vous pouvez décider quand même.')}</p>
      {m.questions.length > 0 && !m.acteur && !fermee && <ChampTexte label="Votre nom" valeur={par} changer={setPar} aide="Gardé avec chaque décision" />}
      {m.questions.map((q: any) => <Question key={q.id} q={q} m={m} etat={etat} par={par} fermee={fermee} />)}
      {m.automatiques.length > 0 && <section><h3>Automatique</h3><ul className="lignes">{m.automatiques.map((t: string) => <li key={t}>{t}</li>)}</ul></section>}
      {m.sansEffet.length > 0 && <Replie titre="Sans effet sur les données" niveau={4} resume={pluriel(m.sansEffet.length, 'changement')}><ul className="lignes">{m.sansEffet.map((t: string) => <li key={t}>{t}</li>)}</ul></Replie>}
    </div>
  );
}
