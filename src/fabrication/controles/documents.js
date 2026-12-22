// Famille « documents » (docs/conception-documents.md, section 10 ; docs/execution.md, « Documents ») : le document
// d'un enregistrement, joué en boîte noire pour chaque document du modèle et chaque persona.
//  - rendu à la demande permis ou refusé : 404 si l'enregistrement n'est pas visible (403 sans aucun droit sur
//    l'entité, comme la fiche), 403 s'il l'est sans qu'un rôle qui cite le document le voie, 200 sinon ; la réponse
//    suit _allowed.documents de la fiche, et le modèle : un persona dont aucun rôle ne cite le document ne l'obtient
//    jamais, un persona dont tous les rôles qui lisent l'entité le citent l'obtient sur chaque enregistrement de sa
//    liste, sauf s'il la lit pour y remplacer un approbateur absent, ce qui ne donne pas d'autre droit
//    (docs/conception-remplacements.md, D1) ; un format inconnu est refusé (400) ;
//  - valeurs canoniques égales à celles de l'oracle (l'exécution de référence du même modèle), pour chaque persona
//    et comme le système, sur un enregistrement amené à son état par les étapes d'un scénario (jamais sur une ligne
//    chargée telle quelle du jeu d'essai, qui n'a pas d'historique) : chaque observation d'un document par un
//    scénario (constat document) est relevée sur l'application et sur l'oracle, avec, pour chaque persona, la fiche,
//    le statut du rendu et ses valeurs (?format=values) ; les statuts égaux couvrent les cas de deux rôles dont un
//    seul cite le document et de la portée, les valeurs égales le chemin cloisonné laissé vide ; record, producedAt
//    et le code de vérification (propre à chaque cible, décision 17) ne sont pas comparés ;
//  - mention « non définitif » dans les valeurs à la demande, et valeurs.json du PDF égal à ?format=values (lu avec
//    @pdfme/pdf-lib, aucun lecteur de texte PDF n'est requis) ;
//  - production : le document figé observé est attaché (attribut rempli), définitif, son fichier se télécharge,
//    son valeurs.json est celui observé, et son code de vérification se résout vers ce document avec l'empreinte du
//    fichier ;
//  - spécimen (membre renderOnly) : servi sans identifiant, et GET /api/files/{id} répond 404 à chaque persona,
//    son déposant et son titulaire compris.
import { createHash } from 'node:crypto';
import { cheminDe, dire, droitsSur, niveauMaximal, premierEcart } from './contexte.js';
import { jouerScenarios } from '../../execution/scenarios.js';
import { valeursJointes } from '../../pdf/pdf.js';

const MENTION_NON_DEFINITIF = 'Document non définitif';
const MENTION_DEFINITIF = 'Document définitif';
/** PNG fictif de 1 × 1 pixel déposé comme spécimen par le contrôle. */
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';

const sha256 = (octets) => createHash('sha256').update(octets).digest('hex');
const estObjet = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/** Champs d'un document dont la source est le code de vérification. */
const champsDeVerification = (d) => Object.entries(d.fields ?? {}).filter(([, s]) => s?.verification).map(([nom]) => nom);
const champsDeStatut = (d) => Object.entries(d.fields ?? {}).filter(([, s]) => s?.status).map(([nom]) => nom);

/** Valeurs canoniques comparables d'une cible à l'autre : sans record ni producedAt, le code remplacé par sa présence. */
function comparables(valeurs, d) {
  if (!estObjet(valeurs)) return valeurs ?? null;
  const { record, producedAt, ...reste } = valeurs;
  const fields = { ...(reste.fields ?? {}) };
  for (const nom of champsDeVerification(d)) if (fields[nom] !== null && fields[nom] !== undefined) fields[nom] = '<code>';
  return { ...reste, fields };
}

/** Attributs attachTo des actions produce de ce document. */
function attributsDeProduction(modele, refDoc) {
  const noms = new Set();
  for (const w of modele.workflows ?? []) {
    for (const t of w.transitions ?? []) for (const a of t.onComplete ?? []) if (a.produce?.document === refDoc) noms.add(a.produce.attachTo);
  }
  return [...noms];
}

