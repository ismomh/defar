// Scénarios rejoués sur la proposition telle qu'elle se compose : ceux qui ne passent plus et le choix qui en est la
// cause, les nouveaux, ceux qui échouaient déjà.
import { adresseDe } from '../../../../../src/studio/adresses.js';
import { Alerte, LienBouton, Marque, pluriel, Replie, Silhouette, Vide } from '../../atelier/base';
import { nomDeLigne, type Decisions } from '../../metier/revue';

interface Props { requete: { data?: any; error: unknown; isPlaceholderData?: boolean }; lignes: any[]; decisions: Decisions; vide?: boolean }

/** Fait voir une ligne de la revue, et y met le focus. */
export function allerALaLigne(indice: number) {
  const l = document.getElementById(`ligne-${indice}`);
  l?.closest('details')?.setAttribute('open', '');
  l?.scrollIntoView({ block: 'center' });
  l?.focus({ preventScroll: true });
}

function Cause({ cause, avant = 'À cause de : ', lignes, decisions }: { cause: any; avant?: string } & Pick<Props, 'lignes' | 'decisions'>) {
  if (!cause) return null;
  const l = lignes.find((x) => x.indice === cause.indice);
  const choix = decisions[cause.indice] === 'garder' ? 'que vous gardez' : cause.gardee ? 'que vous n\'avez pas écarté' : 'que vous écartez';
  return <button type="button" className="lien-bouton" onClick={() => allerALaLigne(cause.indice)}>{avant}{l ? nomDeLigne(l) : `ligne ${cause.indice + 1}`}, {choix}</button>;
}
const Tenu = ({ s }: { s: any }) => (s.tenu ? <p className="aide"><Marque>Tenu à l'écart</Marque> Montré à vous seul : ni à l'assistant, ni dans la page exportée.</p> : null);

export function Rejeu({ requete: { data: r, error, isPlaceholderData }, lignes, decisions, vide }: Props) {
  if (vide) return <Vide titre="Vous écartez tous les changements"><p>Gardez au moins une ligne pour rejouer les scénarios avec elle.</p></Vide>;
  const cause = { lignes, decisions };
  if (error && !r) return <Alerte ton="erreur" titre="Les scénarios n'ont pas pu être joués"><p>{(error as Error).message}</p></Alerte>;
  if (!r) return <Silhouette annonce="Scénarios en cours…" />;
  const intro = <p className="aide">{isPlaceholderData ? 'Nouveau passage en cours sur vos derniers choix…' : 'Joués sur la proposition telle que vous la composez. Une question sans réponse compte comme un oui.'}</p>;
  if (!r.jouables) {
    return (
      <div className="rejeu">{intro}
        <Alerte ton="erreur" titre={r.deja ? 'Le projet a déjà des erreurs' : 'Vos choix laissent le modèle incomplet'}>
          <p>{r.deja ? 'Les scénarios se joueront quand elles seront corrigées.' : 'Les scénarios ne peuvent pas être joués.'}</p><ul className="lignes">{r.erreurs.map((m: string) => <li key={m}>{m}</li>)}</ul><Cause cause={r.cause} avant="Aller à : " {...cause} />
        </Alerte></div>
    );
  }
  if (!r.total) return <Vide titre="Aucun scénario à jouer" action={<LienBouton href="#/modele/scenarios">Voir les scénarios</LienBouton>}><p>{r.raison ?? 'Écrivez un scénario pour vérifier ce que cette proposition ne doit pas casser.'}</p></Vide>;
  const n = r.rouges.length;
  return (
    <div className="rejeu" aria-busy={isPlaceholderData || undefined}>{intro}
      <Alerte ton={n ? 'attention' : 'succes'} titre={`${pluriel(r.reussis, 'réussi')} sur ${r.total}`}>
        <p>{n ? `${pluriel(n, 'scénario ne passe plus', 'scénarios ne passent plus')}. Corrigez le choix qui en est la cause, ou l'attente du scénario si elle n'est plus la bonne.` : r.deja.length ? 'Vos choix n\'ajoutent aucun échec.' : 'Vos choix ne contredisent aucun scénario.'}</p>
      </Alerte>
      {n > 0 && <section><h3>Ne passent plus</h3><ul className="lignes">{r.rouges.map((s: any) => (
        <li key={s.id} className="rejeu-rouge"><strong>{s.label}</strong><Tenu s={s} />
          {s.etape && <p>Étape {s.etape}{s.geste ? ` : ${s.geste}` : ''}</p>}
          {s.attendu && <p>Attendu : {s.attendu}</p>}{s.obtenu && <p>Obtenu : {s.obtenu}</p>}
          <Cause cause={s.cause} {...cause} /></li>))}</ul></section>}
      {r.nouveaux.length > 0 && <section><h3>Nouveaux</h3>{r.nouveaux.map((s: any) => (
        <Replie key={s.id} titre={s.label} niveau={4} resume={s.ok ? 'Réussi' : s.etape ? `Échoue à l'étape ${s.etape}` : 'Échoue'}>
          <ol className="lignes">{s.etapes.map((e: any, i: number) => <li key={i}>{e.texte}{!e.joue ? <small className="sous-ligne">Non joué.</small> : e.attentes.map((a: any, k: number) => <small className="sous-ligne" key={k}>{a.ok === false ? `Attendu : ${a.phrase}. Obtenu : ${a.obtenu ?? 'autre chose'}.` : `Vérifié : ${a.phrase}.`}</small>)}</li>)}</ol>
        </Replie>))}</section>}
      {r.deja.length > 0 && <section><h3>Échouaient déjà</h3><ul className="lignes">{r.deja.map((s: any) => <li key={s.nom}><a href={adresseDe({ sorte: 'scenario', module: s.module, fonctionnalite: s.fonctionnalite, nom: s.nom })!}>{s.label}</a><Tenu s={s} /></li>)}</ul></section>}
    </div>
  );
}
