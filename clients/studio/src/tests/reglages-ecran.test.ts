// @vitest-environment node
// Tous les réglages offerts sur les écrans des exemples, chacun essayé avec chacun de ses choix : aucun ne doit laisser
// une erreur de plus dans le modèle. Le serveur contrôle encore, mais un choix proposé qui serait refusé serait un piège.
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { appliquerOperations } from '../../../../src/edition.js';
import { ouvrirEspace } from '../../../../src/espace.js';
import { ficheElement } from '../../../../src/studio/fiches.js';
import { reglagesDeLEcran } from '../../../../src/studio/reglages-ecran.js';
import { verificationPartagee } from '../../../../src/studio/verification.js';
import { indexDesUtilisations } from '../../../../src/utilisations.js';
import type { Fiche } from '../api/types';
import { ajouter, champsAAjouter, composantsDe, natureDe, sortesDAjout, surComposant, typeDe, type Ajout, type AvecChoix } from '../metier/ecrans';
import { colonnageDe, copierBloc, groupeDOffice, peutSeCopier, reglagesDe, surColonnage, type ReglagesEcran } from '../metier/reglages-ecran';

const RACINE = join(import.meta.dirname, '../../../..');
const CATALOGUE = join(RACINE, 'examples/catalogue');
const ouvrir = (projet: string) => ouvrirEspace(join(RACINE, 'examples', projet), { catalogue: CATALOGUE } as any) as any;
const ecransDe = (espace: any) => [...espace.fichiers.keys()].map((x: string) => /^modules\/([^/]+)\/features\/([^/]+)\/screens\/([^/]+)\.json$/.exec(x)).filter(Boolean).map((m: any) => ({ module: m[1], fonctionnalite: m[2], ecran: m[3] }));
const erreursDe = async (espace: any) => ((await verificationPartagee(espace, CATALOGUE)) as any).anomalies.filter((a: any) => a.gravite === 'erreur').map((a: any) => `${a.code} ${a.fichier} ${a.message}`);
const lire = async (espace: any, e: any) => ({ f: (await ficheElement(espace, { sorte: 'ecran', module: e.module, fonctionnalite: e.fonctionnalite, nom: e.ecran }, { index: indexDesUtilisations(espace) })) as Fiche, r: reglagesDeLEcran(espace, e) as ReglagesEcran });
const operations = (g: AvecChoix): any[] => { if ('erreur' in g) throw new Error(String(g.erreur)); return 'operations' in g ? (g as any).operations : [g]; };
const appliquer = (espace: any, g: AvecChoix) => { const { choisir: _c, ...x } = g as any; return { ...(appliquerOperations(espace, operations(x)) as any).espace, dossier: espace.dossier }; };

const ESSAIS: Record<string, unknown[]> = { texte: ['Essai', null], zone: ['Essai', null], nombre: [5, null], bascule: [true, false], icone: ['truck-delivery', 'star-filled', null] };

for (const projet of ['suivi-achats', 'epreuve-documents', 'conges']) {
  describe(`écrans de ${projet}`, () => {
    it('chaque réglage offert laisse le modèle juste', { timeout: 120_000 }, async () => {
      const espace = ouvrir(projet);
      const avant = new Set(await erreursDe(espace));
      const fautes: string[] = [];
      let essais = 0;
      const vus = new Set<string>();
      for (const e of ecransDe(espace)) {
        const { f, r } = await lire(espace, e);
        for (const c of composantsDe(f)) {
          for (const g of reglagesDe(f, c, r)) {
            const valeurs = g.type === 'choix' ? [...(g.options ?? []).map((o) => o.valeur), ...(g.vide ? [null] : [])] : g.type === 'etiquettes' ? [(g.options ?? []).slice(0, 2).map((o) => o.valeur), []] : ESSAIS[g.type]!;
            for (const v of valeurs) {
              const x = g.ecrire(v);
              if ('erreur' in x) continue;
              // Le même réglage sur la même sorte de composant ne s'essaie qu'une fois par valeur.
              const cle = `${typeDe(c)} ${g.cle} ${JSON.stringify(v)}`;
              if (vus.has(cle)) continue;
              vus.add(cle);
              essais += 1;
              const nouvelles = (await erreursDe(appliquer(espace, surComposant(f, c.pointeur, typeDe(c)!, { geste: 'reglage', ...x })))).filter((y: string) => !avant.has(y));
              if (nouvelles.length) fautes.push(`${e.ecran} ${c.pointeur} ${g.cle} = ${JSON.stringify(v)} : ${nouvelles[0]}`);
            }
          }
        }
      }
      expect(essais).toBeGreaterThan(20);
      expect(fautes).toEqual([]);
    });

    it('chaque ajout, chaque copie et chaque mise en colonnes laisse le modèle juste', { timeout: 120_000 }, async () => {
      const espace = ouvrir(projet);
      const avant = new Set(await erreursDe(espace));
      const fautes: string[] = [];
      const essayer = async (nom: string, g: AvecChoix) => {
        if ('erreur' in g) { fautes.push(`${nom} : ${(g as any).erreur}`); return; }
        const apres = appliquer(espace, g);
        const nouvelles = (await erreursDe(apres)).filter((y: string) => !avant.has(y));
        if (nouvelles.length) fautes.push(`${nom} : ${nouvelles[0]}`);
        return apres;
      };
      for (const e of ecransDe(espace)) {
        const { f, r } = await lire(espace, e);
        const champs = champsAAjouter(f).options.slice(0, 3).map((o) => o.valeur);
        for (const s of sortesDAjout(f)) {
          // Une étape naît vide, et l'anomalie dit de la remplir ; un spécimen de signature a ses propres règles.
          if (s.valeur === 'etape' || (s.valeur === 'champ' && e.ecran === 'specimen-list')) continue;
          const v: Ajout = { sorte: s.valeur, chemins: champs, libelle: '', titre: 'Essai', rang: 0, objet: f.entiteLocale ?? r.objets.find((o) => groupeDOffice(o))?.nom ?? null };
          if (['graphique', 'repartition'].includes(s.valeur) && 'erreur' in ajouter(f, null, v, r.objets)) continue;
          const g = ajouter(f, null, v, r.objets);
          const apres = await essayer(`${e.ecran} + ${s.valeur}`, g);
          // Le composant à choisir ensuite est bien celui qui vient d'être posé.
          if (apres && 'choisir' in g) {
            const suite = (await lire(apres, e)).f;
            const pose = composantsDe(suite).find((c) => c.pointeur === g.choisir);
            if (!pose) fautes.push(`${e.ecran} + ${s.valeur} : rien à ${g.choisir}`);
            else if (s.valeur === 'champ' && pose.attendu.field?.bind !== champs.at(-1)) fautes.push(`${e.ecran} : ${champs.at(-1)} n'est pas à ${g.choisir}`);
          }
        }
        for (const c of composantsDe(f)) {
          if (peutSeCopier(f, c, natureDe)) await essayer(`${e.ecran} copie ${c.pointeur}`, copierBloc(f, c));
          if (colonnageDe(f, c, natureDe)) for (const n of [1, 2, 3]) if (n !== colonnageDe(f, c, natureDe)!.valeur) await essayer(`${e.ecran} ${c.pointeur} sur ${n}`, surColonnage(f, c, n, natureDe));
        }
      }
      expect(fautes).toEqual([]);
    });
  });
}
