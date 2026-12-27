// Composants d'écran (wf.js, wf.css) mis dans l'image du Studio Web : node wf.mjs <dossier> <version> <sha256 js> <sha256 css>.
// GitHub répond parfois autre chose que le fichier demandé, le temps d'une panne ou d'une limite : il est alors redemandé.
// Seul le contenu dont l'empreinte est celle attendue est écrit.
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const [dossier, version, ...empreintes] = process.argv.slice(2);
const ESSAIS = 6;
mkdirSync(dossier, { recursive: true });
for (const [i, nom] of ['wf.js', 'wf.css'].entries()) {
  for (let essai = 1; ; essai += 1) {
    let raison;
    try {
      const r = await fetch(`https://raw.githubusercontent.com/ismomh/wf/v${version}/lib/${nom}`, { signal: AbortSignal.timeout(30_000) });
      const octets = Buffer.from(await r.arrayBuffer());
      const lue = createHash('sha256').update(octets).digest('hex');
      if (r.ok && lue === empreintes[i]) { writeFileSync(join(dossier, nom), octets, { mode: 0o644 }); break; }
      raison = `réponse ${r.status}, ${octets.length} octets, empreinte ${lue}`;
    } catch (e) { raison = e.message; }
    console.error(`${nom}, essai ${essai} sur ${ESSAIS} : ${raison}`);
    if (essai === ESSAIS) process.exit(1);
    await new Promise((suite) => { setTimeout(suite, 5000 * essai); });
  }
}
