// Studio, client : actions de la page (boutons data-action) : conversation, brouillon, hypothèses, revue d'une
// proposition, saisie, maquettes, aperçu de l'application. Chaque action finit par un redessin ou un rechargement.
import * as S from '../interface.js';
import { appeler, demander, ecrireSaisie } from './api.js';
import { avertirTaille } from './avis.js';
import { amenerEnHaut, pluriel } from './commun.js';
import { charger, dessiner, fichesDeLaRoute } from './dessin.js';
import { etat, route } from './etat.js';
import { allerALaLigne, garderTout, telechargerRevue } from './vue-revue.js';
import { basculerNouveau } from './passage.js';
import { exemple } from './vue-saisie.js';
import { ficheDe, lireFiches } from './modele.js';
import { noterAction, reprendreLesClics, retenirClic } from './clics.js';
import { saisieEnCours } from './flux.js';
import { annulerConfirmation, apresLesSaisies, demanderConfirmation, enregistrerFormulaire, envoyer, operationDuBouton, reappliquerSaisie, validerConfirmation } from './saisie.js';
import { phraseContrainte } from './surfaces-objets.js';
import { jouerDepuisLaPage } from './vue-scenarios.js';
import { amorcer, chargerVocabulaire } from './surfaces-scenarios.js';
import { approuverRendu } from './vue-documents.js';
import { agirSurLEffet } from './effet-donnees.js';
import { agirSurLaVersion } from './vue-versions.js';
import { exporterBon, fabriquerBon, signerBon, telechargerBonDetaille } from './vue-bon.js';

/**
 * Gestes des surfaces de saisie (chantier 13, étapes 6 et 7) : panneaux du menu d'actions, formulaires, confirmations
 * d'une suppression, gestes et saisies portés par un bouton (saisie-geste, saisie-envoyer). Rend true si l'action en
 * est un.
 */
