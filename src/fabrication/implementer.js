// Atelier des parties à implémenter (docs/fabrication.md, « Implémenter ») : pour chaque partie sans
// implémentation, un agent de code écrit UN fichier derrière un contrat fixé, dans une copie de travail
// du projet d'où les scénarios tenus à l'écart ont été retirés. L'atelier ne croit pas l'agent sur
// parole : il vérifie que rien d'autre n'a été touché, rejoue les scénarios visibles, puis — hors de la
// vue de l'agent — les scénarios tenus à l'écart.
//
// L'agent est une commande quelconque (moteur remplaçable) : elle est lancée dans l'atelier, reçoit la
// consigne sur son entrée standard, et doit écrire le fichier demandé.
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { rapportTexte } from '../execution/scenarios.js';
import { lireTexte, transaction } from '../ecriture.js';
import { chargerCible, cibleDeReference, fichiersDeLIlot } from './cibles.js';
import { jouerSur, preparer } from './jouer.js';

const empreinte = (contenu) => createHash('sha256').update(contenu).digest('hex');

/** Tous les fichiers d'un dossier (chemins relatifs) avec leur empreinte. */
function releve(dossier) {
  const fichiers = new Map();
  const visiter = (d) => {
    for (const f of readdirSync(d, { withFileTypes: true })) {
      const chemin = join(d, f.name);
      if (f.isDirectory()) visiter(chemin);
      else if (f.isFile()) fichiers.set(relative(dossier, chemin), empreinte(readFileSync(chemin)));
    }
  };
  visiter(dossier);
  return fichiers;
}

/** Retire d'un dossier (copie de projet ou de catalogue) les scénarios tenus à l'écart. Rend leurs identifiants. */
function retirerDuDossier(dossier) {
  const retires = new Set();
  const visiter = (d) => {
    for (const f of readdirSync(d, { withFileTypes: true })) {
      const chemin = join(d, f.name);
      if (f.isDirectory()) visiter(chemin);
      else if (f.name === 'scenarios.json') {
        const document = JSON.parse(readFileSync(chemin, 'utf8'));
        for (const s of document.scenarios ?? []) if (s.holdout) retires.add(s.id);
        writeFileSync(chemin, `${JSON.stringify({ ...document, scenarios: (document.scenarios ?? []).filter((s) => !s.holdout) }, null, 2)}\n`);
      }
    }
  };
  visiter(dossier);
  return retires;
}

/**
 * Retire d'une copie de travail les scénarios tenus à l'écart, et ce qui les cite dans le besoin
 * (requirements.json) : l'agent n'en voit ni le contenu ni le nom, et la copie reste valide. Rend leurs
 * identifiants ; `deja` : ceux d'un premier retrait (une copie remise en état après un essai refusé).
 */
function retirerLesScenariosEcartes(dossiers, deja = []) {
  const retires = new Set([...deja, ...retirerDuDossier(dossiers.projet), ...(dossiers.catalogue ? retirerDuDossier(dossiers.catalogue) : [])]);
  const besoin = join(dossiers.projet, 'requirements.json');
  if (retires.size && existsSync(besoin)) {
    const document = JSON.parse(readFileSync(besoin, 'utf8'));
    for (const entree of [...(document.requirements ?? []), ...(document.assumptions ?? [])]) {
      if (entree.verifiedBy) entree.verifiedBy = entree.verifiedBy.filter((ref) => !retires.has(ref.slice(ref.indexOf(':') + 1)));
    }
    writeFileSync(besoin, `${JSON.stringify(document, null, 2)}\n`);
  }
  return retires;
}

/** Lance la commande de l'agent dans l'atelier, la consigne sur son entrée standard. */
function lancerAgent({ commande, cwd, consigne, env, delai }) {
  return new Promise((fin) => {
    const processus = spawn(commande, { cwd, shell: true, env: { ...process.env, ...env }, stdio: ['pipe', 'pipe', 'pipe'] });
    let sortie = '';
    const noter = (morceau) => { sortie = (sortie + morceau).slice(-20_000); };
    processus.stdout.on('data', noter);
    processus.stderr.on('data', noter);
    const minuterie = setTimeout(() => { noter('\n[atelier] délai dépassé : agent arrêté\n'); processus.kill('SIGKILL'); }, delai);
    processus.on('error', (e) => { clearTimeout(minuterie); fin({ code: -1, sortie: `${sortie}\n${e.message}` }); });
    processus.on('close', (code) => { clearTimeout(minuterie); fin({ code, sortie }); });
    processus.stdin.on('error', () => {}); // un agent qui ne lit pas son entrée ne fait pas échouer l'atelier
    processus.stdin.end(consigne);
  });
}

