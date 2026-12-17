#!/usr/bin/env node
// Inspecte l'archive d'image OCI d'une application fabriquée (fabriquer.js --image, Jib buildTar) sans moteur
// de conteneurs : lit le layout OCI (index, manifeste, configuration) et le contenu des couches, résume
// l'image et vérifie ce que le déploiement attend d'elle (docs/cibles/spring-react.md, « Déployer »).
//
//   node cibles/spring-react/outils/inspecter-image.mjs <image.tar> [--json]
//
// Vérifié : système linux ; utilisateur numérique non root ; point d'entrée « java … -cp @/app/jib-classpath-file
// <classe> » dont la classe de lancement et chaque entrée du chemin de classes sont dans les couches ; ports 8080
// et 8081 exposés et DEFAR_PORT, DEFAR_GESTION_PORT qui leur correspondent ; dossier /fichiers déclaré en volume
// et inscriptible par l'utilisateur de l'image ; modèle résolu et migrations Flyway présents. Le jeu d'essai
// (essai.json) est signalé : une image qui le contient a été fabriquée avec --essai.
// Sortie 0 si tout est conforme, 1 sinon (chaque écart est écrit).
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { parseArgs } from 'node:util';

/** Entrées d'une archive tar (ustar, en-têtes PAX « x » et noms longs GNU « L ») : { nom, type, mode, uid, gid, donnees }. */
export function entreesTar(tampon) {
  const entrees = [];
  let position = 0;
  let suivant = {};
  const texte = (debut, longueur) => {
    const morceau = tampon.subarray(debut, debut + longueur);
    const fin = morceau.indexOf(0);
    return morceau.subarray(0, fin < 0 ? morceau.length : fin).toString('utf8');
  };
  const octal = (debut, longueur) => parseInt(texte(debut, longueur).trim() || '0', 8);
  while (position + 512 <= tampon.length) {
    const entete = position;
    if (tampon.subarray(entete, entete + 512).every((o) => o === 0)) break;
    const taille = octal(entete + 124, 12);
    const type = String.fromCharCode(tampon[entete + 156] || 48);
    const prefixe = texte(entete + 345, 155);
    let nom = texte(entete, 100);
    if (prefixe) nom = `${prefixe}/${nom}`;
    const donnees = tampon.subarray(entete + 512, entete + 512 + taille);
    position = entete + 512 + Math.ceil(taille / 512) * 512;
    if (type === 'x') {
      // Enregistrements PAX : « <longueur> <clé>=<valeur>\n ».
      const pax = donnees.toString('utf8');
      let i = 0;
      while (i < pax.length) {
        const espace = pax.indexOf(' ', i);
        const longueur = Number(pax.slice(i, espace));
        const enregistrement = pax.slice(espace + 1, i + longueur - 1);
        const egal = enregistrement.indexOf('=');
        suivant[enregistrement.slice(0, egal)] = enregistrement.slice(egal + 1);
        i += longueur;
      }
      continue;
    }
    if (type === 'g') continue;
    if (type === 'L') {
      suivant.path = texte(entete + 512, taille);
      continue;
    }
    entrees.push({
      nom: (suivant.path ?? nom).replace(/^\.\//, '').replace(/\/$/, ''),
      type: type === '5' ? 'dossier' : type === '2' ? 'lien' : type === '1' ? 'lien-dur' : 'fichier',
      mode: octal(entete + 100, 8),
      uid: Number(suivant.uid ?? octal(entete + 108, 8)),
      gid: Number(suivant.gid ?? octal(entete + 116, 8)),
      donnees,
    });
    suivant = {};
  }
  return entrees;
}

/** Lit une archive d'image au layout OCI : nom, manifeste, configuration, et le système de fichiers des couches superposées. */
export function lireImage(chemin) {
  const archive = new Map(entreesTar(readFileSync(chemin)).map((e) => [e.nom, e]));
  const blob = (descripteur) => {
    const entree = archive.get(`blobs/${descripteur.digest.replace(':', '/')}`);
    if (!entree) throw new Error(`blob absent de l'archive : ${descripteur.digest}`);
    return entree.donnees;
  };
  if (!archive.has('index.json')) {
    throw new Error(archive.has('manifest.json')
      ? 'archive au format « docker save » (defar.image.format=Docker) : cet outil lit le layout OCI'
      : 'ni index.json ni manifest.json : ce n\'est pas une archive d\'image');
  }
  const index = JSON.parse(archive.get('index.json').donnees.toString('utf8'));
  if (index.manifests?.length !== 1) throw new Error(`index.json : ${index.manifests?.length ?? 0} manifeste(s), 1 attendu`);
  const manifeste = JSON.parse(blob(index.manifests[0]).toString('utf8'));
  const configuration = JSON.parse(blob(manifeste.config).toString('utf8'));
  const fichiers = new Map();
  for (const couche of manifeste.layers) {
    const contenu = /gzip/.test(couche.mediaType) ? gunzipSync(blob(couche)) : blob(couche);
    for (const entree of entreesTar(contenu)) {
      const base = entree.nom.split('/').at(-1);
      const dossier = entree.nom.split('/').slice(0, -1).join('/');
      if (base === '.wh..wh..opq') {
        for (const cle of [...fichiers.keys()]) if (cle.startsWith(`${dossier}/`)) fichiers.delete(cle);
      } else if (base.startsWith('.wh.')) {
        const cache = dossier ? `${dossier}/${base.slice(4)}` : base.slice(4);
        for (const cle of [...fichiers.keys()]) if (cle === cache || cle.startsWith(`${cache}/`)) fichiers.delete(cle);
      } else {
        fichiers.set(entree.nom, { ...entree, couche: couche.digest });
      }
    }
  }
  return { nom: index.manifests[0].annotations?.['org.opencontainers.image.ref.name'] ?? null, index, manifeste, configuration, fichiers };
}

/** Écarts de l'image à ce qu'attend le déploiement ; [] si elle est conforme. */
export function verifierImage({ manifeste, configuration, fichiers }) {
  const ecarts = [];
  const c = configuration.config ?? {};
  const env = Object.fromEntries((c.Env ?? []).map((v) => [v.slice(0, v.indexOf('=')), v.slice(v.indexOf('=') + 1)]));
  if (manifeste.mediaType !== 'application/vnd.oci.image.manifest.v1+json') ecarts.push(`manifeste : type ${manifeste.mediaType}, OCI attendu`);
  if (configuration.os !== 'linux') ecarts.push(`système : ${configuration.os}, linux attendu`);

  const [uid, gid] = String(c.User ?? '').split(':');
  if (!c.User) ecarts.push('utilisateur : non déclaré (root par défaut)');
  else if (!/^\d+$/.test(uid)) ecarts.push(`utilisateur : « ${c.User} » n'est pas numérique (Kubernetes runAsNonRoot ne peut pas le contrôler)`);
  else if (Number(uid) === 0) ecarts.push('utilisateur : root (uid 0)');

  const entree = c.Entrypoint ?? [];
  const iCp = entree.indexOf('-cp');
  if (entree[0] !== 'java' || iCp < 0 || entree[iCp + 1] !== '@/app/jib-classpath-file' || !entree[iCp + 2]) {
    ecarts.push(`point d'entrée inattendu : ${JSON.stringify(entree)}`);
  } else {
    const classe = entree[iCp + 2];
    if (!fichiers.has(`app/classes/${classe.replaceAll('.', '/')}.class`)) ecarts.push(`classe de lancement absente des couches : ${classe}`);
    const chemin = fichiers.get('app/jib-classpath-file');
    if (!chemin) ecarts.push('app/jib-classpath-file absent');
    else {
      const noms = [...fichiers.keys()];
      for (const element of chemin.donnees.toString('utf8').trim().split(':')) {
        const nom = element.replace(/^\//, '');
        const present = fichiers.has(nom) || noms.some((f) => f.startsWith(`${nom}/`));
        if (!present) ecarts.push(`chemin de classes : ${element} absent des couches`);
      }
    }
  }
  if (c.Cmd?.length) ecarts.push(`Cmd hérité de l'image de base : ${JSON.stringify(c.Cmd)}`);

  for (const port of ['8080/tcp', '8081/tcp']) if (!c.ExposedPorts?.[port]) ecarts.push(`port non exposé : ${port}`);
  if (env.DEFAR_PORT !== '8080') ecarts.push(`DEFAR_PORT = ${env.DEFAR_PORT ?? '(absent)'}, 8080 attendu (port exposé)`);
  if (env.DEFAR_GESTION_PORT !== '8081') ecarts.push(`DEFAR_GESTION_PORT = ${env.DEFAR_GESTION_PORT ?? '(absent)'}, 8081 attendu (port exposé)`);
  if (env.DEFAR_FICHIERS_DOSSIER !== '/fichiers') ecarts.push(`DEFAR_FICHIERS_DOSSIER = ${env.DEFAR_FICHIERS_DOSSIER ?? '(absent)'}, /fichiers attendu`);
  for (const secret of Object.keys(env).filter((v) => /MOT_DE_PASSE|PASSWORD|SECRET/i.test(v))) ecarts.push(`variable sensible figée dans l'image : ${secret}`);

  if (!c.Volumes?.['/fichiers']) ecarts.push('volume /fichiers non déclaré');
  const dossier = fichiers.get('fichiers');
  if (!dossier || dossier.type !== 'dossier') ecarts.push('dossier /fichiers absent de l\'image (un volume serait créé root, non inscriptible)');
  else if (/^\d+$/.test(uid ?? '')) {
    const parLeProprietaire = dossier.uid === Number(uid) && (dossier.mode & 0o300) === 0o300;
    const parLeGroupe = gid !== undefined && dossier.gid === Number(gid) && (dossier.mode & 0o030) === 0o030;
    const parTous = (dossier.mode & 0o003) === 0o003;
    if (!parLeProprietaire && !parLeGroupe && !parTous) {
      ecarts.push(`/fichiers (${dossier.uid}:${dossier.gid}, ${dossier.mode.toString(8)}) non inscriptible par ${c.User}`);
    }
  }
  if (!fichiers.has('app/resources/defar/modele.json')) ecarts.push('modèle résolu absent (app/resources/defar/modele.json)');
  if (![...fichiers.keys()].some((f) => /^app\/resources\/db\/migration\/V1__.*\.sql$/.test(f))) ecarts.push('migration V1 absente (app/resources/db/migration)');
  return ecarts;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: { json: { type: 'boolean', default: false } } });
  if (positionals.length !== 1) {
    console.error('Usage : node cibles/spring-react/outils/inspecter-image.mjs <image.tar> [--json]');
    process.exit(2);
  }
  let image;
  try {
    image = lireImage(positionals[0]);
  } catch (erreur) {
    console.error(`✘ ${erreur.message}`);
    process.exit(1);
  }
  const ecarts = verifierImage(image);
  const c = image.configuration.config ?? {};
  const essai = image.fichiers.has('app/resources/defar/essai.json');
  const resume = {
    nom: image.nom,
    manifeste: image.index.manifests[0].digest,
    plateforme: `${image.configuration.os}/${image.configuration.architecture}`,
    creee: image.configuration.created,
    couches: image.manifeste.layers.length,
    taille: image.manifeste.layers.reduce((t, l) => t + l.size, 0),
    pointDEntree: c.Entrypoint,
    utilisateur: c.User,
    dossierDeTravail: c.WorkingDir,
    ports: Object.keys(c.ExposedPorts ?? {}),
    volumes: Object.keys(c.Volumes ?? {}),
    variables: c.Env,
    etiquettes: c.Labels,
    jeuDEssai: essai,
    ecarts,
  };
  if (values.json) {
    console.log(JSON.stringify(resume, null, 2));
  } else {
    console.log(`Image ${resume.nom ?? '(sans nom)'} ${resume.plateforme}, ${resume.couches} couches, ${(resume.taille / 1e6).toFixed(1)} Mo compressés`);
    console.log(`  point d'entrée : ${JSON.stringify(resume.pointDEntree)}`);
    console.log(`  utilisateur : ${resume.utilisateur} ; dossier de travail : ${resume.dossierDeTravail} ; ports : ${resume.ports.join(', ')} ; volumes : ${resume.volumes.join(', ')}`);
    console.log(`  variables : ${(resume.variables ?? []).join(' ')}`);
    if (essai) console.log('  ⚠ jeu d\'essai joint (fabriqué avec --essai) : image d\'essai, pas de production');
    for (const ecart of ecarts) console.log(`  ✘ ${ecart}`);
    console.log(ecarts.length ? `✘ ${ecarts.length} écart(s)` : '✔ image conforme');
  }
  process.exit(ecarts.length ? 1 : 0);
}