async function agirSurSaisie(action, element) {
  const r = route();
  const e = r.element;
  // Un geste choisi dans un menu d'actions referme ce menu, quel qu'il soit (sans quoi la liste restait dépliée par-dessus
  // la confirmation d'une suppression : le redessin garde les détails dépliés).
  element.closest('details[data-menu-actions]')?.removeAttribute('open');
  if (action === 'panneau-ouvrir') {
    etat.panneau = element.dataset.panneau;
    etat.confirmation = null;
    etat.valeursPanneau = null;
    etat.panneauRegle = null;
    element.closest('details[data-menu-actions]')?.removeAttribute('open');
    // L'accès d'un rôle à un objet, ouvert sur la matrice d'un module : la fiche du rôle est lue d'abord.
    if (etat.panneau.startsWith('acces:') && route().vue === 'droits') await lireFiches(fichesDeLaRoute(route()), etat.index?.empreinte);
    // Le formulaire d'une étape a besoin du vocabulaire du module, lu à sa première ouverture.
    if (/^etape/.test(etat.panneau) && route().vue === 'scenarios') await chargerVocabulaire();
    dessiner();
    // « Corriger ce qu'on attend » : le formulaire s'ouvre sur les attentes.
    const attendu = etat.panneau.endsWith(':attente') ? document.querySelector('[data-groupe-etape*=":attendu"] :is(select, input)') : null;
    if (attendu) { attendu.focus(); return true; }
    document.querySelector(`:is([data-formulaire="${CSS.escape(etat.panneau)}"], [data-panneau="${CSS.escape(etat.panneau)}"]) :is(input, select, textarea)`)?.focus();
    return true;
  }
  if (action === 'panneau-fermer') {
    etat.panneau = null;
    etat.regleContrainte = null;
    etat.valeursPanneau = null;
    etat.panneauRegle = null;
    if (r.creation && r.vue === 'scenarios') { location.hash = '#/modele/scenarios'; return true; }
    dessiner();
    return true;
  }
  if (action === 'regle-ouvrir') {
    // « Créer une règle… » près d'un champ de condition (étape 8) : le formulaire s'ouvre sur place, ses choix lus sur
    // la fiche d'une fonctionnalité du module ; le panneau ouvert (accès d'un rôle, réglage d'un composant) le reste.
    const p = JSON.parse(element.dataset.regle);
    etat.panneauRegle = p;
    etat.valeursPanneau = null;
    etat.confirmation = null;
    if (p.fonctionnalite) await lireFiches([{ sorte: 'fonctionnalite', module: p.module, nom: p.fonctionnalite }], etat.index?.empreinte);
    dessiner();
    document.querySelector(`[data-formulaire="${CSS.escape(p.id)}"] :is(input, select, textarea)`)?.focus();
    return true;
  }
  if (action === 'regle-fermer') {
    etat.panneauRegle = null;
    etat.valeursPanneau = null;
    dessiner();
    return true;
  }
  if (action === 'formulaire-enregistrer') { await enregistrerFormulaire(element); return true; }
  if (action === 'saisie-reappliquer') { reappliquerSaisie(); return true; }
  if (action === 'confirmation-valider') { await validerConfirmation(); return true; }
  if (action === 'confirmation-annuler') { annulerConfirmation(); return true; }
  if (action === 'saisie-geste') {
    // Un geste confirmé d'abord (suppression, retrait) : son opération, telle quelle ou construite dans la file.
    const g = JSON.parse(element.dataset.geste);
    element.closest('details[data-menu-actions]')?.removeAttribute('open');
    etat.panneau = null;
    await demanderConfirmation({ ...g, operation: operationDuBouton(g) });
    return true;
  }
  if (action === 'saisie-envoyer') {
    const s = JSON.parse(element.dataset.saisie);
    const r = await envoyer({ element: s.element, operation: operationDuBouton(s) });
    if (r && !saisieEnCours()) dessiner();
    return true;
  }
  if (!e?.module) return false;
  const nomEntite = e.sorte === 'membre' ? e.entite : e.nom;
  const entite = { sorte: 'entite', module: e.module, nom: nomEntite };
  if (action === 'supprimer-entite') {
    const f = ficheDe(entite);
    await demanderConfirmation({ cle: `entite:${nomEntite}`, element: entite, operation: { op: 'supprimerEntite', module: e.module, entite: nomEntite }, titre: `Supprimer l'objet « ${f?.label ?? nomEntite} » ?`, ouvrir: { sorte: 'module', module: e.module } });
    return true;
  }
  if (action === 'supprimer-membre') {
    const { membre, genre } = element.dataset;
    const def = ficheDe(entite)?.definition ?? {};
    const libelle = (genre === 'attribut' ? def.attributes : def.relations)?.[membre]?.label ?? membre;
    const operation = genre === 'attribut' ? { op: 'supprimerAttribut', module: e.module, entite: nomEntite, attribut: membre } : { op: 'supprimerRelation', module: e.module, entite: nomEntite, relation: membre };
    await demanderConfirmation({ cle: `membre:${membre}`, element: entite, operation, cible: { sorte: 'membre', module: e.module, entite: nomEntite, nom: membre }, titre: `Supprimer ${genre === 'attribut' ? 'l\'attribut' : 'la relation'} « ${libelle} » ?`, ouvrir: entite });
    return true;
  }
  if (action === 'retirer-contrainte') {
    const position = Number(element.dataset.position);
    const def = ficheDe(entite)?.definition ?? {};
    const attendue = def.constraints?.[position];
    if (!attendue) return true;
    await demanderConfirmation({ cle: `contrainte:${position}`, element: entite, operation: { op: 'retirerContrainte', module: e.module, entite: nomEntite, position, attendue }, titre: `Retirer la contrainte « ${phraseContrainte(attendue, def, ficheDe(entite)?.listes) ?? attendue.message ?? 'en expression'} » ?`, verbe: 'Retirer', sansUtilise: true });
    return true;
  }
  if (action === 'supprimer-enumeration' && e.sorte === 'enumeration') {
    const f = ficheDe(e);
    await demanderConfirmation({ cle: `enumeration:${e.nom}`, element: { sorte: 'enumeration', module: e.module, nom: e.nom }, operation: { op: 'supprimerEnumeration', module: e.module, enumeration: e.nom }, titre: `Supprimer la liste « ${f?.label ?? e.nom} » ?`, ouvrir: { sorte: 'module', module: e.module } });
    return true;
  }
  return false;
}

/**
 * Message d'une acceptation sans écriture (section 12) : proposition rejouée sur l'état actuel aux mêmes lignes, ou
 * périmée. Ce qui est marqué n'est dit que s'il y a des marques (lignes, signalements, anomalies) dans la revue.
 */
function messageRelecture(code, p) {
  if (code === 'proposition-perimee') return { variant: 'warning', titre: `Rien n'est écrit : la proposition ${p.id} est périmée`, texte: 'Le projet a changé depuis cette proposition, et ses lignes ne donnent plus les mêmes changements. Recalculez-la sur l\'état actuel pour relire ce qui change.' };
  const marques = Boolean(p?.rejeu?.marques || p?.lignes?.some((l) => l.changee));
  return { variant: 'warning', titre: 'Rien n\'est écrit : le projet a changé depuis votre relecture', texte: `La proposition ${p.id} a été rejouée sur l'état actuel, avec les mêmes lignes. ${marques ? 'Relisez ce qui est marqué, puis acceptez de nouveau.' : 'Ses lignes, ses signalements et ses anomalies n\'ont pas changé : relisez-la, puis acceptez de nouveau.'}` };
}

