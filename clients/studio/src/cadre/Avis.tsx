// Avis du Studio Web au-dessus de la page : session expirée, panne, main reprise ou libre, saisie gardée, retrait du
// projet. Ils ne bougent pas quand la page se redessine.
import { useEffect, useState, type FormEvent } from 'react';
import { Alerte, Bouton, heure, LienBouton } from '../atelier/base';
import { agirSurLaMain, lectureDe, message, useWeb } from '../api/etat';
import { avisMain } from '../api/flux';
import { CLES, clientRequetes, useProjet } from '../api/requetes';
import { garder, gardee, saisir } from '../api/saisies';
import { appeler } from '../api/client';
import { cleFiche } from '../api/requetes';
import { useMagasin } from '../magasin';
import { essayerDeNouveau, etatSeance, seReconnecter } from './seance';

function Reconnexion() {
  const w = useWeb();
  const [dit, setDit] = useState<string | null>(null);
  const [fin, setFin] = useState(0);
  const [occupe, setOccupe] = useState(false);
  const [mdp, setMdp] = useState('');
  useEffect(() => {
    if (!fin) return undefined;
    const h = window.setTimeout(() => { setFin(0); setDit('Vous pouvez réessayer.'); }, Math.max(0, fin - Date.now()));
    return () => window.clearTimeout(h);
  }, [fin]);
  if (!w?.moi.motDePasse) return <p><a href={w?.moi.organisation ? '/connexion/organisation?suite=/' : '/connexion'} target="_blank" rel="noopener">Se reconnecter dans un autre onglet</a>, puis revenez ici.</p>;
  const envoyer = async (e: FormEvent) => {
    e.preventDefault();
    if (occupe || fin) return;
    if (!mdp) { setDit('Écrivez votre mot de passe.'); return; }
    setOccupe(true);
    const refus = await seReconnecter(mdp);
    setOccupe(false);
    if (!refus) return;
    setMdp('');
    if (refus.attente) { const t = Date.now() + refus.attente * 1000; setFin(t); setDit(`Trop d'essais. Vous pourrez réessayer à ${heure(new Date(Math.ceil(t / 60_000) * 60_000).toISOString())}.`); } else setDit(refus.texte);
  };
  return (
    <form className="reconnexion" noValidate onSubmit={envoyer}>
      <input type="text" autoComplete="username" value={w.moi.identifiant ?? ''} readOnly hidden />
      <div className="champ"><label className="champ-label" htmlFor="seance-mdp">Mot de passe de {w.moi.identifiant}</label>
        <input id="seance-mdp" className="champ-controle" type="password" autoComplete="current-password" maxLength={400} value={mdp} readOnly={Boolean(fin)} onChange={(e) => setMdp(e.target.value)} aria-invalid={dit ? true : undefined} aria-describedby="seance-aide" /></div>
      <Bouton type="submit" variante="principal" isPending={occupe} isDisabled={Boolean(fin)}>Se reconnecter</Bouton>
      <p id="seance-aide" className="aide" role="status">{dit ?? 'Oublié ? Copiez votre saisie, puis demandez un lien à l\'administrateur du studio.'}</p>
    </form>
  );
}

function SaisieGardee() {
  const w = useWeb()!;
  const g = useMagasin(gardee);
  const [refus, setRefus] = useState<string | null>(null);
  if (!g) return null;
  const libre = !lectureDe(w);
  const copier = <Bouton icone="copier" onPress={() => void navigator.clipboard.writeText(g.valeur)}>Copier le texte</Bouton>;
  const remettre = async () => {
    try {
      if (!w.main) await agirSurLaMain('prendre');
      const fiche = await appeler('GET', `/api/modele/element?${cleFiche(g.element)}`);
      clientRequetes.setQueryData(CLES.fiche(g.element), fiche);
      if (g.empreinteElement && fiche.empreinteElement !== g.empreinteElement) { setRefus('Cet élément a changé entre-temps : relisez-le, puis recopiez ce qui vous sert.'); return; }
      await saisir(g.element, g.suite ? { operations: [g.operation, ...[g.suite].flat()] } : g.operation, { libelle: g.libelle, valeur: g.valeur });
      garder(null);
    } catch (e) { setRefus((e as Error).message); }
  };
  return (
    <Alerte ton={libre ? 'info' : 'attention'} titre={libre ? 'La main est libre' : `${w.main?.nom ?? 'Une autre personne'} a repris la main`}
      actions={<>{libre && !refus && <Bouton variante="accent" onPress={() => void remettre()}>Prendre la main et remettre ma saisie</Bouton>}{copier}<Bouton variante="nu" onPress={() => garder(null)}>Ne pas la garder</Bouton></>}>
      <p>{refus ?? (libre ? 'Votre saisie gardée peut rejoindre le brouillon.' : 'Votre dernière saisie n\'est pas dans le brouillon : elle est gardée ici, et pourra être remise dès que la main sera libre.')}</p>
      <blockquote className="extrait"><small>{g.libelle}</small>{g.valeur}</blockquote>
    </Alerte>
  );
}

