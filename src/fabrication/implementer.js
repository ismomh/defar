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
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chargerProjet } from '../projet.js';
import { verifierProjet } from '../validateur.js';
import { resoudreProjet } from '../resolution.js';
import { creerMoteur } from '../execution/moteur.js';
import { creerApi } from '../execution/api.js';
import { chargerImplementations } from '../execution/implementations.js';
import { jouerScenarios, rapportTexte, transportHttp, transportLocal } from '../execution/scenarios.js';
import { chargerCible, cibleDeReference, fichiersDeLIlot } from './cibles.js';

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

/** Retire d'une copie de projet les scénarios tenus à l'écart. Rend leur nombre. */
function retirerLesScenariosEcartes(dossier) {
  let retires = 0;
  const visiter = (d) => {
    for (const f of readdirSync(d, { withFileTypes: true })) {
      const chemin = join(d, f.name);
      if (f.isDirectory()) visiter(chemin);
      else if (f.name === 'scenarios.json') {
        const document = JSON.parse(readFileSync(chemin, 'utf8'));
        const gardes = (document.scenarios ?? []).filter((s) => !s.holdout);
        retires += (document.scenarios ?? []).length - gardes.length;
        writeFileSync(chemin, `${JSON.stringify({ ...document, scenarios: gardes }, null, 2)}\n`);
      }
    }
  };
  visiter(dossier);
  return retires;
}

/** Charge, valide et résout un projet. */
async function preparer(dossierProjet, catalogue) {
  const projet = await chargerProjet(dossierProjet, { catalogue });
  const { valide, anomalies } = verifierProjet(projet);
  if (!valide) throw new Error(`le projet est invalide : ${anomalies.filter((a) => a.gravite === 'erreur').map((a) => a.message).slice(0, 3).join(' ; ')}`);
  return { projet, ...resoudreProjet(projet) };
}