/** La fiche est lue, ou peut l'être, pour y décider à la place d'une autre personne. */
const enRemplacement = (fiche, login) => (fiche?._approval?.steps ?? []).some((s) => (s.onBehalfOf && s.by?.login === login)
  || (s.approvers ?? []).some((a) => (a.replacedBy ?? []).some((x) => x.login === login)));

export async function controlerDocuments({ modele, essai, ressources, personas, appel, reference, noter, reinitialiser, lister }) {
  const documents = Object.entries(modele.documents ?? {});
  const registres = Object.entries(modele.entities).flatMap(([ref, e]) => Object.entries(e.members)
    .filter(([, m]) => m.kind === 'attribute' && m.renderOnly).map(([nom, m]) => ({ ref, nom, holder: m.renderOnly.holder })));
  if (!documents.length && !registres.length) return;

  const citants = (refDoc) => new Set(Object.entries(modele.moduleRoles ?? {}).filter(([, r]) => (r.documents ?? []).includes(refDoc)).map(([nom]) => nom));
  const chemin = (d, id) => `${cheminDe(d.entity)}/${id}/_documents/${d.name}`;

  /**
   * Relevé d'un document sur un enregistrement, par un transport : pour chaque persona, la fiche (statut, documents
   * annoncés) et le rendu à la demande (statut, valeurs).
   */
  async function releverParPersona(par, d, id) {
    const releve = {};
    for (const p of personas) {
      const fiche = await par('GET', `${cheminDe(d.entity)}/${id}`, { persona: p.id });
      const r = await par('GET', chemin(d, id), { persona: p.id, requete: { format: 'values' } });
      releve[p.id] = {
        fiche: fiche.status,
        remplacant: enRemplacement(fiche.corps, p.login ?? p.id),
        annonce: fiche.status === 200 ? (fiche.corps?._allowed?.documents ?? []).includes(d.name) : null,
        statut: r.status,
        valeurs: r.status === 200 ? r.corps : null,
      };
    }
    return releve;
  }

  /** Règles du rendu à la demande, pour un persona et un enregistrement relevé (section 6, décision 7). */
  async function jugerDroits({ d, refDoc, quoi, id, releve, listes }) {
    const cite = citants(refDoc);
    for (const p of personas) {
      const { fiche, remplacant, annonce, statut, valeurs } = releve[p.id];
      const attendu = fiche !== 200 ? fiche : annonce ? 200 : 403;
      noter(`${p.id} : le document « ${d.name} » ${quoi} est rendu à la demande comme l'annoncent sa fiche et _allowed.documents (${attendu})`,
        statut === attendu, `fiche ${fiche}, annoncé ${annonce}, rendu ${statut}`);
      const siens = p.module.filter((r) => cite.has(r));
      if (!siens.length) {
        noter(`${p.id}, dont aucun rôle ne cite « ${d.name} », ne l'obtient pas ${quoi}`, statut !== 200 && annonce !== true, `rendu ${statut}, annoncé ${annonce}`);
      } else if (fiche === 200 && !remplacant) {
        const lecteurs = p.module.filter((r) => droitsSur(modele, [r], d.entity).length);
        if (lecteurs.length && lecteurs.every((r) => cite.has(r)) && (await listes(p)).has(id)) {
          noter(`${p.id}, dont tous les rôles qui lisent ${d.entity} citent « ${d.name} », l'obtient ${quoi}`, statut === 200 && annonce === true, `rendu ${statut}, annoncé ${annonce}`);
        }
      }
      if (statut === 200) {
        const statutsBons = champsDeStatut(d).every((c) => valeurs?.fields?.[c] === MENTION_NON_DEFINITIF);
        noter(`${p.id} : le document « ${d.name} » ${quoi}, rendu à la demande, est marqué « ${MENTION_NON_DEFINITIF} » (definitive faux)`,
          valeurs?.definitive === false && statutsBons, `definitive ${JSON.stringify(valeurs?.definitive)}`);
      }
    }
  }

  // ---------------------------------------------------------------- droits sur le jeu d'essai
  for (const [refDoc, d] of documents) {
    await reinitialiser();
    const vus = new Map();
    for (const p of personas) for (const x of (await lister(p, d.entity)) ?? []) vus.set(x.id, x);
    const listes = new Map();
    const listeDe = async (p) => {
      if (!listes.has(p.id)) listes.set(p.id, new Set(((await lister(p, d.entity)) ?? []).map((x) => x.id)));
      return listes.get(p.id);
    };
    for (const x of [...vus.values()].slice(0, 6)) {
      const releve = await releverParPersona(appel, d, x.id);
      await jugerDroits({ d, refDoc, quoi: `de « ${x._display ?? x.id} » (jeu d'essai)`, id: x.id, releve, listes: listeDe });
    }
    // Format inconnu : 400, quels que soient les droits ; un enregistrement inconnu : 404.
    const p = personas[0];
    if (p) {
      const id = [...vus.keys()][0] ?? '00000000-0000-4000-8000-000000000000';
      const r = await appel('GET', chemin(d, id), { persona: p.id, requete: { format: 'xml' } });
      noter(`le document « ${d.name} » refuse un format inconnu (400)`, r.status === 400, dire(r));
    }
  }

  // ---------------------------------------------------------------- observations des scénarios, comparées à l'oracle
  const parNom = new Map(documents.map(([refDoc, d]) => [d.name, [refDoc, d]]));
  const observants = (essai.scenarios ?? []).filter((s) => (s.steps ?? []).some((e) => e.expect?.document));
  for (const scenario of observants) {
    const relever = async (par, estCible) => {
      const releves = [];
      const listes = new Map();
      const enveloppe = async (methode, chemin_, options = {}) => {
        const r = await par(methode, chemin_, options);
        const demande = options.corps?.document;
        if (methode === 'POST' && chemin_ === '/api/essai/observer' && estObjet(demande) && parNom.has(demande.name)) {
          const [refDoc, d] = parNom.get(demande.name);
          const id = options.corps.id;
          const releve = { refDoc, d, id, produit: demande.produced === true, systeme: r.status === 200 ? r.corps?.document ?? null : null, statut: r.status };
          if (!releve.produit) {
            releve.personas = await releverParPersona(par, d, id);
            // Le PDF du premier persona qui l'obtient : valeurs.json égal à ?format=values.
            const premier = personas.find((p) => releve.personas[p.id].statut === 200);
            if (premier) {
              const pdf = await par('GET', chemin(d, id), { persona: premier.id });
              releve.pdf = { persona: premier.id, statut: pdf.status, type: pdf.type ?? null, valeurs: null };
              if (pdf.status === 200 && typeof pdf.corps === 'string') {
                try {
                  const texte = await valeursJointes(Buffer.from(pdf.corps, 'base64'));
                  releve.pdf.valeurs = texte ? JSON.parse(texte) : null;
                } catch (e) {
                  releve.pdf.erreur = e.message;
                }
              }
            }
            // Règles du rendu à la demande, jugées sur l'application au moment de l'observation.
            if (estCible) {
              listes.clear();
              const listeDe = async (p) => {
                if (!listes.has(p.id)) listes.set(p.id, new Set(((await lister(p, d.entity, par)) ?? []).map((x) => x.id)));
                return listes.get(p.id);
              };
              const quoi = `observé par le scénario ${scenario.id} (n° ${releves.length + 1})`;
              await jugerDroits({ d, refDoc, quoi, id, releve: releve.personas, listes: listeDe });
            }
          } else {
            releve.fichier = await fichierProduit(par, refDoc, d, id, releve.systeme);
          }
          releves.push(releve);
        }
        return r;
      };
      await jouerScenarios({ modele, essai, transport: enveloppe, scenarios: [scenario], ressources });
      return releves;
    };

    const cible = await relever(appel, true);
    const oracle = reference ? await relever(reference, false) : null;
    cible.forEach((rel, i) => {
      const quoi = `observé par le scénario ${scenario.id} (n° ${i + 1}${rel.produit ? ', figé' : ''})`;
      const nom = rel.d.name;
      if (!rel.produit) {
        if (rel.pdf) {
          const ecart = rel.pdf.valeurs ? premierEcart(comparables(rel.personas[rel.pdf.persona].valeurs, rel.d), comparables(rel.pdf.valeurs, rel.d)) : `aucune valeur jointe (${rel.pdf.statut} ${rel.pdf.type ?? ''}${rel.pdf.erreur ? ` — ${rel.pdf.erreur}` : ''})`;
          noter(`${rel.pdf.persona} : le PDF du document « ${nom} » ${quoi} est un PDF qui porte valeurs.json, égal à ?format=values`,
            rel.pdf.statut === 200 && rel.pdf.type === 'application/pdf' && !ecart, ecart ?? `${rel.pdf.statut} ${rel.pdf.type}`);
        }
      } else {
        const f = rel.fichier;
        noter(`le document « ${nom} » ${quoi} est attaché à l'enregistrement et définitif`,
          f.attache && rel.systeme?.definitive === true && champsDeStatut(rel.d).every((c) => rel.systeme?.fields?.[c] === MENTION_DEFINITIF),
          `attribut ${JSON.stringify(f.valeur ?? null)}, definitive ${JSON.stringify(rel.systeme?.definitive)}`);
        if (f.attache) {
          noter(`le fichier du document « ${nom} » ${quoi} se télécharge et porte les valeurs observées`, f.octets && !f.ecart, f.ecart ?? f.detail);
          if (f.code !== undefined) {
            noter(`le code de vérification du document « ${nom} » ${quoi} se résout vers ce document, avec l'empreinte du fichier`,
              f.verification?.status === 200 && f.verification.corps?.document === rel.refDoc && f.verification.corps?.sha256 === f.empreinte,
              f.verification ? `${dire(f.verification)} ; empreinte servie ${f.verification.corps?.sha256 ?? '—'}, du fichier ${f.empreinte ?? '—'}` : 'aucun code');
          }
        }
      }
    });

    if (!oracle) continue;
    noter(`scénario ${scenario.id} : autant d'observations de document que l'exécution de référence (${oracle.length})`, oracle.length === cible.length, `${cible.length} sur l'application`);
    oracle.forEach((attendu, i) => {
      const recu = cible[i];
      if (!recu || recu.d.name !== attendu.d.name || recu.produit !== attendu.produit) return;
      const quoi = `« ${attendu.d.name} » observé par le scénario ${scenario.id} (n° ${i + 1}${attendu.produit ? ', figé' : ''})`;
      const ecart = premierEcart(comparables(attendu.systeme, attendu.d), comparables(recu.systeme, recu.d));
      noter(`les valeurs canoniques du document ${quoi}, calculées comme le système, sont celles de l'exécution de référence`, !ecart, ecart);
      if (attendu.produit) return;
      for (const p of personas) {
        const [a, b] = [attendu.personas[p.id], recu.personas[p.id]];
        noter(`${p.id} : le document ${quoi} est rendu à la demande comme par l'exécution de référence (${a.statut})`, a.statut === b.statut && a.annonce === b.annonce,
          `référence : rendu ${a.statut}, annoncé ${a.annonce} ; application : rendu ${b.statut}, annoncé ${b.annonce}`);
        if (a.statut === 200 && b.statut === 200) {
          const e = premierEcart(comparables(a.valeurs, attendu.d), comparables(b.valeurs, recu.d));
          noter(`${p.id} : les valeurs du document ${quoi} rendu à la demande sont celles de l'exécution de référence`, !e, e);
        }
      }
    });
  }

  // ---------------------------------------------------------------- spécimens
  for (const { ref, nom, holder } of registres) {
    await reinitialiser();
    const droits = (p) => droitsSur(modele, p.module, ref);
    const deposant = personas.find((p) => droits(p).some((x) => x.update) && niveauMaximal(droits(p), nom) === 'write');
    if (!deposant) continue;
    const x = ((await lister(deposant, ref)) ?? [])[0];
    if (!x) continue;
    const quoi = `le spécimen « ${nom} » d'un enregistrement de ${ref}`;
    if (estObjet(x[nom])) noter(`${deposant.id} : ${quoi} est servi sans identifiant`, !Object.hasOwn(x[nom], 'id'), JSON.stringify(x[nom]));
    const depot = await appel('POST', '/api/files', { persona: deposant.id, corps: { name: 'specimen-controle.png', contentType: 'image/png', content: PNG, entity: ref, attribute: nom } });
    if (depot.status !== 201 || !depot.corps?.id) {
      noter(`${deposant.id} dépose un spécimen pour « ${nom} » (${ref})`, false, dire(depot));
      continue;
    }
    const patch = await appel('PATCH', `${cheminDe(ref)}/${x.id}`, { persona: deposant.id, corps: { [nom]: depot.corps.id, _version: x._version } });
    if (!noter(`${deposant.id} attache un spécimen déposé à un enregistrement de ${ref}`, patch.status === 200, dire(patch))) continue;
    if (estObjet(patch.corps?.[nom])) noter(`${deposant.id} : ${quoi}, une fois attaché, est servi sans identifiant`, !Object.hasOwn(patch.corps[nom], 'id'), JSON.stringify(patch.corps[nom]));
    // Titulaire : le login de l'enregistrement utilisateur que désigne la relation holder, s'il se lit.
    const u = modele.app?.auth?.user;
    let titulaire = null;
    const lien = patch.corps?.[holder];
    if (u && estObjet(lien)) {
      for (const p of personas) {
        const r = await appel('GET', `${cheminDe(u.entity)}/${lien.id}`, { persona: p.id });
        if (r.status === 200) { titulaire = r.corps?.[u.login] ?? null; break; }
      }
    }
    for (const p of personas) {
      const role = p.id === deposant.id ? ' (son déposant)' : (p.login ?? p.id) === titulaire ? ' (son titulaire)' : '';
      const r = await appel('GET', `/api/files/${depot.corps.id}`, { persona: p.id });
      noter(`${p.id}${role} : ${quoi}, attaché, n'est pas servi par /api/files (404)`, r.status === 404, dire(r));
    }
  }
  await reinitialiser();

  /** Fichier du document figé observé : attribut rempli, octets, valeurs jointes, code de vérification. */
  async function fichierProduit(par, refDoc, d, id, observees) {
    const attributs = attributsDeProduction(modele, refDoc);
    const obs = await par('POST', '/api/essai/observer', { corps: { entity: d.entity, id, paths: attributs } });
    const valeur = attributs.map((a) => obs.corps?.values?.[a]).find((v) => estObjet(v) && v.id) ?? null;
    const sortie = { attache: Boolean(valeur), valeur };
    if (!valeur) return sortie;
    for (const p of personas) {
      const r = await par('GET', `/api/files/${valeur.id}`, { persona: p.id });
      if (r.status === 200 && typeof r.corps === 'string') {
        sortie.octets = Buffer.from(r.corps, 'base64');
        break;
      }
    }
    if (!sortie.octets) {
      sortie.detail = 'aucun persona ne télécharge le fichier';
      return sortie;
    }
    sortie.empreinte = sha256(sortie.octets);
    try {
      const texte = await valeursJointes(sortie.octets);
      sortie.ecart = texte ? premierEcart(observees, JSON.parse(texte)) : 'aucune valeur jointe';
    } catch (e) {
      sortie.ecart = `PDF illisible : ${e.message}`;
    }
    const champ = champsDeVerification(d)[0];
    if (champ !== undefined) {
      sortie.code = observees?.fields?.[champ] ?? null;
      if (sortie.code) sortie.verification = await par('GET', `/api/documents/verification/${encodeURIComponent(sortie.code)}`, { persona: personas[0]?.id });
    }
    return sortie;
  }
}
