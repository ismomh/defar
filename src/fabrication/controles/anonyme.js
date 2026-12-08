// Famille « anonyme » : rien n'est servi sans authentification, hormis /api/meta/public.
import { cheminDe } from './contexte.js';

export async function controlerAnonyme({ entites, appel, noter, dire, reinitialiser }) {
  await reinitialiser();
  const chemins = ['/api/meta/session', '/api/meta/app', '/api/tasks', '/api/notifications', ...entites.map(cheminDe)];
  for (const chemin of chemins) {
    const r = await appel('GET', chemin, {});
    noter('anonyme', `sans authentification, GET ${chemin} est refusé (401)`, r.status === 401, `réponse : ${dire(r)}`);
  }
  const r = await appel('GET', '/api/meta/public', {});
  noter('anonyme', 'GET /api/meta/public répond sans authentification', r.status === 200, `réponse : ${dire(r)}`);
}