/** Joue des scénarios d'un projet sur une cible : en direct pour la référence, par l'application sinon. */
async function jouerSur({ cible, dossierProjet, catalogue, sortie, garder }) {
  const { projet, modele, essai } = await preparer(dossierProjet, catalogue);
  const scenarios = essai.scenarios.filter(garder);
  if (cible.nom === cibleDeReference.nom) {
    const { implementations } = await chargerImplementations(projet, modele);
    const moteur = creerMoteur(modele, { implementations, essai });
    moteur.reinitialiser();
    return jouerScenarios({ modele, essai, transport: transportLocal(creerApi(moteur)), scenarios });
  }
  const assemble = await cible.assembler({ dossierProjet, catalogue, sortie, essai: true });
  await cible.construire({ dossier: assemble.dossier });
  const application = await cible.demarrer({ dossier: assemble.dossier, dossierProjet, catalogue, port: 0, essai: true });
  try {
    return await jouerScenarios({ modele, essai, transport: transportHttp(application.url), scenarios });
  } finally {
    await application.arreter();
  }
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
  if (scenarios.length) {
    l.push('Ces scénarios décrivent le comportement attendu et doivent réussir (ils sont dans les fichiers `scenarios.json` du projet) :');
    l.push('');
    for (const s of scenarios) l.push(`- \`${s.id}\` — ${s.label}`);
    l.push('');
    l.push('```');
    l.push(`node ${join(defar, 'bin/scenarios.js')} ${dossiers.projet}${dossiers.catalogue ? ` -c ${dossiers.catalogue}` : ''}${scenarios.map((s) => ` --seulement ${s.id}`).join('')}`);
    l.push('```');
    l.push('');
  }
  l.push('Les scénarios du projet qui réussissaient avant ton travail doivent continuer de réussir :');
  l.push('');
  l.push('```');
  l.push(`node ${join(defar, 'bin/scenarios.js')} ${dossiers.projet}${dossiers.catalogue ? ` -c ${dossiers.catalogue}` : ''}`);
  l.push('```');
  l.push('');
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

/**
 * Fait écrire par un agent les parties à implémenter qui n'ont pas d'implémentation pour la cible.
 * @param {object} options
 * @param {string} options.dossierProjet
 * @param {string} [options.catalogue]
 * @param {string} [options.cible] « reference » par défaut
 * @param {string[]} [options.elements] parties à (ré)écrire ; par défaut, celles qui manquent
 * @param {string} options.agent commande de l'agent de code
 * @param {number} [options.essais] nombre d'essais par partie (2 par défaut)
 * @param {number} [options.delai] délai d'un essai en millisecondes (15 minutes par défaut)
 * @param {string} [options.atelier] dossier de travail (un dossier temporaire par défaut, supprimé à la fin)
 * @param {(e: object) => void} [options.suivre]
 * @param {() => Date} [options.maintenant]
 * @returns {Promise<{ ok: boolean, resultats: object[] }>}
 */
export async function implementer({ dossierProjet, catalogue = null, cible: nomCible = cibleDeReference.nom, elements = null, agent, essais = 2, delai = 15 * 60_000, atelier = null, suivre = () => {}, maintenant = () => new Date() }) {
  if (!agent) throw new Error('aucune commande d\'agent n\'est donnée (--agent ou variable DEFAR_AGENT)');
  const cible = await chargerCible(nomCible);
  const { projet, modele } = await preparer(dossierProjet, catalogue);
  const defar = fileURLToPath(new URL('../..', import.meta.url));
  const aFaire = modele.toImplement.filter((p) => {
    if (elements) return elements.includes(p.element);
    const { integree, fichiers } = fichiersDeLIlot(projet, p.element, cible);
    return !integree && !fichiers.length;
  });
  for (const e of elements ?? []) if (!modele.toImplement.some((p) => p.element === e)) throw new Error(`« ${e} » n'est pas une partie à implémenter du projet`);

  const base = atelier ?? mkdtempSync(join(tmpdir(), 'defar-atelier-'));
  const resultats = [];
  try {
    // Une partie peut dépendre d'une autre (un calcul qui en somme un autre) : celles abandonnées sont
    // reprises après un tour où une autre partie a été écrite, tant que cela fait avancer.
    let numero = 0;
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
      const ecartes = retirerLesScenariosEcartes(dossiers.projet) + (catalogue ? retirerLesScenariosEcartes(dossiers.catalogue) : 0);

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
        const depart = await jouerSur({ cible, dossierProjet: dossiers.projet, catalogue: dossiers.catalogue, sortie: join(coulisses, 'application-depart'), garder: () => true });
        toleres = new Set(depart.resultats.filter((r) => !r.ok && !siens.has(r.id)).map((r) => r.id));
      } catch {
        // Sans état de départ (l'application ne se construit pas sans la partie), tout devra réussir.
      }
      const consigne = redigerConsigne({ partie, modele: copie.modele, cible, fichier: relative(racine, fichier), dossiers: { projet: 'projet', catalogue: catalogue ? 'catalogue' : null }, scenarios: visibles, dejaEnEchec: [...toleres], defar });
      writeFileSync(join(racine, 'CONSIGNE.md'), consigne);
      const avant = releve(racine);

      const resultat = { element: partie.element, usage: partie.usage, statut: 'abandonnée', essais: 0, fichier: null, scenariosEcartes: null, motif: null };
      let retour = '';
      for (let essai = 1; essai <= essais; essai += 1) {
        resultat.essais = essai;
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
          retirerLesScenariosEcartes(dossiers.projet);
          if (catalogue) retirerLesScenariosEcartes(dossiers.catalogue);
          retour = `Tu as modifié autre chose que le fichier demandé : ${touches.slice(0, 10).join(', ')}. Ces modifications ont été annulées. N'écris que \`${relative(racine, fichier)}\`.`;
          resultat.motif = `l'agent a modifié autre chose que son fichier (${touches.slice(0, 5).join(', ')})`;
          continue;
        }
        if (!existsSync(fichier) || !statSync(fichier).size) {
          retour = `Le fichier \`${relative(racine, fichier)}\` n'a pas été écrit${code === 0 ? '' : ` (la commande s'est terminée avec le code ${code})`}.`;
          const dernier = sortie.trim().split('\n').filter(Boolean).at(-1);
          resultat.motif = `le fichier demandé n'a pas été écrit${dernier ? ` — l'agent a répondu : ${dernier.slice(0, 200)}` : ''}`;
          continue;
        }

        // 2. Les scénarios visibles réussissent, sauf ceux qui échouaient déjà pour une autre raison.
        let bilan;
        try {
          bilan = await jouerSur({ cible, dossierProjet: dossiers.projet, catalogue: dossiers.catalogue, sortie: join(coulisses, 'application'), garder: () => true });
        } catch (e) {
          retour = `L'implémentation ne se charge pas : ${e.message}`;
          resultat.motif = retour;
          continue;
        }
        const enEchec = bilan.resultats.filter((r) => !r.ok && !toleres.has(r.id));
        if (enEchec.length) {
          retour = `Des scénarios échouent :\n\n${rapportTexte({ ...bilan, ok: false, total: enEchec.length, reussis: 0, resultats: enEchec })}`;
          resultat.motif = `${enEchec.length} scénario(s) visible(s) en échec`;
          continue;
        }

        // 3. Le fichier rejoint le projet, avec sa provenance.
        const destination = join(projet.modules.get(module).dossier, 'implementations', cible.ilots?.dossier ?? cible.nom, nomFichier);
        mkdirSync(dirname(destination), { recursive: true });
        for (const ancien of fichiersDeLIlot(projet, partie.element, cible).fichiers) rmSync(ancien);
        cpSync(fichier, destination);
        const registre = join(dirname(destination), 'provenance.json');
        const provenance = existsSync(registre) ? JSON.parse(readFileSync(registre, 'utf8')) : {};
        provenance[partie.element] = { auteur: 'agent de code', commande: agent.trim().split(/\s+/)[0], date: maintenant().toISOString(), essais: essai, empreinte: empreinte(readFileSync(destination)), relecture: null };
        writeFileSync(registre, `${JSON.stringify(provenance, null, 2)}\n`);
        resultat.fichier = relative(dossierProjet, destination);
        resultat.statut = 'écrite';
        resultat.motif = null;

        // 4. Hors de la vue de l'agent : les scénarios tenus à l'écart qui couvrent cette partie.
        if (ecartes) {
          const juge = await jouerSur({ cible, dossierProjet, catalogue, sortie: join(coulisses, 'application-juge'), garder: (s) => s.holdout && (s.covers ?? []).includes(partie.element) });
          resultat.scenariosEcartes = { total: juge.total, reussis: juge.reussis };
          if (!juge.ok) {
            resultat.statut = 'à revoir';
            resultat.motif = `${juge.total - juge.reussis} scénario(s) tenu(s) à l'écart en échec : l'implémentation passe les cas montrés mais pas la spécification`;
          }
        }
        break;
      }
      suivre(resultat);
      return resultat;
    };
    let file = aFaire;
    while (file.length) {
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
  } finally {
    if (!atelier) rmSync(base, { recursive: true, force: true });
  }
  return { ok: resultats.every((r) => r.statut === 'écrite'), resultats };
}