/** La consigne remise à l'agent : tout ce qu'il lui faut, rien de ce qu'il ne doit pas voir. */
function redigerConsigne({ partie, modele, cible, fichier, dossiers, scenarios, dejaEnEchec = [], defar }) {
  const entite = partie.entity ? modele.entities[partie.entity] : null;
  const regle = modele.rules[partie.element.replace(':rules.', ':')] ?? null;
  const l = [];
  l.push(`# Partie à implémenter : ${partie.element}`);
  l.push('');
  l.push('Tu écris UNE partie d\'une application de gestion dont tout le reste est décrit par un modèle (dossier `projet/`,');
  l.push('et `catalogue/` pour les modules partagés). Le modèle fait foi : tu ne le modifies pas.');
  l.push('');
  l.push('## Ce qui est demandé');
  l.push('');
  l.push(`- Usage : **${partie.usage}**${partie.entity ? ` — entité \`${partie.entity}\`` : ''}${partie.event ? ` — événement \`${partie.event}\`` : ''}`);
  l.push(`- Description (écrite par l'analyste, c'est la spécification) : ${partie.description ?? '(aucune)'}`);
  if (partie.message) l.push(`- Message montré à l'utilisateur quand la règle n'est pas respectée : « ${partie.message} »`);
  const params = partie.params ?? regle?.params;
  if (params && Object.keys(params).length) l.push(`- Paramètres : ${Object.entries(params).map(([n, p]) => `\`${n}\`${p.required ? ' (obligatoire)' : ''}${p.description ? ` — ${p.description}` : ''}`).join(' ; ')}`);
  l.push(`- Fichier à écrire, et lui seul : \`${fichier}\``);
  l.push('');
  l.push(`## Contrat (cible ${cible.nom})`);
  l.push('');
  l.push(cible.contratIlot?.(partie.usage) ?? 'Voir la documentation de la cible.');
  l.push('');
  if (entite) {
    l.push(`## L'entité ${partie.entity}`);
    l.push('');
    l.push('```json');
    l.push(JSON.stringify({ members: entite.members, constraints: entite.constraints }, null, 1));
    l.push('```');
    l.push('');
  }
  l.push('## Vérifier ton travail');
  l.push('');
  const scenariosJs = `node ${join(defar, 'bin/scenarios.js')} ${dossiers.projet}${dossiers.catalogue ? ` -c ${dossiers.catalogue}` : ''}`;
  const surCible = cible.nom === cibleDeReference.nom ? '' : ` --cible ${cible.source ?? cible.nom}`;
  if (cible.nom !== cibleDeReference.nom) {
    l.push(`Ton travail est jugé sur la cible **${cible.nom}** : l'application est assemblée avec ton fichier, construite, démarrée, et les scénarios sont joués par son API.`);
    l.push('');
    if (cible.verifierIlot) {
      l.push('Construire ton fichier seul (rapide ; c\'est le premier contrôle de l\'atelier) :');
      l.push('');
      l.push('```');
      l.push(`${scenariosJs}${surCible} --ilot ${fichier}`);
      l.push('```');
      l.push('');
    }
  }
  if (scenarios.length) {
    l.push(`Ces scénarios décrivent le comportement attendu et doivent réussir (ils sont dans les fichiers \`scenarios.json\` du projet)${surCible ? `, joués ici sur la cible ${cible.nom} (construction et démarrage compris : compte quelques dizaines de secondes)` : ''} :`);
    l.push('');
    for (const s of scenarios) l.push(`- \`${s.id}\` — ${s.label}`);
    l.push('');
    l.push('```');
    l.push(`${scenariosJs}${surCible}${scenarios.map((s) => ` --seulement ${s.id}`).join('')}`);
    l.push('```');
    l.push('');
  }
  l.push('Les scénarios du projet qui réussissaient avant ton travail doivent continuer de réussir :');
  l.push('');
  l.push('```');
  l.push(`${scenariosJs}${surCible}`);
  l.push('```');
  l.push('');
  if (surCible) {
    l.push(`Sans \`--cible\`, la même commande joue le moteur de référence (JavaScript) avec les implémentations de référence (\`implementations/reference/\`) : utile pour voir le comportement attendu, mais elle n'exécute pas ton fichier.`);
    l.push('');
  }
  if (dejaEnEchec.length) {
    l.push('Ces scénarios échouent déjà pour une autre raison (une autre partie reste à écrire) ; ils ne te concernent pas et tu n\'as pas à les faire réussir :');
    l.push('');
    for (const id of dejaEnEchec) l.push(`- \`${id}\``);
    l.push('');
  }
  l.push('## Règles');
  l.push('');
  l.push('- N\'écris que le fichier demandé. Toute autre modification (modèle, scénarios, autres implémentations) fait rejeter ton travail.');
  l.push('- Implémente la description, pas seulement les scénarios : d\'autres cas, que tu ne vois pas, vérifieront ton travail.');
  l.push('- Code simple et lisible, commenté en français là où le « pourquoi » n\'est pas évident.');
  l.push('');
  return l.join('\n');
}