export async function agir(action, element) {
  if (etat.occupe) { retenirClic(action, element); return; }
  etat.occupe = true;
  noterAction(action, element);
  try {
    if (action === 'nouveau-studio') { if (!basculerNouveau()) dessiner(); return; }
    if (await agirSurSaisie(action, element)) return;
    if (await agirSurLEffet(action, element) || await agirSurLaVersion(action)) return;
    const p = etat.proposition;
    if (action === 'proposer') {
      // « Proposer un changement » depuis une vue du modèle : l'assistant s'ouvre sur une nouvelle demande
      // (il prépare des propositions), avec l'élément pour cible ; ce qui était déjà saisi est gardé.
      let vise;
      try { vise = JSON.parse(element.dataset.element); } catch { return; }
      etat.conv = { demande: etat.conv.demande, suite: false, element: vise, mode: 'proposer' };
      etat.focusDemande = true;
      if (location.hash === '#/assistant') dessiner(); else location.hash = '#/assistant';
      return;
    }
    if (action === 'deplier-matrice') {
      // Matrice des rôles applicatifs : un seul module déplié à la fois ; le focus reste sur le bouton du module.
      etat.matriceDepliee = element.dataset.module;
      dessiner();
      document.querySelector(`button[data-action="deplier-matrice"][data-module="${CSS.escape(element.dataset.module)}"]`)?.focus();
      return;
    }
    if (action === 'cible-retirer') {
      etat.conv.element = null;
      dessiner();
      document.querySelector('wf-input[data-conv="demande"] textarea')?.focus();
      return;
    }
    if (action === 'conv-envoyer') {
      const demande = etat.conv.demande.trim();
      if (!demande) throw new Error('écrivez d\'abord votre demande');
      const el = etat.conv.element;
      const element = el ? Object.fromEntries(['sorte', 'module', 'fonctionnalite', 'cycle', 'nom'].filter((k) => el[k] !== undefined).map((k) => [k, el[k]])) : undefined;
      const mode = S.saisieAssistant({ modes: etat.moteur?.modes, choisi: etat.conv.mode, conversation: etat.conversation }).mode;
      const r = await appeler('POST', '/api/conversation', { demande, suite: el ? false : etat.conv.suite, mode, ...(element ? { element } : {}) });
      etat.conversation = r.conversation;
      etat.conv = { demande: '', suite: false, element: null, mode: null };
      etat.message = null;
      dessiner();
      return;
    }
    if (action === 'conv-arreter') {
      const r = await appeler('POST', '/api/conversation/arreter', {});
      etat.conversation = r.conversation;
      dessiner();
      return;
    }
    if (action === 'brouillon-ouvrir') {
      const f = await appeler('POST', '/api/brouillon/ouvrir', { nom: 'Brouillon ouvert depuis le studio' });
      etat.message = { variant: 'info', titre: `Brouillon ${f.id} ouvert`, texte: 'Vos changements porteront sur lui jusqu\'à sa publication ou son abandon.' };
      await charger({ garderMessage: true });
      return;
    }
    if (action === 'brouillon-revenir') {
      // Première étape : la confirmation dit combien d'étapes seront retirées.
      etat.retourDemande = Number(element.dataset.etape);
      dessiner();
      document.querySelector('[data-confirmation-retour] wf-button[data-action="brouillon-revenir-confirmer"] button')?.focus();
      return;
    }
    if (action === 'brouillon-revenir-annuler') {
      const n = etat.retourDemande;
      etat.retourDemande = null;
      dessiner();
      document.querySelector(`[data-etapes] wf-button[data-etape="${n}"] button`)?.focus();
      return;
    }
    if (action === 'brouillon-revenir-confirmer') {
      etat.retourDemande = null;
      // Ce que montrait la page (brouillon, dernière étape, compteur du journal) : le serveur refuse le retour
      // (etapes-changees) si une étape ou une saisie s'est ajoutée depuis, ailleurs.
      let r;
      try {
        r = await appeler('POST', '/api/brouillon/revenir', {
          etape: Number(element.dataset.etape), brouillon: element.dataset.brouillon,
          derniere: Number(element.dataset.derniere), journal: Number(element.dataset.journal),
        });
      } catch (e) {
        if (e.code !== 'etapes-changees') throw e;
        etat.message = { variant: 'warning', titre: 'Rien n\'est défait', texte: e.message };
        await charger({ garderMessage: true });
        return;
      }
      const propositions = r.annulees.map((a) => `${a.proposition} (${a.statut})`).join(', ');
      etat.message = {
        variant: r.validation.erreurs ? 'warning' : 'success',
        titre: `Brouillon ${r.fiche.id} revenu à l'étape ${r.etape}`,
        texte: `${pluriel(r.annulees.length, 'étape annulée', 'étapes annulées')}${propositions ? ` ; propositions : ${propositions}` : ''}. ${r.validation.valide ? 'Le brouillon est valide.' : `Le brouillon a ${pluriel(r.validation.erreurs, 'erreur')} : voyez les anomalies.`}`,
      };
      await charger({ garderMessage: true });
      return;
    }
    if (action === 'annuler-saisie' || action === 'refaire-saisie') {
      // Annuler ou refaire la dernière saisie de l'étape « Saisies directes » en cours (section 10).
      const sens = action === 'annuler-saisie' ? 'annuler' : 'refaire';
      // La saisie montrée par le bouton (son numéro) : le serveur refuse (pile-changee) si ce n'est plus celle-là.
      let r;
      try {
        r = await ecrireSaisie(`/api/saisies/${sens}`, { numero: Number(element?.dataset?.numero), brouillon: element?.dataset?.brouillon ?? '' }, etat.ecritures);
      } catch (e) {
        if (e.code !== 'pile-changee') throw e;
        etat.message = { variant: 'warning', titre: sens === 'annuler' ? 'Rien n\'est annulé' : 'Rien n\'est refait', texte: e.message };
        await charger({ garderMessage: true });
        return;
      }
      const erreurs = r.introduites.filter((a) => a.gravite === 'erreur').length;
      etat.message = {
        variant: erreurs ? 'warning' : 'success',
        titre: sens === 'annuler' ? 'Saisie annulée' : 'Saisie refaite',
        texte: `${r.ligne.resumes.join(' ; ')}${erreurs ? ` ${pluriel(erreurs, 'erreur introduite', 'erreurs introduites')} : voyez les anomalies.` : ''}${r.corrigees.length ? ` ${pluriel(r.corrigees.length, 'anomalie corrigée', 'anomalies corrigées')}.` : ''}`,
      };
      await charger({ garderMessage: true });
      return;
    }
    if (action === 'brouillon-publier') {
      const r = await appeler('POST', '/api/brouillon/publier', {});
      // En mots de l'analyste : le décompte des changements et des modules ; les fichiers, repliés (remarque 8).
      const modules = new Set([...r.ecrits, ...r.supprimes].map((f) => /^modules\/([^/]+)\//.exec(f)?.[1]).filter(Boolean));
      etat.message = {
        variant: 'success', titre: `Brouillon ${r.fiche.id} publié dans le projet`,
        texte: `${pluriel(r.fiche.changements.length, 'changement publié', 'changements publiés')}${modules.size ? `, dans ${pluriel(modules.size, 'module')}` : ''}.`,
        detail: { titre: 'Fichiers du projet écrits', texte: `${r.ecrits.join(', ') || 'aucun'}${r.supprimes.length ? ` ; supprimés : ${r.supprimes.join(', ')}` : ''}.` },
      };
      // Publié depuis sa relecture : le brouillon n'existe plus, la page « Brouillon » dit ce qui a été écrit.
      if (route().vue === 'relecture') { etat.garderMessage = true; location.hash = '#/brouillon'; return; }
      await charger({ garderMessage: true });
      return;
    }
    if (action === 'brouillon-abandonner') {
      const r = await appeler('POST', '/api/brouillon/abandonner', { motif: etat.motifs.brouillon ?? '' });
      etat.motifs.brouillon = '';
      etat.message = { variant: 'info', titre: `Brouillon ${r.id} abandonné`, texte: 'Rien n\'a été écrit dans le projet.' };
      await charger({ garderMessage: true });
      return;
    }
    if (action === 'scenario-amorce') { amorcer(element.dataset.titre); return; }
    if (action === 'scenario-deplier') {
      // Les étapes repliées seulement : les menus d'actions sont aussi des <details>, et restent fermés.
      for (const d of document.querySelectorAll('[data-etapes-scenario] details:not([data-menu-actions])')) d.open = true;
      return;
    }
    if (action === 'scenarios-jouer' || action === 'scenario-jouer') {
      if (route().vue === 'scenarios') { await jouerDepuisLaPage(action === 'scenario-jouer' ? element.dataset.scenario : null); return; }
      etat.message = { variant: 'info', titre: 'Scénarios en cours…', texte: 'Sur le moteur de référence, données du jeu d\'essai.' };
      dessiner();
      etat.besoin = await appeler('POST', '/api/scenarios/jouer', action === 'scenario-jouer' ? { scenario: element.dataset.scenario } : {});
      etat.message = null;
      dessiner();
      return;
    }
    if (action === 'hypothese-rejet-saisir') {
      etat.rejet = element.dataset.hypothese;
      etat.onglets.besoin = 1;
      dessiner();
      document.querySelector(`[data-rejet="${CSS.escape(etat.rejet)}"] input`)?.focus();
      return;
    }
    if (action === 'hypothese-rejet-annuler') {
      etat.rejet = null;
      dessiner();
      return;
    }
    if (action === 'hypothese-confirmer' || action === 'hypothese-rejeter') {
      const id = element.dataset.hypothese;
      const verbe = action === 'hypothese-confirmer' ? 'confirmer' : 'rejeter';
      const r = await appeler('POST', `/api/hypotheses/${encodeURIComponent(id)}/${verbe}`, { motif: verbe === 'rejeter' ? (etat.motifs[id] ?? '') : '' });
      delete etat.motifs[id];
      etat.rejet = null;
      etat.onglets.besoin = 1; // la page se redessine sur l'onglet où l'analyste décidait
      etat.message = { variant: 'success', titre: `Hypothèse ${id} ${verbe === 'confirmer' ? 'confirmée' : 'rejetée'}`, texte: `Décision tracée (proposition ${r.proposition}, origine analyste).${verbe === 'rejeter' ? ' Elle reste visible, grisée, avec son motif.' : ''}`, liens: [{ libelle: `Voir la proposition ${r.proposition}`, href: `#/propositions/${r.proposition}`, interne: true }] };
      await charger({ garderMessage: true });
      return;
    }
    if (action === 'bon-section') {
      const titre = document.querySelector(`[data-bon-section="${CSS.escape(element.dataset.section)}"] h2`);
      amenerEnHaut(titre);
      titre?.focus({ preventScroll: true });
      return;
    }
    if (action === 'bon-fabriquer') { await fabriquerBon(); return; }
    if (action === 'bon-signer') { await signerBon(element.dataset.role); return; }
    if (action === 'bon-exporter') { await exporterBon(); return; }
    if (action === 'bon-detail') { await telechargerBonDetaille(); return; }
    if (action === 'approuver-rendu') {
      // « Approuver ce rendu » (docs/conception-documents.md, décision 9) : une décision de l'analyste, tracée comme
      // une proposition de source « analyste », écrite là où vit la version relue (brouillon ouvert, sinon projet).
      try {
        const r = await approuverRendu(element.dataset.module, element.dataset.nom);
        etat.message = { variant: 'success', titre: 'Rendu approuvé', texte: `Approbation consignée dans signoffs.json (proposition ${r.proposition}, origine analyste). Le bon de livraison rejouera ce scénario et recomparera les valeurs.`, liens: [{ libelle: `Voir la proposition ${r.proposition}`, href: `#/propositions/${r.proposition}`, interne: true }] };
      } catch (e) {
        etat.message = { variant: e.code === 'rendu-change' ? 'warning' : 'error', titre: e.code === 'rendu-change' ? 'Rien n\'est approuvé : le rendu a changé' : 'Rien n\'est approuvé', texte: e.message };
      }
      await charger({ garderMessage: true });
      return;
    }
    if (action === 'deposer-gabarit') {
      // Dépôt d'un gabarit : le fichier part à POST /api/ressources (contrôlé, gardé sous .defar/depots/), puis une
      // saisie deposerGabarit le met en place dans le module, sous templates/.
      const module = element.dataset.module;
      const entree = element.closest('[data-depot-gabarit]')?.querySelector('input[type="file"]');
      const fichier = entree?.files?.[0];
      if (!fichier) throw new Error('choisissez d\'abord un fichier PDF');
      const corps = new FormData();
      corps.append('fichier', fichier);
      corps.append('sorte', 'gabarit');
      corps.append('module', module);
      const reponse = await demander('/api/ressources', { method: 'POST', body: corps });
      const depot = await reponse.json().catch(() => ({}));
      if (depot.code === 'projet-trop-grand') { avertirTaille(fichier.name, depot.details.tailleMo); return; }
      if (!reponse.ok) {
        etat.message = { variant: 'error', titre: 'Gabarit refusé', texte: depot.erreur ?? `erreur ${reponse.status}` };
        dessiner();
        return;
      }
      await envoyer({ element: { sorte: 'module', module }, operation: { op: 'deposerGabarit', module, depot: depot.depot, nom: depot.chemin.split('/').at(-1) } });
      return;
    }
    if (action === 'deposer-fichier-import') {
      // Dépôt d'un fichier d'import d'essai fictif (docs/conception-reprise.md, étape 5) : même chemin que le gabarit,
      // sorte fichier-d-import, mis en place sous imports/ par deposerFichierDImport (réservé à l'analyste).
      const module = element.dataset.module;
      const fichier = element.closest('[data-depot-fichier-import]')?.querySelector('input[type="file"]')?.files?.[0];
      if (!fichier) throw new Error('choisissez d\'abord un fichier CSV');
      const corps = new FormData();
      corps.append('fichier', fichier);
      corps.append('sorte', 'fichier-d-import');
      corps.append('module', module);
      const reponse = await demander('/api/ressources', { method: 'POST', body: corps });
      const depot = await reponse.json().catch(() => ({}));
      if (depot.code === 'projet-trop-grand') { avertirTaille(fichier.name, depot.details.tailleMo); return; }
      if (!reponse.ok) {
        etat.message = { variant: 'error', titre: 'Fichier refusé', texte: depot.erreur ?? `erreur ${reponse.status}` };
        dessiner();
        return;
      }
      await envoyer({ element: { sorte: 'module', module }, operation: { op: 'deposerFichierDImport', module, depot: depot.depot, nom: depot.chemin.split('/').at(-1) } });
      return;
    }
    if (action === 'exemple') { exemple(); dessiner(); return; }
    if (action === 'accepter' || action === 'accepter-brouillon') {
      // Une version relue par le flux mais pas encore dessinée (redessin reporté sous une saisie) : rien n'est envoyé,
      // la revue est redessinée et l'analyste accepte par un second clic (section 12).
      const montree = etat.versionMontree;
      if (!montree || montree.id !== p.id || montree.version !== (p.version ?? null) || montree.statut !== p.statut) {
        etat.message = messageRelecture(p.statut === 'périmée' ? 'proposition-perimee' : 'proposition-rejouee', p);
        dessiner();
        return;
      }
      const etatR = S.etatRevue(p, etat.decisions, etat.entraines.map((x) => x.indice));
      if (!etatR.pret) throw new Error(etatR.raison === 'à trancher' ? 'faites d\'abord un choix pour chaque ligne (Garder ou Écarter)' : 'aucune ligne retenue');
      let r;
      try {
        // Version relue (conception-edition-directe.md, section 12) : celle de la revue dessinée, pas celle que le flux
        // a pu ranger sans la dessiner (etat.versionMontree) ; rien n'est écrit si l'état a changé depuis.
        r = await appeler('POST', `/api/propositions/${p.id}/accepter`, { indices: etatR.retenues, brouillon: action === 'accepter-brouillon', version: montree.version });
      } catch (e) {
        if (e.code !== 'proposition-rejouee' && e.code !== 'proposition-perimee') throw e;
        etat.message = null;
        await charger();
        etat.message = messageRelecture(e.code, etat.proposition ?? p);
        dessiner();
        return;
      }
      etat.proposition = r.proposition;
      const ou = r.cible === 'brouillon' ? `le brouillon ${r.brouillon}` : 'le projet';
      etat.message = {
        variant: r.valide ? 'success' : 'warning',
        titre: `${pluriel(r.acceptees, 'ligne écrite', 'lignes écrites')} dans ${ou}`,
        texte: `${pluriel(r.rejetees, 'ligne rejetée', 'lignes rejetées')}. ${r.valide ? `${r.cible === 'brouillon' ? 'Le brouillon' : 'Le projet'} est valide.` : `${r.cible === 'brouillon' ? 'Le brouillon' : 'Le projet'} a ${pluriel(r.erreurs.length, 'erreur')} : voyez les anomalies.`}${r.cible === 'brouillon' ? ' Essayez-le, puis publiez-le ou abandonnez-le.' : ''}`,
        ...(r.cible === 'brouillon' ? { liens: [{ libelle: 'Voir le brouillon', href: '#/brouillon', interne: true }] } : {}),
      };
      await charger({ garderMessage: true });
      return;
    }
    if (action === 'recalculer') {
      // Recalcul sans assistant, sous le même numéro (section 12) : les lignes qui changent sont marquées, et les
      // choix faits sur les lignes inchangées sont gardés.
      const r = await appeler('POST', `/api/propositions/${p.id}/recalculer`, {});
      etat.proposition = r.proposition;
      for (const l of r.recalcul.lignes) delete etat.decisions[l.indice];
      Object.assign(etat, { entraines: [], rejeu: null, rejeuCle: null, effets: null });
      const n = r.recalcul.lignes.length;
      etat.message = { variant: n ? 'warning' : 'success', titre: `Proposition ${p.id} recalculée sur l'état actuel`, texte: n ? `${pluriel(n, 'ligne a changé', 'lignes ont changé')} depuis votre relecture : ${n > 1 ? 'elles sont marquées' : 'elle est marquée'}. Relisez-${n > 1 ? 'les' : 'la'} avant d'accepter.` : 'Aucune ligne ne change : vous pouvez l\'accepter.' };
      await charger({ garderMessage: true });
      return;
    }
    if (action === 'revue-tout-garder') { garderTout(); return; }
    if (action === 'revue-cause') { allerALaLigne(Number(element.dataset.indice)); return; }
    if (action === 'refaire-assistant') {
      // Une ligne ne s'applique plus : la demande et la raison passent à l'assistant, en mode Proposer ; l'analyste
      // relit le texte et l'envoie.
      const raison = p.peremption?.texte ?? 'le projet a changé depuis cette proposition';
      etat.conv = { demande: `Refaire la proposition ${p.id} sur l'état actuel du projet : « ${p.demande ?? ''} ». Elle est périmée : ${raison}.`, suite: false, element: null, mode: 'proposer' };
      location.hash = '#/assistant';
      return;
    }
    if (action === 'revue-demander') {
      etat.message = { variant: 'info', titre: 'Préparation de la page de revue…', texte: 'Le modèle après la proposition est exécuté avec le jeu d\'essai : chaque écran touché est montré une fois, tel que le voit une personne qui le voit.' };
      dessiner();
      const r = await appeler('POST', `/api/propositions/${p.id}/revue`, etat.personasRevue.length ? { personas: etat.personasRevue } : {});
      etat.proposition = r.proposition;
      etat.message = { variant: 'success', titre: `Revue demandée : proposition ${p.id} en revue`, texte: `Page enregistrée sous ${r.chemin}. Transmettez-la au relecteur ; vous pourrez enregistrer son retour ici. La proposition reste à accepter ou à refuser.` };
      await charger({ garderMessage: true });
      // Le focus va à l'encart « Revue demandée » (le bouton cliqué n'existe plus après le redessin).
      document.querySelector('[data-revue-demandee]')?.focus();
      await telechargerRevue(r.fichier);
      return;
    }
    if (action === 'revue-brouillon-demander') {
      // Revue d'un brouillon entier (décision 10) : la page exportée porte sur la différence finale.
      etat.message = { variant: 'info', titre: 'Préparation de la page de revue…', texte: 'Le brouillon est exécuté avec le jeu d\'essai : chaque écran touché est montré une fois, tel que le voit une personne qui le voit.' };
      dessiner();
      const r = await appeler('POST', '/api/brouillon/revue', etat.personasRevue.length ? { personas: etat.personasRevue } : {});
      etat.message = { variant: 'success', titre: `Revue demandée : brouillon ${r.brouillon.id} en revue`, texte: `Page enregistrée sous ${r.chemin}. Transmettez-la au relecteur. Le brouillon reste à publier ou à abandonner ici.` };
      await charger({ garderMessage: true });
      document.querySelector('[data-revue-demandee]')?.focus();
      await telechargerRevue(r.fichier);
      return;
    }
    if (action === 'revue-telecharger') {
      await telechargerRevue(element.dataset.fichier);
      return;
    }
    if (action === 'revue-retour-saisir' || action === 'revue-retour-annuler') {
      etat.saisieRetour = action === 'revue-retour-saisir';
      dessiner();
      document.querySelector(etat.saisieRetour ? 'wf-input[data-motif="retour-auteur"] input' : 'wf-button[data-action="revue-retour-saisir"] button')?.focus();
      return;
    }
    if (action === 'revue-retour') {
      const auteur = (etat.motifs['retour-auteur'] ?? '').trim();
      const texte = (etat.motifs['retour-texte'] ?? '').trim();
      if (!auteur || !texte) throw new Error('indiquez le relecteur et son retour');
      const r = await appeler('POST', `/api/propositions/${p.id}/retours`, { auteur, texte });
      etat.proposition = r.proposition;
      etat.saisieRetour = false;
      delete etat.motifs['retour-auteur'];
      delete etat.motifs['retour-texte'];
      etat.message = { variant: 'success', titre: 'Retour du relecteur enregistré', texte: `Retour de ${auteur}, gardé avec la proposition ${p.id}.` };
      await charger({ garderMessage: true });
      // Le focus va au retour qui vient d'être enregistré (le formulaire a disparu).
      [...document.querySelectorAll('[data-retour]')].at(-1)?.focus();
      return;
    }
    if (action === 'refuser') {
      await appeler('POST', `/api/propositions/${p.id}/refuser`, {});
      etat.message = { variant: 'info', titre: `Proposition ${p.id} refusée`, texte: 'Rien n\'a été écrit dans le projet.' };
      await charger({ garderMessage: true });
      return;
    }
    if (action === 'preparer') {
      const f = etat.formulaire;
      let perimetre;
      let operations;
      try { perimetre = f.perimetre.trim() ? JSON.parse(f.perimetre) : []; } catch (e) { throw new Error(`périmètre illisible : ${e.message}`); }
      try { operations = JSON.parse(f.operations); } catch (e) { throw new Error(`opérations illisibles : ${e.message}`); }
      if (!Array.isArray(operations)) operations = [operations];
      const cree = await appeler('POST', '/api/propositions', { demande: f.demande, perimetre, operations });
      etat.message = { variant: 'info', titre: `Proposition ${cree.id} préparée`, texte: 'Rien n\'est écrit tant que vous n\'avez pas accepté.' };
      etat.formulaire = { demande: '', perimetre: '', operations: '' };
      etat.garderMessage = true;
      location.hash = `#/propositions/${cree.id}`;
      return;
    }
    if (action === 'maquettes') {
      etat.message = { variant: 'info', titre: 'Génération des maquettes…' };
      dessiner();
      const r = await appeler('POST', '/api/maquettes', {});
      etat.message = { variant: 'success', titre: `Maquettes générées (${pluriel(r.pages, 'page')})`, texte: r.avertissements?.length ? `${pluriel(r.avertissements.length, 'avertissement')}.` : 'Depuis le modèle tel qu\'il est.', liens: [{ libelle: 'Ouvrir les maquettes', href: r.url }] };
      dessiner();
      return;
    }
    if (action === 'essayer') {
      // Studio Web : l'essai s'ouvre à la place de la page, et « Quitter l'essai » y ramène ; la saisie en cours d'abord.
      if (etat.projetWeb) {
        const avant = etat.statutSaisie;
        await apresLesSaisies();
        if (etat.statutSaisie !== avant && etat.statutSaisie?.variant === 'erreur') { etat.message = { variant: 'warning', titre: 'L\'essai n\'est pas lancé', texte: 'Votre dernière saisie n\'est pas enregistrée. Corrigez-la, ou cliquez encore sur « Essayer » pour partir sans elle.' }; dessiner(); return; }
        const r = await appeler('POST', '/api/essayer', {});
        location.assign(`${r.url}#${new URLSearchParams({ theme: window.defarTheme?.choix() ?? 'auto', retour: location.hash })}`);
        return;
      }
      // L'onglet s'ouvre pendant le clic, sans quoi le navigateur le bloquerait ; il reçoit l'adresse quand l'aperçu répond.
      const onglet = window.open('', '_blank');
      etat.message = { variant: 'info', titre: 'Démarrage de l\'aperçu…' };
      dessiner();
      let r;
      try { r = await appeler('POST', '/api/essayer', {}); } catch (e) { onglet?.close(); throw e; }
      if (onglet) { onglet.opener = null; onglet.location.href = r.url; }
      etat.message = { variant: 'success', titre: `Aperçu de « ${r.application} » démarré${r.brouillon ? ` sur le brouillon ${r.brouillon}` : ''}`, texte: r.interface ? (onglet ? 'Il s\'ouvre dans un nouvel onglet.' : 'Ouvrez-le par le lien ci-dessous.') : `API seule (aucune interface construite dans clients/web/dist). En dehors du studio : ${r.commande}`, liens: [{ libelle: 'Ouvrir l\'aperçu', href: r.url }] };
      dessiner();
    }
  } catch (e) {
    etat.message = { variant: 'error', titre: 'Action impossible', texte: `${e.message}${e.indice !== undefined && e.indice !== null ? ` (opération ${e.indice + 1})` : ''}` };
    // Une décision refusée (proposition périmée, déjà décidée ailleurs) : on montre l'état réel.
    if (['revue-demander', 'revue-brouillon-demander', 'revue-retour', 'accepter', 'accepter-brouillon', 'refuser', 'recalculer', 'brouillon-revenir-confirmer', 'brouillon-publier', 'brouillon-abandonner', 'hypothese-confirmer', 'hypothese-rejeter', 'annuler-saisie', 'refaire-saisie'].includes(action)) await charger({ garderMessage: true }).catch(() => dessiner());
    else dessiner();
  } finally {
    etat.occupe = false;
    reprendreLesClics();
  }
}
