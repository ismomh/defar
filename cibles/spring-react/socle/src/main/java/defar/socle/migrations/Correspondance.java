package defar.socle.migrations;

import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;

import defar.socle.donnees.Nommage;
import defar.socle.modele.Entite;
import defar.socle.modele.Enumeration;
import defar.socle.modele.Membre;
import defar.socle.modele.Modele;
import defar.socle.modele.SorteRelation;

/**
 * Ce que deviennent les éléments d'un modèle dans le suivant, d'après la trace des renommages
 * ({@link Renommages}) : entités et membres renommés, puis tables et colonnes de la base qui changent de nom.
 *
 * <p>La trace est rejouée sur le modèle ancien, dans l'ordre : chaque renommage s'applique à l'élément qui
 * porte alors l'ancien nom (un élément renommé deux fois prend son dernier nom ; un renommage d'un élément
 * créé après la version ancienne ne désigne rien et ne compte pas). Un renommage n'est retenu que s'il est
 * <b>sans ambiguïté</b> entre les deux modèles : l'ancien nom existe dans l'ancien et plus dans le nouveau,
 * le nouveau nom existe dans le nouveau et n'existait pas dans l'ancien. Sinon (échange de noms, élément
 * recréé sous l'ancien nom), il est écarté et le dit ({@link #ecartes()}) : la migration retombe sur la
 * comparaison des schémas et laisse la décision à un humain.
 *
 * <p>Les liens cachés d'une composition ({@code _DemandeAchat_lignes}) portent le nom de l'entité et de la
 * relation : ils suivent d'eux-mêmes, par l'inverse de la relation renommée.
 *
 * @param entites   entités renommées : référence ancienne → nouvelle
 * @param membres   membres renommés : référence ancienne de l'entité → (ancien nom → nouveau nom)
 * @param tables    tables renommées : ancien nom → nouveau
 * @param colonnes  colonnes renommées : ancien nom de la table → (ancienne colonne → nouvelle)
 * @param parametres paramètres applicatifs renommés : référence ancienne → nouvelle (« module:nom »), mêmes règles
 *                   d'ambiguïté que les entités
 * @param documents  documents renommés : référence ancienne → nouvelle (« module:nom »), mêmes règles
 * @param reprises   reprises de données renommées : référence ancienne → nouvelle (« module:nom »), mêmes règles
 * @param codes     codes renommés d'une liste de valeurs : référence de la liste (« module:nom ») → (ancien code → nouveau),
 *                  mêmes règles
 * @param cycles    noms changés dans les cycles de vie, par référence ancienne de l'entité, mêmes règles
 * @param fonctionnalites fonctionnalités renommées qui portent un cycle de vie ou un minuteur : référence ancienne → nouvelle
 *                  (« module:nom »), mêmes règles
 * @param appliques renommages retenus, en clair
 * @param ecartes   renommages tracés mais écartés, avec la raison
 */