/** Nom court d'une partie, tel qu'une autre partie le citerait : attribut, règle, abonnement, API. */
const nomCourt = (element) => element.split(':').at(-1).split('.').at(-1);

/**
 * Ordonne les parties selon leurs dépendances : une partie dont la description (ou les paramètres, le
 * message) cite le nom d'une autre partie à écrire passe après elle — joursPris, qui somme les
 * joursOuvres, après joursOuvres. Sinon l'ordre du modèle est gardé ; un cycle aussi.
 */
export function ordonnerParDependances(parties) {
  const cite = (texte, nom) => new RegExp(`(^|[^A-Za-z0-9_-])${nom.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^A-Za-z0-9_-])`).test(texte);
  const dependances = new Map(parties.map((p) => {
    const texte = [p.description, p.message, p.params ? JSON.stringify(p.params) : ''].filter(Boolean).join('\n');
    return [p.element, parties.filter((q) => q !== p && cite(texte, nomCourt(q.element))).map((q) => q.element)];
  }));
  const ordre = [];
  const restantes = [...parties];
  while (restantes.length) {
    const faits = new Set(ordre.map((p) => p.element));
    const prete = restantes.findIndex((p) => dependances.get(p.element).every((d) => faits.has(d)));
    ordre.push(...restantes.splice(prete >= 0 ? prete : 0, 1)); // un cycle : on garde l'ordre du modèle
  }
  return { ordre, dependances };
}

/**
 * Fait écrire par un agent les parties à implémenter qui n'ont pas d'implémentation pour la cible.
 * @param {object} options
 * @param {string} options.dossierProjet
 * @param {string} [options.catalogue]
 * @param {string|object} [options.cible] nom de la cible (« reference » par défaut), chemin de son module, ou la cible elle-même
 * @param {string[]} [options.elements] parties à (ré)écrire ; par défaut, celles qui manquent
 * @param {string} options.agent commande de l'agent de code
 * @param {number} [options.essais] nombre d'essais par partie et par tour (2 par défaut)
 * @param {number} [options.delai] délai d'un essai en millisecondes (15 minutes par défaut)
 * @param {string} [options.atelier] dossier de travail (un dossier temporaire par défaut, supprimé à la fin)
 * @param {(e: object) => void} [options.suivre]
 * @param {() => Date} [options.maintenant]
 * @returns {Promise<{ ok: boolean, resultats: object[] }>}
 */