export function Avis() {
  const w = useWeb();
  const s = useMagasin(etatSeance);
  const main = useMagasin(avisMain);
  const m = useMagasin(message);
  const enAttente = useMagasin(gardee);
  const etapes = useProjet().data?.brouillon?.etapes ?? 0;
  useEffect(() => {
    if (!s.revenue) return undefined;
    const h = window.setTimeout(() => etatSeance.poser((e) => ({ ...e, revenue: null })), 8000);
    return () => window.clearTimeout(h);
  }, [s.revenue]);
  const garde = etapes ? (etapes > 1 ? `Vos ${etapes} étapes sont` : 'Votre étape est') + ' dans le brouillon. ' : '';
  return (
    <div className="avis">
      {s.expiree && <Alerte ton="attention" titre="Votre session a expiré"><p>{garde}Ce que vous étiez en train d'écrire reste ici, et sera enregistré après la connexion.</p><Reconnexion /></Alerte>}
      {s.panne && <Alerte ton="erreur" titre="Le studio ne répond plus" actions={<Bouton onPress={() => void essayerDeNouveau()}>Réessayer maintenant</Bouton>}><p>{garde}Ce que vous êtes en train d'écrire reste sur cette page : ne la fermez pas. Nouvel essai toutes les 10 secondes ; la saisie partira d'elle-même au retour du service.</p></Alerte>}
      {s.revenue && <Alerte ton="succes" titre={s.revenue === 'session' ? 'Vous êtes reconnecté' : 'Le studio répond de nouveau'}><p>Votre saisie est là où vous l'aviez laissée.</p></Alerte>}
      {w?.retire && <Alerte ton="attention" titre="Vous n'êtes plus membre de ce projet" actions={<LienBouton href="/">Aller à mes projets</LienBouton>}><p>Un responsable vous en a retiré. Ce que vous avez enregistré est gardé dans le projet. Pour y revenir, demandez à un responsable de vous y ajouter.</p></Alerte>}
      {w && !w.retire && enAttente && <SaisieGardee />}
      {w && !w.retire && !enAttente && main?.sorte === 'reprise' && w.main && w.main.id !== w.moi.id && <Alerte ton="attention" titre={`${main.qui.nom} a repris la main à ${heure(main.le!)}`} fermer={() => avisMain.poser(null)}><p>Rien n'est perdu : ce que vous avez enregistré est dans le brouillon. Un avis s'affichera ici quand la main se libérera.</p></Alerte>}
      {w && !w.retire && !enAttente && main?.sorte === 'libre' && !w.main && w.droit !== 'lecteur' && (
        <Alerte titre={main.cause === 'liberee' ? 'La main est libre' : `${main.qui.nom} a rendu la main`} fermer={() => avisMain.poser(null)} actions={<Bouton variante="accent" onPress={() => void agirSurLaMain('prendre').then(() => avisMain.poser(null))}>Prendre la main</Bouton>}><p>Vous pouvez continuer à partir de là.</p></Alerte>
      )}
      {m && <Alerte ton={m.ton} titre={m.titre} fermer={() => message.poser(null)}>{m.texte && <p>{m.texte}</p>}{m.liens?.map((l) => <a key={l.href} href={l.href}>{l.libelle}</a>)}{m.detail && <details className="technique"><summary>{m.detail.titre}</summary><p>{m.detail.texte}</p></details>}</Alerte>}
    </div>
  );
}
