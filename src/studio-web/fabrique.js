// Fabrique du Studio Web (docs/conception-telechargement.md) : prend les demandes une à une, dans l'ordre, et mène chacune
// dans un processus à part (./fabrique-travailleur.js), qui livre l'application comme « npm run livrer ». Échanges par
// fichiers (./file-fabrique.js). Une demande retirée arrête son processus ; une fabrique relancée reprend la demande.
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, renameSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { BATTEMENT, DOSSIERS, dossierDe, ecrireJson, ID, lireJson } from './file-fabrique.js';

const TRAVAILLEUR = fileURLToPath(new URL('./fabrique-travailleur.js', import.meta.url));
const GRAPPE = fileURLToPath(new URL('../../cibles/spring-react/outils/postgres-local.sh', import.meta.url));
const DUREE_MAX = 30 * 60 * 1000;
/** Une demande qui a deux fois emporté la fabrique avec elle n'est pas reprise une troisième. */
const ESSAIS_MAX = 2;
const attendre = (ms) => new Promise((ok) => { setTimeout(ok, ms); });

/**
 * @param {{ racine: string, travailleur?: string, grappe?: boolean, dureeMax?: number, pas?: number }} options
 *   travailleur, grappe : remplacés par les tests, qui ne construisent rien
 */
export function creerFabrique({ racine, travailleur = TRAVAILLEUR, grappe = true, dureeMax = DUREE_MAX, pas = 1000 }) {
  for (const d of DOSSIERS) mkdirSync(join(racine, d), { recursive: true });
  const travail = join(racine, 'travail');
  const pg = { ...process.env, DEFAR_PG_RACINE: join(travail, 'pg') };
  const demande = (id) => dossierDe(racine, 'demandes', id);
  const battre = () => ecrireJson(join(racine, 'battement.json'), { le: new Date().toISOString() });
  let arret = false;
  let enfant = null;

  const tuer = () => { try { if (enfant) process.kill(-enfant.pid, 'SIGKILL'); } catch { /* déjà fini */ } };
  const arreterLaGrappe = () => { if (grappe && existsSync(join(travail, 'pg'))) try { execFileSync('bash', [GRAPPE, 'arreter'], { env: pg, stdio: 'ignore' }); } catch { /* déjà arrêtée */ } };

  /** Range le résultat d'un seul geste, puis retire la demande. */
  function rendre(id, dossier) {
    const destination = dossierDe(racine, 'resultats', id);
    rmSync(destination, { recursive: true, force: true });
    renameSync(dossier, destination);
    rmSync(demande(id), { recursive: true, force: true });
    rmSync(join(racine, 'suivi', `${id}.json`), { force: true });
  }

  function echouer(id, message) {
    const sortie = join(travail, 'sortie');
    rmSync(sortie, { recursive: true, force: true });
    mkdirSync(sortie, { recursive: true });
    ecrireJson(join(sortie, 'resultat.json'), { etat: 'echec', message });
    rendre(id, sortie);
  }

  async function fabriquer(id) {
    const suivi = join(racine, 'suivi', `${id}.json`);
    const essais = (lireJson(suivi)?.essais ?? 0) + 1;
    if (essais > ESSAIS_MAX) return echouer(id, 'la fabrication s\'est interrompue deux fois');
    arreterLaGrappe();
    rmSync(travail, { recursive: true, force: true });
    mkdirSync(join(travail, 'tmp'), { recursive: true });
    const etat = { essais, debut: new Date().toISOString(), lignes: [] };
    ecrireJson(suivi, etat);
    if (grappe) execFileSync('bash', [GRAPPE, 'demarrer'], { env: pg, stdio: 'ignore' });
    const sortie = join(travail, 'sortie');
    let erreurs = '';
    // Son propre groupe : l'application à l'essai et Maven s'arrêtent avec lui.
    enfant = spawn(process.execPath, [travailleur, JSON.stringify({ demande: demande(id), travail, sortie })], { detached: true, stdio: ['ignore', 'ignore', 'pipe', 'ipc'], env: { ...process.env, TMPDIR: join(travail, 'tmp') } });
    enfant.stderr.on('data', (d) => { erreurs = `${erreurs}${d}`.slice(-4000); });
    enfant.on('message', (ligne) => { etat.lignes = [...etat.lignes.filter((l) => l.rang !== ligne.rang), ligne]; ecrireJson(suivi, etat); });
    let fini = false;
    const fin = new Promise((ok) => { enfant.once('exit', ok); enfant.once('error', ok); }).then(() => { fini = true; });
    const limite = Date.now() + dureeMax;
    let depasse = false;
    while (!fini) {
      await Promise.race([fin, attendre(pas)]);
      depasse = !fini && Date.now() > limite;
      if (!fini && (arret || depasse || !existsSync(demande(id)))) { tuer(); await fin; }
    }
    tuer(); // ce que le travailleur aurait laissé derrière lui
    enfant = null;
    if (arret) return ecrireJson(suivi, { ...etat, essais: essais - 1 }); // arrêt voulu : la demande sera reprise
    if (!existsSync(demande(id))) return rmSync(suivi, { force: true });
    const resultat = lireJson(join(sortie, 'resultat.json'));
    if (erreurs && resultat?.etat !== 'prete') console.error(`fabrication ${id} : ${erreurs}`);
    if (resultat) return rendre(id, sortie);
    return echouer(id, depasse ? 'la fabrication a dépassé le temps permis' : 'la fabrication s\'est interrompue');
  }

  async function travailler() {
    while (!arret) {
      const id = readdirSync(join(racine, 'demandes')).filter((n) => ID.test(n)).sort()[0];
      if (!id) { await attendre(pas); continue; }
      try { await fabriquer(id); } catch (e) {
        console.error(e);
        try { echouer(id, 'la fabrique a rencontré une erreur'); } catch { await attendre(5000); }
      } finally {
        arreterLaGrappe();
        rmSync(travail, { recursive: true, force: true });
      }
    }
  }

  battre();
  const horloge = setInterval(battre, BATTEMENT);
  const fin = travailler();
  return { async fermer() { arret = true; tuer(); await fin; clearInterval(horloge); } };
}