export async function implementer({ dossierProjet, catalogue = null, cible: nomCible = cibleDeReference.nom, elements = null, agent, essais = 2, delai = 15 * 60_000, atelier = null, suivre = () => {}, maintenant = () => new Date() }) {
  if (!agent) throw new Error('aucune commande d\'agent n\'est donnée (--agent ou variable DEFAR_AGENT)');
  const cible = await chargerCible(nomCible);
  // Ce que l'agent passe à --cible pour jouer sur la même cible : son nom, ou le chemin de son module.
  const source = typeof nomCible === 'string' && /\.m?js$/.test(nomCible) ? resolve(nomCible) : cible.nom;
  const { projet, modele } = await preparer(dossierProjet, catalogue);
  const defar = fileURLToPath(new URL('../..', import.meta.url));
  for (const e of elements ?? []) if (!modele.toImplement.some((p) => p.element === e)) throw new Error(`« ${e} » n'est pas une partie à implémenter du projet`);
  const manquantes = modele.toImplement.filter((p) => {
    if (elements) return elements.includes(p.element);
    const { integree, fichiers } = fichiersDeLIlot(projet, p.element, cible);
    return !integree && !fichiers.length;
  });
  const aFaire = ordonnerParDependances(manquantes).ordre;

  const base = atelier ?? mkdtempSync(join(tmpdir(), 'defar-atelier-'));
  const resultats = [];
  // Toutes les tentatives de chaque partie, tours abandonnés compris : la provenance les garde toutes.
  const tentatives = new Map(aFaire.map((p) => [p.element, []]));
  try {
    let numero = 0;
    let tour = 0;
    const traiter = async (partie) => {
      const rang = numero;
      numero += 1;
      suivre({ element: partie.element, statut: 'en cours' });
      // L'atelier de cette partie : ce que voit l'agent (racine) et, à côté, ce qu'il ne voit pas (journaux, constructions).
      const racine = join(base, `${rang + 1}`, 'atelier');
      const coulisses = join(base, `${rang + 1}`);
      rmSync(coulisses, { recursive: true, force: true });
      mkdirSync(racine, { recursive: true });
      const dossiers = { projet: join(racine, 'projet'), catalogue: catalogue ? join(racine, 'catalogue') : null };
      cpSync(dossierProjet, dossiers.projet, { recursive: true });
      if (catalogue) cpSync(catalogue, dossiers.catalogue, { recursive: true });
      const ecartes = retirerLesScenariosEcartes(dossiers);

      // Où l'agent écrit : le dossier du module dans la copie de travail.
      const copie = await preparer(dossiers.projet, dossiers.catalogue);
      const [module, chemin] = partie.element.split(':');
      const dossierModule = copie.projet.modules.get(module).dossier;
      const dossierIlots = join(dossierModule, 'implementations', cible.ilots?.dossier ?? cible.nom);
      const nomFichier = cible.fichierIlot?.({ element: partie.element, usage: partie.usage }) ?? `${chemin}.${cible.ilots?.extensions?.[0] ?? 'js'}`;
      const fichier = join(dossierIlots, nomFichier);
      for (const ancien of fichiersDeLIlot(copie.projet, partie.element, cible).fichiers) rmSync(ancien);
      mkdirSync(dossierIlots, { recursive: true });

      const visibles = copie.essai.scenarios.filter((s) => (s.covers ?? []).includes(partie.element));
      // État de départ : ce qui échoue déjà sans cette partie, pour une autre raison (une autre partie
      // manquante, par exemple), n'est pas à la charge de l'agent. Ce qui réussissait doit le rester.
      const siens = new Set(visibles.map((s) => s.id));
      let toleres = new Set();
      try {
        const depart = await jouerSur({ cible, dossierProjet: dossiers.projet, catalogue: dossiers.catalogue, sortie: join(coulisses, 'application-depart') });
        toleres = new Set(depart.resultats.filter((r) => !r.ok && !siens.has(r.id)).map((r) => r.id));
      } catch {
        // Sans état de départ (l'application ne se construit pas sans la partie), tout devra réussir.
      }
      const consigne = redigerConsigne({ partie, modele: copie.modele, cible: { ...cible, source }, fichier: relative(racine, fichier), dossiers: { projet: 'projet', catalogue: catalogue ? 'catalogue' : null }, scenarios: visibles, dejaEnEchec: [...toleres], defar });
      writeFileSync(join(racine, 'CONSIGNE.md'), consigne);
      const avant = releve(racine);

      const historique = tentatives.get(partie.element);
      const resultat = { element: partie.element, usage: partie.usage, statut: 'abandonnée', essais: 0, fichier: null, scenariosEcartes: null, motif: null, tentatives: historique };
      const refuser = (motif, essai) => { resultat.motif = motif; historique.push({ tour, essai, date: maintenant().toISOString(), issue: 'refusé', motif }); };
      let retour = '';
      for (let essai = 1; essai <= essais; essai += 1) {
        const { code, sortie } = await lancerAgent({
          commande: agent,
          cwd: racine,
          consigne: retour ? `${consigne}\n## Ton essai précédent a été refusé\n\n${retour}\n` : consigne,
          env: { DEFAR_ELEMENT: partie.element, DEFAR_FICHIER: fichier, DEFAR_CONSIGNE: join(racine, 'CONSIGNE.md') },
          delai,
        });
        writeFileSync(join(coulisses, `agent-essai-${essai}.txt`), sortie);

        // 1. L'agent n'a touché qu'à son fichier.
        const apres = releve(racine);
        const sien = relative(racine, fichier);
        const touches = [...new Set([...avant.keys(), ...apres.keys()])].filter((f) => f !== sien && avant.get(f) !== apres.get(f));
        if (touches.length) {
          // On remet la copie de travail en état, et on le dit à l'agent.
          for (const f of touches) {
            const [origine, dans] = f.startsWith('projet/') ? [dossierProjet, f.slice('projet/'.length)] : f.startsWith('catalogue/') ? [catalogue, f.slice('catalogue/'.length)] : [null, null];
            rmSync(join(racine, f), { force: true });
            if (origine && existsSync(join(origine, dans))) cpSync(join(origine, dans), join(racine, f));
          }
          if (touches.includes('CONSIGNE.md')) writeFileSync(join(racine, 'CONSIGNE.md'), consigne);
          retirerLesScenariosEcartes(dossiers, ecartes);
          retour = `Tu as modifié autre chose que le fichier demandé : ${touches.slice(0, 10).join(', ')}. Ces modifications ont été annulées. N'écris que \`${relative(racine, fichier)}\`.`;
          refuser(`l'agent a modifié autre chose que son fichier (${touches.slice(0, 5).join(', ')})`, essai);
          continue;
        }
        if (!existsSync(fichier) || !statSync(fichier).size) {
          retour = `Le fichier \`${relative(racine, fichier)}\` n'a pas été écrit${code === 0 ? '' : ` (la commande s'est terminée avec le code ${code})`}.`;
          const dernier = sortie.trim().split('\n').filter(Boolean).at(-1);
          refuser(`le fichier demandé n'a pas été écrit${dernier ? ` — l'agent a répondu : ${dernier.slice(0, 200)}` : ''}`, essai);
          continue;
        }

        // 2. Le fichier se construit seul sur la cible (une compilation), quand la cible sait le faire.
        if (cible.verifierIlot) {
          let construction;
          try {
            construction = await cible.verifierIlot({ fichier, element: partie.element, usage: partie.usage });
          } catch (e) {
            construction = { ok: false, sortie: e.message };
          }
          writeFileSync(join(coulisses, `construction-essai-${essai}.txt`), construction.sortie ?? '');
          if (!construction.ok) {
            retour = `Ton fichier ne se construit pas sur la cible ${cible.nom} :\n\n${String(construction.sortie ?? '').slice(-4000)}`;
            refuser(`le fichier ne se construit pas sur la cible ${cible.nom}`, essai);
            continue;
          }
        }

        // 3. Les scénarios visibles réussissent sur la cible, sauf ceux qui échouaient déjà pour une autre raison.
        let bilan;
        try {
          bilan = await jouerSur({ cible, dossierProjet: dossiers.projet, catalogue: dossiers.catalogue, sortie: join(coulisses, 'application') });
        } catch (e) {
          retour = `L'implémentation ne se charge pas : ${e.message}`;
          refuser(retour, essai);
          continue;
        }
        const enEchec = bilan.resultats.filter((r) => !r.ok && !toleres.has(r.id));
        if (enEchec.length) {
          retour = `Des scénarios échouent :\n\n${rapportTexte({ ...bilan, ok: false, total: enEchec.length, reussis: 0, resultats: enEchec })}`;
          refuser(`${enEchec.length} scénario(s) visible(s) en échec`, essai);
          continue;
        }

        // 4. Le fichier rejoint le projet, avec sa provenance : toutes les tentatives, tours abandonnés compris.
        historique.push({ tour, essai, date: maintenant().toISOString(), issue: 'accepté' });
        // Écriture commune (docs/conception-edition-directe.md, section 11) : sous le verrou du projet, le fichier, le
        // retrait des anciens fichiers de l'îlot et provenance.json forment une seule intention. Les fichiers de
        // implementations/ n'entrent ni dans la base d'un brouillon ni dans sa publication : un brouillon ouvert
        // reste publiable, et sa publication ne les écrase pas.
        const destination = join(projet.modules.get(module).dossier, 'implementations', cible.ilots?.dossier ?? cible.nom, nomFichier);
        const contenu = readFileSync(fichier);
        transaction(dossierProjet, (tx) => {
          for (const ancien of fichiersDeLIlot(projet, partie.element, cible).fichiers) if (resolve(ancien) !== resolve(destination)) tx.supprimer(ancien);
          tx.ecrire(destination, contenu);
          const registre = join(dirname(destination), 'provenance.json');
          const texte = lireTexte(registre);
          const provenance = texte === null ? {} : JSON.parse(texte);
          provenance[partie.element] = {
            auteur: 'agent de code', commande: agent.trim().split(/\s+/)[0], date: maintenant().toISOString(),
            essais: historique.length, tentatives: historique, empreinte: empreinte(contenu), relecture: null,
          };
          tx.ecrireJson(registre, provenance);
        }, { ecrivain: 'atelier' });
        resultat.fichier = relative(dossierProjet, destination);
        resultat.statut = 'écrite';
        resultat.motif = null;
        break;
      }
      resultat.essais = historique.length;
      suivre(resultat);
      return resultat;
    };

    // Une partie peut dépendre d'une autre sans que sa description le dise : celles abandonnées sont
    // reprises après un tour où une autre partie a été écrite, tant que cela fait avancer.
    let file = aFaire;
    while (file.length) {
      tour += 1;
      const abandonnees = [];
      let ecrites = 0;
      for (const partie of file) {
        const resultat = await traiter(partie);
        const precedent = resultats.findIndex((r) => r.element === partie.element);
        if (precedent >= 0) resultats[precedent] = resultat; else resultats.push(resultat);
        if (resultat.statut === 'abandonnée') abandonnees.push(partie); else ecrites += 1;
      }
      file = ecrites && abandonnees.length < file.length ? abandonnees : [];
    }

    // Hors de la vue de l'agent, en fin d'atelier : les scénarios tenus à l'écart, pour toutes les parties
    // écrites à la fois, sur le vrai projet. Une partie n'est pas jugée sur un état où une autre manquait encore.
    const ecrites = resultats.filter((r) => r.statut === 'écrite');
    if (ecrites.length) {
      const couvre = (s) => s.holdout && ecrites.some((r) => (s.covers ?? []).includes(r.element));
      const juge = await jouerSur({ cible, dossierProjet, catalogue, sortie: join(base, 'application-juge'), garder: couvre });
      for (const r of ecrites) {
        const siens = juge.resultats.filter((x) => x.covers.includes(r.element));
        if (!siens.length) continue;
        const reussis = siens.filter((x) => x.ok).length;
        r.scenariosEcartes = { total: siens.length, reussis };
        if (reussis < siens.length) {
          r.statut = 'à revoir';
          r.motif = `${siens.length - reussis} scénario(s) tenu(s) à l'écart en échec : l'implémentation passe les cas montrés mais pas la spécification`;
        }
        suivre({ ...r, juge: true });
      }
    }
  } finally {
    if (!atelier) rmSync(base, { recursive: true, force: true });
  }
  return { ok: resultats.every((r) => r.statut === 'écrite'), resultats };
}