public record Correspondance(Map<String, String> entites, Map<String, Map<String, String>> membres, Map<String, String> tables,
        Map<String, Map<String, String>> colonnes, Map<String, String> parametres, Map<String, String> documents, Map<String, String> reprises,
        Map<String, Map<String, String>> codes, Map<String, CycleRenomme> cycles, Map<String, String> fonctionnalites, List<String> appliques,
        List<String> ecartes) {

    /** Aucun renommage : chaque élément garde son nom. */
    public static final Correspondance AUCUNE = new Correspondance(Map.of(), Map.of(), Map.of(), Map.of(), Map.of(), Map.of(), Map.of(), Map.of(),
            Map.of(), Map.of(), List.of(), List.of());

    /** Vrai si rien ne change de nom. */
    public boolean vide() {
        return tables.isEmpty() && colonnes.isEmpty() && entites.isEmpty() && codes.isEmpty() && cycles.isEmpty()
                && fonctionnalites.isEmpty();
    }

    /** Correspondance entre deux versions d'un modèle, d'après la trace des renommages. */
    public static Correspondance de(Modele ancien, Modele nouveau, Renommages renommages) {
        // Noms courants de chaque élément de l'ancien modèle, au fil de la trace.
        Map<String, String> entiteCourante = new LinkedHashMap<>();
        Map<String, Map<String, String>> membreCourant = new LinkedHashMap<>();
        Map<String, String> sources = new LinkedHashMap<>();
        for (Entite e : ancien.entites().values()) {
            entiteCourante.put(e.ref(), e.ref());
            Map<String, String> noms = new LinkedHashMap<>();
            e.membres().keySet().forEach(m -> noms.put(m, m));
            membreCourant.put(e.ref(), noms);
        }
        for (Renommages.Operation op : renommages.operations()) {
            if (op.surEntite()) {
                String ref = cle(entiteCourante, op.module() + ":" + op.ancien());
                if (ref != null) {
                    entiteCourante.put(ref, op.module() + ":" + op.nouveau());
                    sources.put(ref, op.source());
                }
            } else if (op.surMembre()) {
                String ref = cle(entiteCourante, op.module() + ":" + op.entite());
                String membre = ref == null ? null : cle(membreCourant.get(ref), op.ancien());
                if (membre != null) {
                    membreCourant.get(ref).put(membre, op.nouveau());
                    sources.put(ref + "." + membre, op.source());
                }
            }
        }

        Map<String, String> entites = new LinkedHashMap<>();
        Map<String, Map<String, String>> membres = new LinkedHashMap<>();
        List<String> appliques = new ArrayList<>();
        List<String> ecartes = new ArrayList<>();
        for (Map.Entry<String, String> renomme : entiteCourante.entrySet()) {
            String avant = renomme.getKey();
            String apres = renomme.getValue();
            if (avant.equals(apres)) {
                continue;
            }
            if (!nouveau.entites().containsKey(apres)) {
                continue; // renommée puis supprimée, ou renommage d'un brouillon pas encore publié : rien à suivre
            }
            if (ancien.entites().containsKey(apres) || nouveau.entites().containsKey(avant)) {
                ecartes.add("renommage tracé de l'entité « " + avant + " » en « " + apres + " » écarté : "
                        + (ancien.entites().containsKey(apres) ? "« " + apres + " » existait déjà" : "« " + avant + " » existe encore") + depuis(sources.get(avant)));
                continue;
            }
            entites.put(avant, apres);
            appliques.add("entité « " + avant + " » renommée « " + apres + " »" + depuis(sources.get(avant)));
        }
        for (Entite e : ancien.entites().values()) {
            Entite suivante = nouveau.entites().get(entites.getOrDefault(e.ref(), e.ref()));
            if (suivante == null) {
                continue;
            }
            for (Map.Entry<String, String> renomme : membreCourant.get(e.ref()).entrySet()) {
                String avant = renomme.getKey();
                String apres = renomme.getValue();
                if (avant.equals(apres) || suivante.membre(apres) == null) {
                    continue;
                }
                String nom = e.ref() + "." + avant;
                if (e.membre(apres) != null || suivante.membre(avant) != null) {
                    ecartes.add("renommage tracé du membre « " + nom + " » en « " + apres + " » écarté : "
                            + (e.membre(apres) != null ? "« " + apres + " » existait déjà" : "« " + avant + " » existe encore") + depuis(sources.get(nom)));
                    continue;
                }
                membres.computeIfAbsent(e.ref(), r -> new LinkedHashMap<>()).put(avant, apres);
                appliques.add("membre « " + nom + " » renommé « " + apres + " »" + depuis(sources.get(nom)));
            }
        }
        // Liens qui suivent : l'inverse d'une relation (lien caché d'une composition) prend le nom que lui donne le nouveau modèle.
        for (Entite e : ancien.entites().values()) {
            Entite suivante = nouveau.entites().get(entites.getOrDefault(e.ref(), e.ref()));
            if (suivante == null) {
                continue;
            }
            for (Membre relation : e.membres().values()) {
                if (!relation.estRelation() || relation.inverse() == null) {
                    continue;
                }
                Membre apres = suivante.membre(nom(membres, e.ref(), relation.nom()));
                Entite cible = ancien.entites().get(relation.cible());
                if (apres == null || !apres.estRelation() || apres.inverse() == null || cible == null) {
                    continue;
                }
                Entite cibleApres = nouveau.entites().get(entites.getOrDefault(cible.ref(), cible.ref()));
                if (cibleApres == null || !cibleApres.ref().equals(apres.cible()) || relation.inverse().equals(apres.inverse())
                        || membres.getOrDefault(cible.ref(), Map.of()).containsKey(relation.inverse())) {
                    continue;
                }
                if (cible.membre(relation.inverse()) != null && cibleApres.membre(apres.inverse()) != null
                        && cible.membre(apres.inverse()) == null && cibleApres.membre(relation.inverse()) == null) {
                    membres.computeIfAbsent(cible.ref(), r -> new LinkedHashMap<>()).put(relation.inverse(), apres.inverse());
                    appliques.add("lien « " + cible.ref() + "." + relation.inverse() + " » renommé « " + apres.inverse() + " » (inverse de « "
                            + suivante.ref() + "." + apres.nom() + " »)");
                }
            }
        }

        // Paramètres applicatifs, documents et reprises : rejoués comme les entités, sans ambiguïté entre les deux modèles.
        Map<String, String> parametres = renommesSansAmbiguite(ancien.parametres().keySet(), nouveau.parametres().keySet(), renommages,
                Renommages.Operation::surParametre, "parametre", "paramètre applicatif", sources, appliques, ecartes);
        Map<String, String> documents = renommesSansAmbiguite(ancien.documents().keySet(), nouveau.documents().keySet(), renommages,
                Renommages.Operation::surDocument, "document", "document", sources, appliques, ecartes);
        Map<String, String> reprises = renommesSansAmbiguite(ancien.imports().keySet(), nouveau.imports().keySet(), renommages,
                Renommages.Operation::surReprise, "reprise", "reprise", sources, appliques, ecartes);
        Map<String, Map<String, String>> codes = codesRenommes(ancien, nouveau, renommages, appliques, ecartes);
        Map<String, CycleRenomme> cycles = CycleRenomme.de(ancien, nouveau, renommages, entites, appliques, ecartes);
        Map<String, String> fonctionnalites = renommesSansAmbiguite(aIdentifiantsEnBase(ancien), aIdentifiantsEnBase(nouveau), renommages,
                Renommages.Operation::surFonctionnalite, "fonctionnalite", "fonctionnalité", sources, appliques, ecartes);

        // Ce que cela donne dans la base.
        Map<String, String> tables = new LinkedHashMap<>();
        Map<String, Map<String, String>> colonnes = new LinkedHashMap<>();
        for (Entite e : ancien.entites().values()) {
            Entite suivante = nouveau.entites().get(entites.getOrDefault(e.ref(), e.ref()));
            if (suivante == null) {
                continue;
            }
            String table = Nommage.table(e);
            renommer(tables, table, Nommage.table(suivante));
            for (Membre m : e.membres().values()) {
                Membre apres = suivante.membre(nom(membres, e.ref(), m.nom()));
                if (apres == null) {
                    continue;
                }
                if (enColonne(ancien, e, m) && enColonne(nouveau, suivante, apres) && lien(m) == lien(apres)) {
                    String colonne = Nommage.colonne(m);
                    String colonneApres = Nommage.colonne(apres);
                    if (!colonne.equals(colonneApres)) {
                        colonnes.computeIfAbsent(table, t -> new LinkedHashMap<>()).put(colonne, colonneApres);
                    }
                } else if (m.relation() == SorteRelation.MANY_TO_MANY && apres.relation() == SorteRelation.MANY_TO_MANY
                        && ancien.porteLaRelation(e, m) && nouveau.porteLaRelation(suivante, apres)) {
                    renommer(tables, Nommage.tableDeLiaison(e, m), Nommage.tableDeLiaison(suivante, apres));
                }
            }
        }
        return new Correspondance(Collections.unmodifiableMap(entites), Collections.unmodifiableMap(membres), Collections.unmodifiableMap(tables),
                Collections.unmodifiableMap(colonnes), Collections.unmodifiableMap(parametres), Collections.unmodifiableMap(documents),
                Collections.unmodifiableMap(reprises), Collections.unmodifiableMap(codes), Collections.unmodifiableMap(cycles),
                Collections.unmodifiableMap(fonctionnalites), List.copyOf(appliques), List.copyOf(ecartes));
    }

    /** Fonctionnalités (« module:nom ») qui portent un cycle de vie ou un minuteur : les seules dont la base garde le nom. */
    private static java.util.Set<String> aIdentifiantsEnBase(Modele modele) {
        java.util.Set<String> refs = new java.util.LinkedHashSet<>();
        modele.workflows().forEach(w -> refs.add(String.valueOf(w.get("feature"))));
        modele.minuteurs().forEach(m -> refs.add(String.valueOf(m.get("feature"))));
        return refs;
    }

    /**
     * Renommages tracés d'éléments désignés par « module:nom » (paramètres applicatifs, documents, reprises), rejoués sur les
     * références de l'ancien modèle et retenus sans ambiguïté : référence ancienne → nouvelle.
     */
    private static Map<String, String> renommesSansAmbiguite(java.util.Set<String> anciens, java.util.Set<String> nouveaux, Renommages renommages,
            java.util.function.Predicate<Renommages.Operation> genre, String cleSource, String quoi, Map<String, String> sources, List<String> appliques,
            List<String> ecartes) {
        Map<String, String> courant = new LinkedHashMap<>();
        anciens.forEach(ref -> courant.put(ref, ref));
        for (Renommages.Operation op : renommages.operations()) {
            if (genre.test(op)) {
                String ref = cle(courant, op.module() + ":" + op.ancien());
                if (ref != null) {
                    courant.put(ref, op.module() + ":" + op.nouveau());
                    sources.put(cleSource + " " + ref, op.source());
                }
            }
        }
        boolean feminin = "reprise".equals(quoi) || "fonctionnalité".equals(quoi);
        Map<String, String> retenus = new LinkedHashMap<>();
        for (Map.Entry<String, String> renomme : courant.entrySet()) {
            String avant = renomme.getKey();
            String apres = renomme.getValue();
            if (avant.equals(apres) || !nouveaux.contains(apres)) {
                continue;
            }
            if (anciens.contains(apres) || nouveaux.contains(avant)) {
                ecartes.add("renommage tracé " + (feminin ? "de la " : "du ") + quoi + " « " + avant + " » en « " + apres + " » écarté : "
                        + (anciens.contains(apres) ? "« " + apres + " » existait déjà" : "« " + avant + " » existe encore")
                        + depuis(sources.get(cleSource + " " + avant)));
                continue;
            }
            retenus.put(avant, apres);
            appliques.add(quoi + " « " + avant + " » renommé" + (feminin ? "e" : "") + " « " + apres + " »" + depuis(sources.get(cleSource + " " + avant)));
        }
        return retenus;
    }

    /** Codes renommés de chaque liste de valeurs, rejoués sur les codes de l'ancien modèle et retenus sans ambiguïté. */
    private static Map<String, Map<String, String>> codesRenommes(Modele ancien, Modele nouveau, Renommages renommages, List<String> appliques,
            List<String> ecartes) {
        Map<String, Map<String, String>> retenus = new LinkedHashMap<>();
        ancien.enumerations().forEach((ref, enumeration) -> {
            Enumeration suivante = nouveau.enumerations().get(ref);
            if (suivante == null) {
                return;
            }
            Map<String, String> courant = new LinkedHashMap<>();
            Map<String, String> sources = new LinkedHashMap<>();
            enumeration.codes().forEach(code -> courant.put(code, code));
            for (Renommages.Operation op : renommages.operations()) {
                String code = op.surCode() && ref.equals(op.module() + ":" + op.cadre()) ? cle(courant, op.ancien()) : null;
                if (code != null) {
                    courant.put(code, op.nouveau());
                    sources.put(code, op.source());
                }
            }
            courant.forEach((avant, apres) -> {
                if (avant.equals(apres) || !suivante.codes().contains(apres)) {
                    return;
                }
                if (enumeration.codes().contains(apres) || suivante.codes().contains(avant)) {
                    ecartes.add("renommage tracé du code « " + avant + " » de la liste « " + ref + " » en « " + apres + " » écarté : "
                            + (enumeration.codes().contains(apres) ? "« " + apres + " » existait déjà" : "« " + avant + " » existe encore")
                            + depuis(sources.get(avant)));
                    return;
                }
                retenus.computeIfAbsent(ref, r -> new LinkedHashMap<>()).put(avant, apres);
                appliques.add("code « " + avant + " » de la liste « " + ref + " » renommé « " + apres + " »" + depuis(sources.get(avant)));
            });
        });
        return retenus;
    }

    /** Codes renommés d'une liste de valeurs (référence « module:nom », ou {@code null}) : ancien code → nouveau. */
    public Map<String, String> codesDe(String enumeration) {
        return enumeration == null ? Map.of() : codes.getOrDefault(enumeration, Map.of());
    }

    /** Nouveau nom d'un membre d'une entité de l'ancien modèle. */
    public String membre(String refAncienne, String nom) {
        return nom(membres, refAncienne, nom);
    }

    private static String nom(Map<String, Map<String, String>> membres, String ref, String nom) {
        return membres.getOrDefault(ref, Map.of()).getOrDefault(nom, nom);
    }

    private static void renommer(Map<String, String> tables, String avant, String apres) {
        if (!avant.equals(apres)) {
            tables.put(avant, apres);
        }
    }

    /** Le membre a-t-il une colonne dans la table de son entité (comme dans {@code Schema}) ? */
    private static boolean enColonne(Modele modele, Entite entite, Membre m) {
        if (m.estCalcule() || m.relation() == SorteRelation.MANY_TO_MANY) {
            return false;
        }
        return !m.estRelation() || modele.porteLaRelation(entite, m);
    }

    /** Colonne d'identifiant ({@code <nom>_id}) : relation ou fichier. */
    private static boolean lien(Membre m) {
        return m.estRelation() || m.type().estFichier();
    }

    private static String cle(Map<String, String> courants, String valeur) {
        if (courants == null) {
            return null;
        }
        return courants.entrySet().stream().filter(e -> Objects.equals(e.getValue(), valeur)).map(Map.Entry::getKey).findFirst().orElse(null);
    }

    private static String depuis(String source) {
        return source == null ? "" : " (" + source + ")";
    }
}
