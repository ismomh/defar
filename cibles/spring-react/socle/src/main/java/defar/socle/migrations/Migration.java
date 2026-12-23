package defar.socle.migrations;

import static defar.socle.donnees.Nommage.citer;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;

import defar.socle.donnees.Jointures;
import defar.socle.donnees.Nommage;
import defar.socle.donnees.Schema;
import defar.socle.donnees.SchemaSql;
import defar.socle.modele.Entite;
import defar.socle.modele.JeuDeDonnees;
import defar.socle.modele.Membre;
import defar.socle.modele.Modele;
import defar.socle.moteur.Numerotation;

/**
 * Migration Flyway d'une version du modèle à la suivante, écrite par comparaison des deux schémas.
 *
 * <p>Ce qui ne peut pas perdre de données est écrit tel quel : renommages tracés par l'outillage
 * ({@link Correspondance} : {@code ALTER … RENAME}, les données restent), tables, colonnes, index et clés
 * étrangères ajoutés, codes d'énumération ajoutés, contraintes relâchées (index ou clé étrangère retirés,
 * y compris ceux d'une colonne ou d'une table qui n'est plus dans le modèle ; obligation d'une colonne
 * retirée, à valeur par défaut inchangée). Une unicité ajoutée sur une
 * colonne existante est précédée d'un contrôle qui arrête la migration, sans rien appliquer, si des
 * doublons existent. Ce qui demande une décision humaine est écrit <b>en commentaire</b>, précédé de
 * « À DÉCIDER » : table ou colonne retirée (renommage non tracé possible), suppression logique retirée,
 * type changé, codes retirés, relation qui désigne une autre entité, collation changée. Tant qu'une
 * décision manque, la base ne correspond pas au modèle, et l'application refuse de démarrer
 * ({@link VerificationDeLaBase}) ; une colonne ou une table retirée et gardée n'est qu'un avertissement :
 * ses données restent.
 *
 * <p>« À SAVOIR » (en commentaire aussi) : ce qui ne change pas la base mais que l'exploitant doit
 * connaître : attribut devenu obligatoire alors que des enregistrements n'ont pas de valeur, données de
 * référence ajoutées ou modifiées, renommages tracés écartés, défaut d'un paramètre applicatif changé ou
 * paramètre retiré, entité qui avait des données et devient cloisonnée (ou change de chemin de cloisonnement). Les valeurs des paramètres applicatifs ne demandent jamais de décision
 * ({@link ParametresEnMigration}) : une valeur devenue invalide revient au défaut, journalisé « Système ».
 *
 * @param sql          texte de la migration ; vide si les deux schémas sont identiques
 * @param automatiques nombre d'instructions écrites telles quelles
 * @param aDecider     décisions laissées en commentaire, une ligne chacune
 * @param renommages   renommages tracés appliqués, en clair
 * @param aSavoir      remarques sans effet sur la base, une ligne chacune
 */
public record Migration(String sql, int automatiques, List<String> aDecider, List<String> renommages, List<String> aSavoir) {

    /**
     * Vrai s'il n'y a rien à écrire : les deux versions donnent le même schéma, sans remarque qui doive rester dans
     * l'historique (le décompte d'une entité qui devient cloisonnée l'y fait écrire même sans instruction).
     */
    public boolean vide() {
        return sql.isEmpty();
    }

    /** Migration initiale : le schéma complet, dans une base vide. */
    public static Migration initiale(Schema schema, String entete) {
        List<String> instructions = SchemaSql.instructions(schema);
        return new Migration(entete(entete) + SchemaSql.script(instructions), instructions.size(), List.of(), List.of(), List.of());
    }

    /** Migration qui mène une base au schéma {@code nouveau} depuis le schéma {@code ancien}, sans renommage connu. */
    public static Migration suivante(Schema ancien, Schema nouveau, String entete) {
        return suivante(ancien, nouveau, Correspondance.AUCUNE, List.of(), entete);
    }

    /**
     * Migration d'un modèle au suivant : les tables du système de la base sont celles de la version
     * {@code systemeAncien} ; les renommages tracés sont rapportés à l'ancien modèle.
     */
    public static Migration suivante(Modele ancien, int systemeAncien, Modele nouveau, Renommages renommages, String entete) {
        return suivante(ancien, systemeAncien, nouveau, renommages, List.of(), entete);
    }

    /** La même, avec les réponses de l'analyste ({@link Decisions}) : ce qu'il a tranché est écrit, le reste attend. */
    static Migration suivante(Modele ancien, int systemeAncien, Modele nouveau, Renommages renommages, List<Decisions.Reponse> reponses, String entete) {
        Correspondance correspondance = Correspondance.de(ancien, nouveau, renommages);
        Decisions decisions = reponses.isEmpty() ? Decisions.AUCUNE : Decisions.de(reponses, ancien, nouveau, correspondance);
        List<Remarque> remarques = new ArrayList<>();
        correspondance.ecartes().forEach(ecarte -> remarques.add(new Remarque(ecarte, List.of())));
        remarques.addAll(obligatoires(ancien, nouveau, correspondance, decisions));
        remarques.addAll(cloisonnements(ancien, nouveau, correspondance));
        remarques.addAll(listesBornees(ancien, nouveau, correspondance));
        remarques.addAll(donneesDeReference(ancien, nouveau, correspondance));
        remarques.addAll(periodesDeNumerotation(ancien, nouveau, correspondance));
        remarques.addAll(codesEnAttente(systemeAncien, correspondance));
        ParametresEnMigration parametres = ParametresEnMigration.de(ancien, nouveau, correspondance);
        parametres.remarques().forEach(r -> remarques.add(new Remarque(r.texte(), r.sql())));
        List<String> reconstitution = List.of();
        if (systemeAncien < 6) {
            // Tables du système version 6 : l'historique des actes est créé et les circuits déjà clos y sont reconstitués (décision 13).
            reconstitution = List.of(ReconstitutionDesCircuits.instruction(nouveau));
            remarques.add(new Remarque(ReconstitutionDesCircuits.REMARQUE, ReconstitutionDesCircuits.COMPTE));
        }
        List<String> valeurs = new ArrayList<>(parametres.instructions());
        int instructionsDesParametres = valeurs.size();
        valeurs.addAll(specimens(ancien, systemeAncien, nouveau, correspondance));
        List<String> marques = new ArrayList<>(documentsRenommes(systemeAncien, correspondance));
        marques.addAll(compteursRenommes(ancien, systemeAncien, correspondance));
        marques.addAll(reprisesRenommees(systemeAncien, correspondance));
        return suivante(Schema.de(ancien, systemeAncien), Schema.de(nouveau), CodesEnMigration.de(ancien, systemeAncien, nouveau, correspondance),
                correspondance, decisions, remarques, valeurs, instructionsDesParametres, marques, reconstitution, entete);
    }

    private static Migration suivante(Schema ancien, Schema nouveau, Correspondance correspondance, List<Remarque> remarques, String entete) {
        return suivante(ancien, nouveau, CodesEnMigration.AUCUN, correspondance, Decisions.AUCUNE, remarques, List.of(), 0, List.of(), List.of(), entete);
    }

    /**
     * {@code valeurs} : instructions sur les valeurs, écrites après celles du schéma : d'abord celles des paramètres
     * applicatifs (les {@code parametres} premières), puis la marque des spécimens de signature ;
     * {@code documents} : marque des documents figés suivie par un renommage de document, compteurs des références
     * séquentielles et lots de reprise suivis par un renommage ;
     * {@code reconstitution} : reconstitution des circuits clos dans l'historique des actes, écrite en dernier.
     */
    private static Migration suivante(Schema ancien, Schema nouveau, CodesEnMigration codes, Correspondance correspondance, Decisions decisions,
            List<Remarque> remarques, List<String> valeurs, int parametres, List<String> documents, List<String> reconstitution, String entete) {
        Renommage renommage = new Renommage(ancien, correspondance, codes);
        Comparaison comparaison = new Comparaison(renommage.schema, nouveau, decisions);
        comparaison.comparer();
        List<String> tranchees = comparaison.instructionsTranchees();
        List<Remarque> toutes = new ArrayList<>(comparaison.remarques);
        toutes.addAll(remarques);
        List<String> aSavoir = toutes.stream().map(Remarque::texte).toList();
        int automatiques = renommage.instructions.size() + comparaison.automatiques.size() + valeurs.size() + documents.size() + reconstitution.size()
                + tranchees.size();
        boolean aGarder = toutes.stream().anyMatch(Remarque::aGarder);
        if (automatiques == 0 && comparaison.decisions.isEmpty() && comparaison.prises.isEmpty() && !aGarder) {
            return new Migration("", 0, List.of(), List.of(), aSavoir);
        }
        StringBuilder sql = new StringBuilder(entete(entete));
        if (automatiques == 0 && comparaison.decisions.isEmpty() && comparaison.prises.isEmpty()) {
            sql.append("--\n-- Schéma inchangé : cette migration n'a aucune instruction ; elle garde dans l'historique les remarques « À SAVOIR »\n")
                    .append("-- et leurs requêtes, en commentaire, à passer à la main avant la mise en service.\n");
        }
        if (!comparaison.decisions.isEmpty()) {
            sql.append("--\n-- ").append(comparaison.decisions.size()).append(" décision(s) à prendre : les instructions « À DÉCIDER » sont en commentaire.\n")
                    .append("-- Trancher, avant de livrer : remplacer chaque ligne « -- À DÉCIDER : » par l'instruction retenue, décommentée\n")
                    .append("-- (ou la reprise des données), ou par « -- DÉCIDÉ : … » (garder une colonne retirée, par exemple).\n")
                    .append("-- Tant qu'une marque reste, l'application refuse d'appliquer cette migration et de démarrer.\n");
        }
        if (!renommage.instructions.isEmpty()) {
            sql.append("--\n-- Renommages tracés par l'outillage : les tables, colonnes, codes et noms des cycles de vie sont renommés, leurs données restent.\n");
            correspondance.appliques().forEach(r -> sql.append("--   ").append(r).append('\n'));
            sql.append('\n').append(SchemaSql.script(renommage.instructions));
        }
        sql.append('\n').append(SchemaSql.script(comparaison.automatiques));
        if (!comparaison.prises.isEmpty() || !tranchees.isEmpty()) {
            sql.append("\n-- Décisions de l'analyste (update.json de la version) :\n");
            comparaison.prises.forEach(p -> sql.append("-- DÉCIDÉ : ").append(p).append(".\n"));
            sql.append(SchemaSql.script(tranchees));
        }
        if (parametres > 0) {
            sql.append("\n-- Paramètres applicatifs : renommages tracés, et valeurs en service devenues invalides ou laissées par un paramètre retiré ramenées au défaut\n")
                    .append("-- (journalisé « Système », voir « À SAVOIR »).\n");
            correspondance.appliques().stream().filter(r -> r.startsWith("paramètre applicatif ")).forEach(r -> sql.append("--   ").append(r).append('\n'));
            sql.append(SchemaSql.script(valeurs.subList(0, parametres)));
        }
        if (valeurs.size() > parametres) {
            sql.append("\n-- Spécimens de signature : les fichiers déjà attachés à un attribut devenu renderOnly reçoivent la marque specimen,\n")
                    .append("-- qui ne s'enlève jamais : ils ne sont plus servis à personne, déposant compris (docs/execution.md, « Spécimens de signature »).\n");
            sql.append(SchemaSql.script(valeurs.subList(parametres, valeurs.size())));
        }
        List<String> documentsFiges = documents.stream().filter(i -> i.startsWith("UPDATE " + citer(Nommage.TABLE_FICHIERS))).toList();
        List<String> compteurs = documents.stream().filter(i -> i.startsWith("UPDATE " + citer(Nommage.TABLE_COMPTEURS))).toList();
        List<String> lots = documents.stream().filter(i -> i.startsWith("UPDATE " + citer(Nommage.TABLE_REPRISES))
                || i.startsWith("UPDATE " + citer(Nommage.TABLE_LIGNES_DE_REPRISE))).toList();
        if (!documentsFiges.isEmpty()) {
            sql.append("\n-- Documents renommés : la marque des documents déjà figés suit (produit_document), pour que leur code de vérification\n")
                    .append("-- retrouve le document et son enregistrement.\n");
            correspondance.appliques().stream().filter(r -> r.startsWith("document ")).forEach(r -> sql.append("--   ").append(r).append('\n'));
            sql.append(SchemaSql.script(documentsFiges));
        }
        if (!compteurs.isEmpty()) {
            sql.append("\n-- Références séquentielles : les compteurs d'un attribut numéroté suivent le renommage de l'attribut ou de son entité\n")
                    .append("-- (defar_compteur), pour que la numérotation reprenne où elle en était, sans numéro réattribué.\n");
            sql.append(SchemaSql.script(compteurs));
        }
        if (!lots.isEmpty()) {
            sql.append("\n-- Reprises de données : les lots déjà contrôlés ou appliqués et leurs lignes suivent le renommage de la reprise ou de\n")
                    .append("-- son entité (defar_reprise, defar_reprise_ligne), pour que la reprise suivante reconnaisse ses propres écritures\n")
                    .append("-- (unchanged, existe, modifie-depuis) ; l'historique des actes, en ajout seul, garde le nom d'alors.\n");
            correspondance.appliques().stream().filter(r -> r.startsWith("reprise ")).forEach(r -> sql.append("--   ").append(r).append('\n'));
            sql.append(SchemaSql.script(lots));
        }
        if (!reconstitution.isEmpty()) {
            sql.append("\n-- Historique des actes (tables du système, version 6) : circuits déjà clos reconstitués, une fois (voir « À SAVOIR »).\n")
                    .append(SchemaSql.script(reconstitution));
        }
        comparaison.commentaires.forEach(ligne -> sql.append(ligne).append('\n'));
        for (Remarque remarque : toutes) {
            sql.append("\n-- À SAVOIR : ").append(remarque.texte()).append(".\n");
            remarque.sql().forEach(ligne -> sql.append("-- ").append(ligne).append(";\n"));
        }
        return new Migration(sql.toString(), automatiques, List.copyOf(comparaison.decisions),
                renommage.instructions.isEmpty() && correspondance.parametres().isEmpty() && correspondance.documents().isEmpty()
                        && correspondance.codes().isEmpty() && correspondance.cycles().isEmpty() && correspondance.fonctionnalites().isEmpty()
                        && correspondance.reprises().isEmpty() ? List.of()
                        : correspondance.appliques(), aSavoir);
    }

    /**
     * Marque des documents figés ({@code defar_fichier.produit_document}, tables du système version 7) d'un document
     * renommé : « module:ancien » devient « module:nouveau ». Avant la version 7, la colonne n'existe pas encore et
     * aucun document n'a été figé.
     */
    private static List<String> documentsRenommes(int systemeAncien, Correspondance correspondance) {
        if (systemeAncien < 7) {
            return List.of();
        }
        List<String> instructions = new ArrayList<>();
        correspondance.documents().forEach((avant, apres) -> instructions.add("UPDATE " + citer(Nommage.TABLE_FICHIERS) + " SET \"produit_document\" = "
                + SchemaSql.litteral(apres) + " WHERE \"produit_document\" = " + SchemaSql.litteral(avant)));
        return instructions;
    }

    /**
     * Lots de reprise ({@code defar_reprise}, {@code defar_reprise_ligne}, tables du système version 9) d'une reprise
     * renommée (« module:ancien » devient « module:nouveau ») ou d'une entité renommée (colonne {@code entite}, lignes de
     * composition comprises). La reprise suivante compare la dernière écriture d'un enregistrement à sa propre référence
     * (décision 11) : sans ce suivi, ce qu'elle a écrit passerait pour une écriture d'ailleurs. Avant la version 9, les
     * tables n'existent pas encore.
     */
    static List<String> reprisesRenommees(int systemeAncien, Correspondance c) {
        if (systemeAncien < 9) {
            return List.of();
        }
        List<String> instructions = new ArrayList<>();
        for (String table : List.of(Nommage.TABLE_REPRISES, Nommage.TABLE_LIGNES_DE_REPRISE)) {
            c.reprises().forEach((avant, apres) -> instructions.add("UPDATE " + citer(table) + " SET \"reprise\" = " + SchemaSql.litteral(apres)
                    + " WHERE \"reprise\" = " + SchemaSql.litteral(avant)));
            c.entites().forEach((avant, apres) -> instructions.add("UPDATE " + citer(table) + " SET \"entite\" = " + SchemaSql.litteral(apres)
                    + " WHERE \"entite\" = " + SchemaSql.litteral(avant)));
        }
        return instructions;
    }

    /**
     * Compteurs des références séquentielles ({@code defar_compteur}, tables du système version 8) d'un attribut numéroté
     * dont l'entité ou l'attribut est renommé : « module:Entité.attribut » suit, toutes périodes comprises. Avant la
     * version 8, la table n'existe pas encore et aucun numéro n'a été attribué.
     */
    static List<String> compteursRenommes(Modele ancien, int systemeAncien, Correspondance c) {
        if (systemeAncien < 8) {
            return List.of();
        }
        List<String> instructions = new ArrayList<>();
        for (Entite e : ancien.entites().values()) {
            for (Membre m : e.membres().values()) {
                if (!m.estAttribut() || m.formatDeSequence() == null) {
                    continue;
                }
                String avant = Numerotation.attribut(e.ref(), m.nom());
                String apres = Numerotation.attribut(c.entites().getOrDefault(e.ref(), e.ref()), c.membre(e.ref(), m.nom()));
                if (!avant.equals(apres)) {
                    instructions.add("UPDATE " + citer(Nommage.TABLE_COMPTEURS) + " SET \"attribut\" = " + SchemaSql.litteral(apres)
                            + " WHERE \"attribut\" = " + SchemaSql.litteral(avant));
                }
            }
        }
        return instructions;
    }

    /**
     * Références séquentielles dont la période change ({@code {year}} vers {@code {year}-{month}}, par exemple) : de
     * nouveaux compteurs partent de 1 pour chaque nouvelle période, les numéros déjà attribués restent tels quels, et
     * l'ancien compteur n'est plus lu (docs/conception-documents.md, section 9).
     */
    private static List<Remarque> periodesDeNumerotation(Modele ancien, Modele nouveau, Correspondance c) {
        Map<String, String> anciennes = new HashMap<>();
        c.entites().forEach((avant, apres) -> anciennes.put(apres, avant));
        List<Remarque> remarques = new ArrayList<>();
        for (Entite e : nouveau.entites().values()) {
            Entite avant = ancien.entites().get(anciennes.getOrDefault(e.ref(), e.ref()));
            if (avant == null) {
                continue;
            }
            Map<String, String> anciensMembres = new HashMap<>();
            c.membres().getOrDefault(avant.ref(), Map.of()).forEach((a, n) -> anciensMembres.put(n, a));
            for (Membre m : e.membres().values()) {
                String format = m.estAttribut() ? m.formatDeSequence() : null;
                Membre precedent = format == null ? null : avant.membre(anciensMembres.getOrDefault(m.nom(), m.nom()));
                String formatAvant = precedent == null || !precedent.estAttribut() ? null : precedent.formatDeSequence();
                if (formatAvant == null && precedent != null && precedent.estAttribut()) {
                    remarques.add(devenuNumerote(e, m, format, precedent));
                    continue;
                }
                if (formatAvant == null) {
                    continue;
                }
                String periode = Numerotation.analyser(format).periode();
                String periodeAvant = Numerotation.analyser(formatAvant).periode();
                if (periode == null || periodeAvant == null || periode.equals(periodeAvant)) {
                    continue;
                }
                remarques.add(new Remarque("la référence séquentielle « " + e.ref() + "." + m.nom() + " » passe d'une numérotation " + periodeAvant
                        + " (« " + formatAvant + " ») à une numérotation " + periode + " (« " + format + " ») : de nouveaux compteurs partent de 1, "
                        + "les numéros déjà attribués restent tels quels", List.of("SELECT \"periode\", \"valeur\" FROM " + citer(Nommage.TABLE_COMPTEURS)
                                + " WHERE \"attribut\" = " + SchemaSql.litteral(Numerotation.attribut(e.ref(), m.nom())) + " ORDER BY \"periode\"")));
            }
        }
        return remarques;
    }

    /**
     * Attribut texte en service qui devient numéroté (definirReferenceSequentielle sur un attribut qui a des valeurs) : au
     * démarrage, chaque compteur est porté au plus grand numéro existant qui suit le format ({@code CompteursAuDemarrage}),
     * pour que la première attribution ne rende pas un numéro déjà pris ; l'attribut devient unique d'office (décision
     * « À DÉCIDER » de la comparaison, avec la requête des doublons). Remarque gardée même sans instruction (sa requête
     * reste à l'historique).
     */
    private static Remarque devenuNumerote(Entite e, Membre m, String format, Membre precedent) {
        String table = citer(Nommage.table(e));
        String colonne = citer(Nommage.colonne(m));
        List<String> requetes = new ArrayList<>();
        requetes.add("SELECT " + colonne + " FROM " + table + " WHERE " + colonne + " IS NOT NULL ORDER BY " + colonne);
        String texte = "l'attribut « " + e.ref() + "." + m.nom() + " » devient une référence séquentielle (« " + format + " ») : au démarrage, "
                + "chaque compteur est porté au plus grand numéro déjà en base qui suit ce format (les autres valeurs restent telles quelles "
                + "et n'avancent rien), si bien que la première attribution suit les numéros existants ; les valeurs en place sont listées par la requête ci-dessous";
        if (!precedent.unique()) {
            // L'index d'unicité est une décision « À DÉCIDER » de la comparaison des schémas, avec sa requête des doublons.
            texte += " ; l'attribut devient unique d'office : voir la décision « À DÉCIDER » sur son index et la requête des doublons";
        }
        return new Remarque(texte, requetes, true);
    }

    /**
     * La même migration, qui inscrit en plus la version servie dans {@code defar_version}, dans sa transaction. Sans autre
     * changement, elle n'est écrite que si {@code toujours} (la version de l'application a changé) : toute version a ainsi
     * son étape dans l'historique, même quand seul un circuit change.
     *
     * @param empreinte SHA-256 du fichier du modèle résolu, la même que garde {@code releases/<version>/release.json}
     */
    Migration avecVersion(String application, String version, String empreinte, boolean toujours, String entete) {
        if (vide() && !toujours) {
            return this;
        }
        String debut = vide() ? entete(entete) + "--\n-- Les tables ne changent pas : cette étape inscrit seulement la version servie.\n" : sql;
        String instruction = "INSERT INTO " + citer(Nommage.TABLE_VERSIONS) + " (\"application\", \"version\", \"modele_sha256\", \"appliquee_le\") VALUES ("
                + String.join(", ", List.of(SchemaSql.litteral(application), SchemaSql.litteral(version), SchemaSql.litteral(empreinte))) + ", now())";
        return new Migration(debut + "\n-- Version servie par la base.\n" + SchemaSql.script(List.of(instruction)), automatiques, aDecider, renommages, aSavoir);
    }

    private static String entete(String entete) {
        StringBuilder sql = new StringBuilder();
        entete.lines().forEach(ligne -> sql.append("-- ").append(ligne).append('\n'));
        return sql.toString();
    }

    /**
     * Remarque « À SAVOIR » : le texte, et des requêtes utiles, écrites en commentaire. {@code aGarder} : la remarque fait
     * écrire la migration même sans instruction, pour que ses requêtes restent dans l'historique (cloisonnement d'une
     * entité qui a des données, docs/conception-cloisonnement.md, section 11).
     */
    private record Remarque(String texte, List<String> sql, boolean aGarder) {
        Remarque(String texte, List<String> sql) {
            this(texte, sql, false);
        }
    }

    // ---------------------------------------------------------------- remarques tirées des modèles

    /**
     * Attributs (et relations vers un enregistrement) devenus obligatoires dans une entité qui existait :
     * la base n'en dit rien (l'obligation est contrôlée par le moteur), les enregistrements existants
     * gardent leur valeur vide, et le moteur ne l'exige qu'à la création ou quand l'attribut change
     * ({@code docs/execution.md}, « Validation », « Moment »).
     */
    private static List<Remarque> obligatoires(Modele ancien, Modele nouveau, Correspondance c, Decisions decisions) {
        Map<String, String> anciennes = new HashMap<>();
        c.entites().forEach((avant, apres) -> anciennes.put(apres, avant));
        List<Remarque> remarques = new ArrayList<>();
        for (Entite e : nouveau.entites().values()) {
            Entite avant = ancien.entites().get(anciennes.getOrDefault(e.ref(), e.ref()));
            if (avant == null) {
                continue;
            }
            Map<String, String> anciensMembres = new HashMap<>();
            c.membres().getOrDefault(avant.ref(), Map.of()).forEach((a, n) -> anciensMembres.put(n, a));
            for (Membre m : e.membres().values()) {
                boolean enColonne = !m.estCalcule() && !m.cache() && (m.estAttribut() || (m.versUn() && nouveau.porteLaRelation(e, m)));
                if (!m.obligatoire() || !enColonne) {
                    continue;
                }
                Membre precedent = avant.membre(anciensMembres.getOrDefault(m.nom(), m.nom()));
                if ((precedent != null && precedent.obligatoire()) || decisions.remplis().contains(e.ref() + "." + m.nom())) {
                    continue;
                }
                String table = citer(Nommage.table(e));
                String colonne = citer(Nommage.colonne(m));
                List<String> sql = new ArrayList<>();
                sql.add("SELECT count(*) FROM " + table + " WHERE " + colonne + " IS NULL");
                String defaut = litteral(m.defaut());
                if (defaut != null) {
                    sql.add("UPDATE " + table + " SET " + colonne + " = " + defaut + " WHERE " + colonne + " IS NULL  -- facultatif : la valeur par défaut aux enregistrements existants");
                }
                remarques.add(new Remarque("« " + e.ref() + "." + m.nom() + " » " + (precedent == null ? "est ajouté, obligatoire" : "devient obligatoire")
                        + (m.etat() ? " (état du workflow)" : "") + " : les enregistrements existants sans valeur restent tels quels ; le moteur n'exige la valeur "
                        + "qu'à la création et quand l'attribut est modifié (docs/execution.md, « Validation »)"
                        + (m.etat() ? " ; sans état, un enregistrement existant ne peut suivre aucune transition : donnez-lui l'état initial" : ""), sql));
            }
        }
        return remarques;
    }

    /**
     * Listes nouvellement bornées, ou bornées plus bas ({@code maxItems} ; docs/conception-rapports.md, décision R7) : les
     * enregistrements existants qui dépassent la borne gardent leurs lignes. La remarque donne la requête qui les compte.
     */
    private static List<Remarque> listesBornees(Modele ancien, Modele nouveau, Correspondance c) {
        Map<String, String> anciennes = new HashMap<>();
        c.entites().forEach((avant, apres) -> anciennes.put(apres, avant));
        List<Remarque> remarques = new ArrayList<>();
        for (Entite e : nouveau.entites().values()) {
            Entite avant = ancien.entites().get(anciennes.getOrDefault(e.ref(), e.ref()));
            if (avant == null) {
                continue;
            }
            for (Membre m : e.membres().values()) {
                if (!(m.option("maxItems") instanceof Number borne) || !m.composition()) {
                    continue;
                }
                Entite lignes = nouveau.entite(m.cible());
                Membre lien = lignes.membre(m.inverse());
                Entite lignesAvant = ancien.entites().get(anciennes.getOrDefault(lignes.ref(), lignes.ref()));
                if (lien == null || lignesAvant == null) {
                    continue; // aucune ligne n'existe encore
                }
                // La borne d'avant se lit sur la liste qui désigne les mêmes lignes : un renommage ne la fait pas oublier.
                boolean dejaTenue = avant.membres().values().stream().anyMatch(x -> x.composition() && lignesAvant.ref().equals(x.cible())
                        && x.option("maxItems") instanceof Number precedente && precedente.intValue() <= borne.intValue());
                if (dejaTenue) {
                    continue;
                }
                String colonne = citer(Nommage.colonne(lien));
                String vivantes = lignes.comportements().suppressionLogique() ? " AND NOT " + citer(Nommage.SUPPRIME) : "";
                remarques.add(new Remarque("« " + m.libelle() + " » (" + e.ref() + "." + m.nom() + ") : " + borne.intValue()
                        + " lignes au plus. Un enregistrement qui en a davantage les garde, mais sa liste ne s'enregistre plus sans en retirer, "
                        + "et un document qui la montre est refusé. La requête compte ces enregistrements.",
                        List.of("SELECT count(*) FROM (SELECT " + colonne + " FROM " + citer(Nommage.table(lignes)) + " WHERE " + colonne + " IS NOT NULL"
                                + vivantes + " GROUP BY " + colonne + " HAVING count(*) > " + borne.intValue() + ") t"), true));
            }
        }
        return remarques;
    }

    /**
     * Entités qui existaient et deviennent cloisonnées ({@code behaviors.dataScope}), ou dont le chemin de cloisonnement
     * change (docs/conception-cloisonnement.md, section 11 et décision 7) : la base ne change pas pour autant (la
     * relation, si elle est nouvelle, est ajoutée comme toute colonne), mais un enregistrement existant sans structure au
     * bout du chemin n'est plus vu que des rôles de portée {@code all}. La remarque donne la requête de décompte, jointe
     * le long du chemin, et, pour une relation directe portée par l'entité, un {@code UPDATE} à adapter.
     */
    private static List<Remarque> cloisonnements(Modele ancien, Modele nouveau, Correspondance c) {
        Map<String, String> anciennes = new HashMap<>();
        c.entites().forEach((avant, apres) -> anciennes.put(apres, avant));
        List<Remarque> remarques = new ArrayList<>();
        for (Entite e : nouveau.entites().values()) {
            List<String> chemin = e.cloisonnement();
            Entite avant = ancien.entites().get(anciennes.getOrDefault(e.ref(), e.ref()));
            if (chemin == null || chemin.isEmpty() || avant == null) {
                continue;
            }
            List<String> precedent = cheminRenomme(ancien, avant, c);
            if (chemin.equals(precedent)) {
                continue;
            }
            Jointures jointures = new Jointures(nouveau, e);
            Jointures.Etape etape = jointures.racine();
            String colonne = null;
            for (int i = 0; i < chemin.size(); i++) {
                Membre m = etape.entite() == null ? null : etape.entite().membre(chemin.get(i));
                if (m == null || !m.versUn()) {
                    colonne = null;
                    break;
                }
                if (i == chemin.size() - 1 && nouveau.porteLaRelation(etape.entite(), m)) {
                    colonne = etape.colonne(Nommage.colonne(m));
                    break;
                }
                etape = jointures.suivre(etape, m);
                colonne = etape.colonne(Nommage.ID);
            }
            if (colonne == null) {
                continue;
            }
            String table = citer(Nommage.table(e));
            String vivants = e.comportements().suppressionLogique() ? " AND NOT t0." + citer(Nommage.SUPPRIME) : "";
            List<String> sql = new ArrayList<>();
            sql.add("SELECT count(*) FROM " + jointures.origine() + jointures.sql() + " WHERE " + colonne + " IS NULL" + vivants);
            Membre direct = chemin.size() == 1 ? e.membre(chemin.get(0)) : null;
            if (direct != null && nouveau.porteLaRelation(e, direct)) {
                Entite structures = nouveau.entite(direct.cible());
                String cle = structures != null && structures.cle() != null ? citer(Nommage.colonne(structures.membre(structures.cle()))) : citer(Nommage.ID);
                String colonneDirecte = citer(Nommage.colonne(direct));
                sql.add("UPDATE " + table + " SET " + colonneDirecte + " = (SELECT " + citer(Nommage.ID) + " FROM "
                        + citer(Nommage.table(structures)) + " WHERE " + cle + " = '<structure>') WHERE " + colonneDirecte + " IS NULL"
                        + "  -- à adapter : la structure à donner aux enregistrements existants");
            }
            remarques.add(new Remarque("« " + e.ref() + " » " + (precedent == null ? "devient cloisonnée" : "change de chemin de cloisonnement (« "
                    + String.join(".", precedent) + " » auparavant)") + " par « " + String.join(".", chemin) + " » : les enregistrements existants "
                    + "sans structure au bout de ce chemin ne sont vus que des rôles de portée « all » (docs/conception-cloisonnement.md, section 11) ; "
                    + "les compter et, au besoin, leur donner une structure", sql, true));
        }
        return remarques;
    }

    /** Chemin de cloisonnement d'une entité de l'ancien modèle, ses segments renommés comme le nouveau modèle les nomme. */
    private static List<String> cheminRenomme(Modele ancien, Entite avant, Correspondance c) {
        List<String> chemin = avant.cloisonnement();
        if (chemin == null || chemin.isEmpty()) {
            return null;
        }
        List<String> renomme = new ArrayList<>();
        Entite entite = avant;
        for (String segment : chemin) {
            renomme.add(entite == null ? segment : c.membre(entite.ref(), segment));
            Membre m = entite == null ? null : entite.membre(segment);
            entite = m == null ? null : ancien.entites().get(m.cible());
        }
        return renomme;
    }

    /**
     * Spécimens de signature (docs/execution.md, « Spécimens de signature ») : un attribut fichier ou image d'une entité
     * qui existait, devenu {@code renderOnly} (ou déjà {@code renderOnly} quand la base passe en version 7 des tables du
     * système, où la marque naît), peut porter des fichiers déjà servis à leur déposant et à ses lecteurs ; ils reçoivent
     * la marque {@code specimen}, qui ne s'enlève jamais. Instruction idempotente, écrite d'après le modèle migré.
     */
    static List<String> specimens(Modele ancien, int systemeAncien, Modele nouveau, Correspondance c) {
        Map<String, String> anciennes = new HashMap<>();
        c.entites().forEach((avant, apres) -> anciennes.put(apres, avant));
        List<String> instructions = new ArrayList<>();
        for (Entite e : nouveau.entites().values()) {
            Entite avant = ancien.entites().get(anciennes.getOrDefault(e.ref(), e.ref()));
            if (avant == null) {
                continue;
            }
            for (Membre m : e.membres().values()) {
                if (!m.estAttribut() || m.estCalcule() || !m.type().estFichier() || m.option("renderOnly") == null) {
                    continue;
                }
                Membre precedent = avant.membres().values().stream().filter(x -> c.membre(avant.ref(), x.nom()).equals(m.nom())).findFirst().orElse(null);
                if (precedent == null || !precedent.estAttribut() || precedent.estCalcule() || !precedent.type().estFichier()
                        || (systemeAncien >= 7 && precedent.option("renderOnly") != null)) {
                    continue;
                }
                String colonne = citer(Nommage.colonne(m));
                instructions.add("UPDATE " + citer(Nommage.TABLE_FICHIERS) + " SET \"specimen\" = true WHERE " + citer(Nommage.ID) + " IN (SELECT " + colonne
                        + " FROM " + citer(Nommage.table(e)) + " WHERE " + colonne + " IS NOT NULL) AND NOT \"specimen\"");
            }
        }
        return instructions;
    }

    /**
     * Événements et appels déjà en attente au moment de la mise à jour : leur charge est figée à l'émission et garde
     * les codes d'alors, qu'une condition ou un tiers comparerait aux nouveaux. La migration ne les réécrit pas.
     */
    private static List<Remarque> codesEnAttente(int systemeAncien, Correspondance c) {
        if (c.codes().isEmpty()) {
            return List.of();
        }
        List<String> comptes = new ArrayList<>(List.of("SELECT count(*) FROM " + citer(Nommage.TABLE_EVENEMENTS) + " WHERE NOT \"livre\""));
        if (systemeAncien >= 4) {
            comptes.add("SELECT \"etat\", count(*) FROM " + citer(Nommage.TABLE_APPELS) + " WHERE \"termine_le\" IS NULL GROUP BY \"etat\"");
        }
        return List.of(new Remarque("des codes sont renommés ; un événement ou un appel sortant encore en attente au moment de la mise à jour garde les anciens"
                + " dans son contenu : laisser les files se vider avant d'arrêter la version précédente", comptes));
    }

    /**
     * Données de référence ({@code seed}) : le socle les installe une fois, au démarrage, ligne par ligne
     * ({@code defar_donnee_initiale}) ; une ligne ajoutée l'est au démarrage suivant, une ligne modifiée ou
     * retirée du modèle ne change pas dans une base en service (elle a pu être modifiée depuis).
     */
    private static List<Remarque> donneesDeReference(Modele ancien, Modele nouveau, Correspondance c) {
        Map<String, Map<String, Map<String, Object>>> avant = lignesDeReference(ancien, c);
        Map<String, Map<String, Map<String, Object>>> apres = lignesDeReference(nouveau, Correspondance.AUCUNE);
        List<Remarque> remarques = new ArrayList<>();
        for (Map.Entry<String, Map<String, Map<String, Object>>> jeu : apres.entrySet()) {
            Map<String, Map<String, Object>> precedentes = avant.getOrDefault(jeu.getKey(), Map.of());
            List<String> ajoutees = new ArrayList<>();
            List<String> modifiees = new ArrayList<>();
            jeu.getValue().forEach((identite, ligne) -> {
                if (!precedentes.containsKey(identite)) {
                    ajoutees.add(identite);
                } else if (!Objects.equals(precedentes.get(identite), ligne)) {
                    modifiees.add(identite);
                }
            });
            if (!ajoutees.isEmpty() && !precedentes.isEmpty()) {
                remarques.add(new Remarque("données de référence de « " + jeu.getKey() + " » : " + ajoutees.size() + " ligne(s) ajoutée(s) (" + String.join(", ", ajoutees)
                        + "), installée(s) au prochain démarrage", List.of()));
            }
            if (!modifiees.isEmpty()) {
                remarques.add(new Remarque("données de référence de « " + jeu.getKey() + " » : ligne(s) " + String.join(", ", modifiees)
                        + " modifiée(s) dans le modèle ; une base en service garde les siennes (les données de référence ne s'installent qu'une fois) : à reprendre à la main au besoin", List.of()));
            }
        }
        for (Map.Entry<String, Map<String, Map<String, Object>>> jeu : avant.entrySet()) {
            List<String> retirees = jeu.getValue().keySet().stream().filter(i -> !apres.getOrDefault(jeu.getKey(), Map.of()).containsKey(i)).toList();
            if (!retirees.isEmpty() && nouveau.entites().containsKey(jeu.getKey())) {
                remarques.add(new Remarque("données de référence de « " + jeu.getKey() + " » : ligne(s) " + String.join(", ", retirees)
                        + " retirée(s) du modèle ; elles restent dans une base en service", List.of()));
            }
        }
        return remarques;
    }

    /** Lignes de référence par entité (référence de la nouvelle version) et par identité (clé métier, nom ou rang). */
    private static Map<String, Map<String, Map<String, Object>>> lignesDeReference(Modele modele, Correspondance c) {
        Map<String, Map<String, Map<String, Object>>> lignes = new LinkedHashMap<>();
        for (JeuDeDonnees jeu : modele.donneesDeReference()) {
            Entite e = modele.entites().get(jeu.entite());
            if (e == null) {
                continue;
            }
            Map<String, Map<String, Object>> parIdentite = lignes.computeIfAbsent(c.entites().getOrDefault(e.ref(), e.ref()), r -> new LinkedHashMap<>());
            for (Map<String, Object> ligne : jeu.lignes()) {
                Map<String, Object> renommee = new LinkedHashMap<>();
                ligne.forEach((membre, valeur) -> {
                    Membre m = e.membre(membre);
                    renommee.put(c.membre(e.ref(), membre), valeur instanceof String code && m != null ? c.codesDe(m.enumeration()).getOrDefault(code, code) : valeur);
                });
                String identite = e.cle() != null && ligne.get(e.cle()) != null ? String.valueOf(ligne.get(e.cle()))
                        : ligne.get("_ref") instanceof String nom ? "{ref: " + nom + "}" : "#" + (parIdentite.size() + 1);
                parIdentite.put(identite, renommee);
            }
        }
        return lignes;
    }

    /** Littéral SQL d'une valeur par défaut constante (texte, nombre, booléen), ou {@code null}. */
    private static String litteral(Object valeur) {
        if (valeur instanceof String texte) {
            return SchemaSql.litteral(texte);
        }
        if (valeur instanceof Number || valeur instanceof Boolean) {
            return String.valueOf(valeur);
        }
        return null;
    }

    // ---------------------------------------------------------------- renommages

    /**
     * Renommages d'un schéma : les instructions {@code ALTER … RENAME} des tables, colonnes, index et
     * contraintes dont le nom change, et le schéma ancien tel qu'il est après elles (à comparer ensuite
     * au nouveau). Les index et contraintes suivent la convention de {@link Nommage} : leur nom contient
     * ceux de la table et de la colonne. Les tables du système qui citent une entité par sa référence
     * ({@code entite}) sont mises à jour.
     */
    private static final class Renommage {

        private final List<String> instructions = new ArrayList<>();
        private final Schema schema;

        Renommage(Schema ancien, Correspondance c, CodesEnMigration codes) {
            if (c.vide()) {
                schema = ancien;
                return;
            }
            Map<String, Schema.Table> tables = new LinkedHashMap<>();
            for (Schema.Table table : ancien.tables().values()) {
                String avant = table.nom();
                String apres = c.tables().getOrDefault(avant, avant);
                Map<String, String> colonnes = c.colonnes().getOrDefault(avant, Map.of());
                if (!apres.equals(avant)) {
                    instructions.add("ALTER TABLE " + citer(avant) + " RENAME TO " + citer(apres));
                    if ((avant + "_pkey").length() <= 63 && (apres + "_pkey").length() <= 63) {
                        // Index de la clé primaire, nommé par PostgreSQL d'après la table : suit, pour qu'une table recréée sous l'ancien nom ait le sien.
                        instructions.add("ALTER INDEX IF EXISTS " + citer(avant + "_pkey") + " RENAME TO " + citer(apres + "_pkey"));
                    }
                }
                String t = citer(apres);
                List<Schema.Colonne> nouvellesColonnes = new ArrayList<>();
                for (Schema.Colonne colonne : table.colonnes()) {
                    String nom = colonnes.getOrDefault(colonne.nom(), colonne.nom());
                    if (!nom.equals(colonne.nom())) {
                        instructions.add("ALTER TABLE " + t + " RENAME COLUMN " + citer(colonne.nom()) + " TO " + citer(nom));
                    }
                    Map<String, String> renommes = codes.colonnes().getOrDefault(avant, Map.of()).getOrDefault(colonne.nom(), Map.of());
                    Schema.Colonne renommee = new Schema.Colonne(nom, colonne.type(), colonne.nonNul(), colonne.defaut(), colonne.codes() == null ? null
                            : colonne.codes().stream().map(code -> renommes.getOrDefault(code, code)).toList());
                    if (colonne.codes() != null) {
                        contrainte(t, colonne.contrainteDesCodes(avant), renommee.contrainteDesCodes(apres));
                    }
                    if (!renommes.isEmpty()) {
                        // La contrainte des codes est levée le temps de reprendre les valeurs, puis refaite avec les nouveaux codes.
                        String contrainte = citer(renommee.contrainteDesCodes(apres));
                        instructions.add("ALTER TABLE " + t + " DROP CONSTRAINT " + contrainte);
                        instructions.add("UPDATE " + t + " SET " + citer(nom) + " = " + SchemaSql.codesRenommes(citer(nom), renommes) + " WHERE " + citer(nom)
                                + " IN (" + SchemaSql.litteraux(renommes.keySet()) + ")");
                        instructions.add("ALTER TABLE " + t + " ADD CONSTRAINT " + contrainte + " " + SchemaSql.verification(renommee));
                    }
                    nouvellesColonnes.add(renommee);
                }
                List<Schema.Index> index = new ArrayList<>();
                for (Schema.Index i : table.index()) {
                    String colonne = colonnes.getOrDefault(i.colonne(), i.colonne());
                    String prefixe = i.unique() ? "ux" : "ix";
                    String nom = i.nom().equals(Nommage.objet(prefixe, avant, i.colonne())) ? Nommage.objet(prefixe, apres, colonne) : i.nom();
                    if (!nom.equals(i.nom())) {
                        instructions.add("ALTER INDEX " + citer(i.nom()) + " RENAME TO " + citer(nom));
                    }
                    index.add(new Schema.Index(nom, colonne, i.unique(), i.condition(), i.definition()));
                }
                List<Schema.CleEtrangere> cles = new ArrayList<>();
                for (Schema.CleEtrangere cle : table.clesEtrangeres()) {
                    String colonne = colonnes.getOrDefault(cle.colonne(), cle.colonne());
                    String nom = cle.nom().equals(Nommage.objet("fk", avant, cle.colonne())) ? Nommage.objet("fk", apres, colonne) : cle.nom();
                    contrainte(t, cle.nom(), nom);
                    cles.add(new Schema.CleEtrangere(nom, colonne, c.tables().getOrDefault(cle.cible(), cle.cible()), cle.cascade()));
                }
                List<String> clePrimaire = table.clePrimaire().stream().map(col -> colonnes.getOrDefault(col, col)).toList();
                tables.put(apres, new Schema.Table(apres, List.copyOf(nouvellesColonnes), clePrimaire, List.copyOf(index), List.copyOf(cles)));
            }
            // Les tables du système citent les entités par leur référence (événements, approbations, notifications, données de référence installées).
            c.entites().forEach((avant, apres) -> tables.values().stream()
                    .filter(table -> table.nom().startsWith("defar_") && table.colonne("entite") != null)
                    .forEach(table -> instructions.add("UPDATE " + citer(table.nom()) + " SET \"entite\" = " + SchemaSql.litteral(apres)
                            + " WHERE \"entite\" = " + SchemaSql.litteral(avant))));
            // L'historique des actes (tables du système, version 6) garde les valeurs exigées sous le nom du membre : ses clés
            // suivent le renommage, après la mise à jour de « entite » (référence nouvelle). Une base en version 5 ou moins n'a
            // pas encore la table : elle est créée ensuite, et sa reconstitution n'écrit aucune valeur.
            if (ancien.tables().containsKey(Nommage.TABLE_HISTORIQUE)) {
                c.membres().forEach((refAncienne, noms) -> {
                    Map<String, String> renommes = new LinkedHashMap<>();
                    noms.forEach((a, n) -> {
                        if (!a.equals(n)) {
                            renommes.put(a, n);
                        }
                    });
                    if (!renommes.isEmpty()) {
                        instructions.add(clesDeLHistorique(c.entites().getOrDefault(refAncienne, refAncienne), renommes));
                    }
                });
            }
            if (ancien.tables().containsKey(Nommage.TABLE_MODIFICATIONS)) {
                instructions.addAll(JournalEnMigration.noms(c));
            }
            instructions.addAll(codes.historique());
            instructions.addAll(codes.modifications());
            c.cycles().forEach((ref, cycle) -> instructions.addAll(
                    cycle.instructions(c.entites().getOrDefault(ref, ref), ancien.tables().containsKey(Nommage.TABLE_HISTORIQUE),
                            ancien.tables().containsKey(Nommage.TABLE_MODIFICATIONS))));
            // La base garde des identifiants qui contiennent le nom d'une fonctionnalité (« module:fonctionnalité/fichier ») :
            // sous l'ancien nom, un circuit rouvert recommencerait au premier tour, et un minuteur perdrait sa dernière échéance.
            c.fonctionnalites().forEach((avant, apres) -> {
                for (String[] lieu : new String[][] { { Nommage.TABLE_APPROBATIONS, "workflow" }, { Nommage.TABLE_MINUTEURS, "id" }, { Nommage.TABLE_ECHECS, "minuteur" } }) {
                    Schema.Table table = ancien.tables().get(lieu[0]);
                    if (table != null && table.colonne(lieu[1]) != null) {
                        instructions.add(fonctionnaliteRenommee(lieu[0], lieu[1], avant, apres));
                    }
                }
            });
            schema = new Schema(ancien.langueDuTri(), java.util.Collections.unmodifiableMap(tables));
        }

        private static String fonctionnaliteRenommee(String table, String colonne, String avant, String apres) {
            String prefixe = avant + "/";
            return "UPDATE " + citer(table) + " SET " + citer(colonne) + " = " + SchemaSql.litteral(apres + "/") + " || substr(" + citer(colonne) + ", "
                    + (prefixe.length() + 1) + ") WHERE left(" + citer(colonne) + ", " + prefixe.length() + ") = " + SchemaSql.litteral(prefixe);
        }

        /**
         * Renomme les clés de {@code valeurs} dans l'historique d'une entité, en une seule instruction par entité : deux
         * membres qui échangent leurs noms n'écrasent pas l'un l'autre. Sans l'opérateur {@code ?} de {@code jsonb}, que
         * certains pilotes prennent pour un paramètre.
         */
        private static String clesDeLHistorique(String ref, Map<String, String> renommes) {
            StringBuilder cas = new StringBuilder("CASE \"k\"");
            renommes.forEach((a, n) -> cas.append(" WHEN ").append(SchemaSql.litteral(a)).append(" THEN ").append(SchemaSql.litteral(n)));
            cas.append(" ELSE \"k\" END");
            String anciens = "ARRAY[" + String.join(", ", renommes.keySet().stream().map(SchemaSql::litteral).toList()) + "]";
            return "UPDATE " + citer(Nommage.TABLE_HISTORIQUE) + " SET \"valeurs\" = (SELECT jsonb_object_agg(" + cas + ", \"v\") FROM jsonb_each(\"valeurs\") AS \"x\"(\"k\", \"v\"))"
                    + " WHERE \"entite\" = " + SchemaSql.litteral(ref) + " AND (\"valeurs\" - " + anciens + ") <> \"valeurs\"";
        }

        private void contrainte(String table, String avant, String apres) {
            if (!avant.equals(apres)) {
                instructions.add("ALTER TABLE " + table + " RENAME CONSTRAINT " + citer(avant) + " TO " + citer(apres));
            }
        }
    }

    // ---------------------------------------------------------------- comparaison

    /** Comparaison de deux schémas, table par table. */
    private static final class Comparaison {

        private final Schema ancien;
        private final Schema nouveau;
        private final List<String> automatiques = new ArrayList<>();
        private final List<String> clesAjoutees = new ArrayList<>();
        private final List<String> commentaires = new ArrayList<>();
        private final List<String> decisions = new ArrayList<>();
        private final List<Remarque> remarques = new ArrayList<>();
        private final Decisions reponses;
        /** Ce que l'analyste a tranché, en clair. */
        private final List<String> prises = new ArrayList<>();
        /** Ce qui précède les écritures sur les valeurs (contraintes levées, conversions), ces écritures, puis ce qui les suit. */
        private final List<String> leveesAvant = new ArrayList<>();
        private final List<String> ecritures = new ArrayList<>();
        private final List<String> poseesApres = new ArrayList<>();

        Comparaison(Schema ancien, Schema nouveau, Decisions reponses) {
            this.ancien = ancien;
            this.nouveau = nouveau;
            this.reponses = reponses;
            ecritures.addAll(reponses.valeurs());
            prises.addAll(reponses.annonces());
            reponses.questions().forEach(q -> decider(q, "réponse à donner sur la mise à jour, puis refaire la fabrication", null));
        }

        /**
         * Instructions des décisions prises. Entre une écriture et un {@code ALTER TABLE} de la même transaction, les
         * vérifications différées des clés étrangères sont jouées, sans quoi PostgreSQL refuse le second.
         */
        List<String> instructionsTranchees() {
            List<String> toutes = new ArrayList<>(leveesAvant);
            toutes.addAll(ecritures);
            if (!ecritures.isEmpty() && !poseesApres.isEmpty()) {
                toutes.add("SET CONSTRAINTS ALL IMMEDIATE");
            }
            toutes.addAll(poseesApres);
            if (!ecritures.isEmpty() && !poseesApres.isEmpty()) {
                toutes.add("SET CONSTRAINTS ALL DEFERRED");
            }
            return toutes;
        }

        void comparer() {
            if (!Objects.equals(ancien.langueDuTri(), nouveau.langueDuTri())) {
                decider("la langue de l'application passe de « " + ancien.langueDuTri() + " » à « " + nouveau.langueDuTri()
                        + " » : la collation de tri des listes est à refaire (et les index qui l'emploient)",
                        "DROP COLLATION " + citer(Nommage.COLLATION_TRI),
                        SchemaSql.collation(nouveau.langueDuTri()));
            }
            for (Schema.Table table : nouveau.tables().values()) {
                Schema.Table avant = ancien.tables().get(table.nom());
                if (avant == null) {
                    automatiques.add(SchemaSql.creation(table));
                    table.index().forEach(index -> automatiques.add(SchemaSql.index(table.nom(), index)));
                    table.clesEtrangeres().forEach(cle -> clesAjoutees.add(SchemaSql.cleEtrangere(table.nom(), cle)));
                } else {
                    comparerTable(avant, table);
                }
            }
            for (Schema.Table table : ancien.tables().values()) {
                if (!nouveau.tables().containsKey(table.nom())) {
                    Boolean supprimer = reponses.tables().get(table.nom());
                    String remplacante = supprimer == null ? remplacante(table) : null;
                    if (remplacante == null) {
                        // Table gardée (ses données restent) : ses clés étrangères ne doivent plus empêcher de supprimer ce qu'elle désigne.
                        table.clesEtrangeres().forEach(cle -> automatiques.add("ALTER TABLE " + citer(table.nom()) + " DROP CONSTRAINT " + citer(cle.nom())));
                    }
                    if (supprimer != null) {
                        prises.add("la table « " + table.nom() + " » n'est plus dans le modèle ; ses données sont " + (supprimer ? "supprimées" : "gardées"));
                        if (supprimer) {
                            poseesApres.add("DROP TABLE " + citer(table.nom()));
                        }
                        continue;
                    }
                    decider("la table « " + table.nom() + " » n'est plus dans le modèle ; ses données restent tant que la table n'est pas supprimée" + (remplacante == null ? ""
                            : " ; si « " + remplacante + " » la remplace (renommage non tracé), supprimer plutôt la nouvelle table vide et renommer l'ancienne"),
                            remplacante == null ? "DROP TABLE " + citer(table.nom())
                                    : "DROP TABLE " + citer(remplacante) + ";\n-- ALTER TABLE " + citer(table.nom()) + " RENAME TO " + citer(remplacante)
                                            + "  -- puis renommer ses index et contraintes",
                            remplacante == null ? null : "ou : DROP TABLE " + citer(table.nom()));
                }
            }
            automatiques.addAll(clesAjoutees);
        }

        private void comparerTable(Schema.Table avant, Schema.Table apres) {
            String t = citer(apres.nom());
            Set<String> colonnesRetirees = new HashSet<>();
            for (Schema.Colonne colonne : apres.colonnes()) {
                Schema.Colonne precedente = avant.colonne(colonne.nom());
                if (precedente == null) {
                    automatiques.add("ALTER TABLE " + t + " ADD COLUMN " + SchemaSql.colonne(apres.nom(), colonne, false));
                    continue;
                }
                List<String> conversion = precedente.type().equals(colonne.type()) || !reponses.conversions().contains(Decisions.cle(apres.nom(), colonne.nom()))
                        ? List.of() : Decisions.convertir(apres.nom(), colonne.nom(), precedente.type(), colonne.type());
                if (!conversion.isEmpty()) {
                    prises.add("« " + apres.nom() + "." + colonne.nom() + " » passe de " + precedente.type() + " à " + colonne.type() + " ; ses valeurs sont converties");
                    leveesAvant.addAll(conversion);
                } else if (!precedente.type().equals(colonne.type())) {
                    decider("le type de « " + apres.nom() + "." + colonne.nom() + " » passe de " + precedente.type() + " à " + colonne.type()
                            + " : conversion des valeurs existantes à écrire (l'application refuse de démarrer d'ici là)",
                            "ALTER TABLE " + t + " ALTER COLUMN " + citer(colonne.nom()) + " TYPE " + colonne.type() + " USING "
                                    + citer(colonne.nom()) + "::" + colonne.type(), null);
                }
                if (precedente.nonNul() && !colonne.nonNul() && Objects.equals(precedente.defaut(), colonne.defaut())) {
                    // Obligation relâchée : aucune donnée ne peut être perdue (tables du système version 4 : defar_echec).
                    automatiques.add("ALTER TABLE " + t + " ALTER COLUMN " + citer(colonne.nom()) + " DROP NOT NULL");
                } else if (precedente.nonNul() != colonne.nonNul() || !Objects.equals(precedente.defaut(), colonne.defaut())) {
                    decider("la colonne « " + apres.nom() + "." + colonne.nom() + " » change d'obligation ou de valeur par défaut",
                            "ALTER TABLE " + t + " ALTER COLUMN " + citer(colonne.nom()) + (colonne.nonNul() ? " SET NOT NULL" : " DROP NOT NULL"), null);
                }
                comparerCodes(apres.nom(), precedente, colonne);
            }
            for (Schema.Colonne colonne : avant.colonnes()) {
                if (apres.colonne(colonne.nom()) != null) {
                    continue;
                }
                colonnesRetirees.add(colonne.nom());
                Boolean supprimer = colonne.nom().equals(Nommage.SUPPRIME) ? reponses.suppressions().get(apres.nom())
                        : reponses.colonnes().get(Decisions.cle(apres.nom(), colonne.nom()));
                if (supprimer != null) {
                    String retrait = "ALTER TABLE " + t + " DROP COLUMN " + citer(colonne.nom());
                    if (colonne.nom().equals(Nommage.SUPPRIME)) {
                        prises.add("la suppression logique est retirée de « " + apres.nom() + " » ; les enregistrements supprimés "
                                + (supprimer ? "le sont pour de bon" : "redeviennent visibles"));
                        if (supprimer) {
                            ecritures.add("DELETE FROM " + t + " WHERE " + citer(Nommage.SUPPRIME));
                        }
                        poseesApres.add(retrait);
                    } else {
                        prises.add("la colonne « " + apres.nom() + "." + colonne.nom() + " » n'est plus dans le modèle ; ses valeurs sont " + (supprimer ? "supprimées" : "gardées"));
                        if (supprimer) {
                            poseesApres.add(retrait);
                        }
                    }
                    continue;
                }
                if (colonne.nom().equals(Nommage.SUPPRIME)) {
                    decider("la suppression logique est retirée de « " + apres.nom() + " » : les enregistrements supprimés logiquement redeviendraient visibles "
                            + "(l'application refuse de démarrer tant qu'il en reste et que la colonne est là)",
                            "DELETE FROM " + t + " WHERE " + citer(Nommage.SUPPRIME) + ";\n-- " + apresUneEcriture("ALTER TABLE " + t + " DROP COLUMN " + citer(Nommage.SUPPRIME)),
                            "ou, pour les rendre visibles : ALTER TABLE " + t + " DROP COLUMN " + citer(Nommage.SUPPRIME));
                    continue;
                }
                String remplacante = apres.colonnes().stream()
                        .filter(c -> avant.colonne(c.nom()) == null && c.type().equals(colonne.type())).map(Schema.Colonne::nom).findFirst().orElse(null);
                decider("la colonne « " + apres.nom() + "." + colonne.nom() + " » n'est plus dans le modèle ; ses valeurs restent tant qu'elle n'est pas supprimée"
                        + (remplacante == null ? "" : " ; si « " + remplacante + " » la remplace (renommage non tracé), recopier les valeurs avant de la supprimer"),
                        remplacante == null ? "ALTER TABLE " + t + " DROP COLUMN " + citer(colonne.nom())
                                : "UPDATE " + t + " SET " + citer(remplacante) + " = " + citer(colonne.nom()) + ";\n-- "
                                        + apresUneEcriture("ALTER TABLE " + t + " DROP COLUMN " + citer(colonne.nom())),
                        null);
            }
            comparerIndex(avant, apres, colonnesRetirees);
            comparerCles(avant, apres);
        }

        private void comparerCodes(String table, Schema.Colonne avant, Schema.Colonne apres) {
            if (Objects.equals(avant.codes(), apres.codes())) {
                return;
            }
            String t = citer(table);
            String contrainte = citer(apres.contrainteDesCodes(table));
            if (apres.codes() == null) {
                automatiques.add("ALTER TABLE " + t + " DROP CONSTRAINT " + contrainte);
            } else if (avant.codes() != null && apres.codes().containsAll(avant.codes())) {
                automatiques.add("ALTER TABLE " + t + " DROP CONSTRAINT " + contrainte);
                automatiques.add("ALTER TABLE " + t + " ADD CONSTRAINT " + contrainte + " " + SchemaSql.verification(apres));
            } else {
                List<String> retires = avant.codes() == null ? List.of() : avant.codes().stream().filter(c -> !apres.codes().contains(c)).toList();
                String c = citer(apres.nom());
                Map<String, String> remplacants = reponses.codes().getOrDefault(Decisions.cle(table, apres.nom()), Map.of());
                if (!retires.isEmpty() && remplacants.keySet().containsAll(retires)) {
                    prises.add("codes retirés de « " + table + "." + apres.nom() + " » : " + String.join(", ", retires.stream()
                            .map(code -> code + (remplacants.get(code) == null ? " est vidé" : " devient " + remplacants.get(code))).toList()));
                    leveesAvant.add("ALTER TABLE " + t + " DROP CONSTRAINT " + contrainte);
                    StringBuilder cas = new StringBuilder("CASE ").append(c);
                    retires.forEach(code -> cas.append(" WHEN ").append(SchemaSql.litteral(code)).append(" THEN ")
                            .append(remplacants.get(code) == null ? "NULL" : SchemaSql.litteral(remplacants.get(code))));
                    ecritures.add("UPDATE " + t + " SET " + c + " = " + cas + " END WHERE " + c + " IN (" + SchemaSql.litteraux(retires) + ")");
                    poseesApres.add("ALTER TABLE " + t + " ADD CONSTRAINT " + contrainte + " " + SchemaSql.verification(apres));
                    return;
                }
                String anciens = retires.stream().map(SchemaSql::litteral).collect(java.util.stream.Collectors.joining(", "));
                decider("les codes permis de « " + table + "." + apres.nom() + " » changent" + (retires.isEmpty() ? " (la colonne devient une énumération)"
                        : " (retirés : " + String.join(", ", retires) + ")") + " : les valeurs existantes sont à reprendre (l'application refuse de démarrer d'ici là)",
                        (avant.codes() == null ? "" : "ALTER TABLE " + t + " DROP CONSTRAINT " + contrainte + ";\n-- ") + "ALTER TABLE " + t
                                + " ADD CONSTRAINT " + contrainte + " " + SchemaSql.verification(apres),
                        retires.isEmpty() ? null : "avant, par exemple : UPDATE " + t + " SET " + c + " = " + SchemaSql.litteral(apres.codes().get(0)) + " WHERE " + c
                                + " IN (" + anciens + ")  -- ou NULL ; combien : SELECT " + c + ", count(*) FROM " + t + " WHERE " + c + " IN (" + anciens + ") GROUP BY " + c);
            }
        }

        private void comparerIndex(Schema.Table avant, Schema.Table apres, Set<String> colonnesRetirees) {
            String t = apres.nom();
            for (Schema.Index index : apres.index()) {
                Schema.Index precedent = avant.index().stream().filter(i -> i.nom().equals(index.nom())).findFirst().orElse(null);
                if (precedent != null && precedent.equals(index)) {
                    continue;
                }
                if (plusStricte(avant, precedent, index)) {
                    deciderUnicite(t, precedent, index);
                    continue;
                }
                if (precedent != null) {
                    automatiques.add("DROP INDEX " + citer(index.nom()));
                }
                automatiques.add(SchemaSql.index(t, index));
            }
            for (Schema.Index index : avant.index()) {
                if (apres.index().stream().noneMatch(i -> i.nom().equals(index.nom())) && !colonnesRetirees.contains(index.colonne())) {
                    automatiques.add("DROP INDEX " + citer(index.nom()));
                }
            }
        }

        /**
         * Un index unique qui peut être refusé par les lignes existantes : posé sur une colonne qui existait déjà
         * (attribut devenu unique), ou qui remplace un index unique plus lâche (filtre des vivants retiré). Un
         * index unique sur une colonne nouvelle (vide), ou qui ne fait que restreindre un index unique sans
         * filtre aux vivants, ne peut rien refuser.
         */
        private static boolean plusStricte(Schema.Table avant, Schema.Index precedent, Schema.Index index) {
            if (!index.unique() || avant.colonne(index.colonne()) == null) {
                return false;
            }
            return precedent == null || !precedent.unique() || !precedent.condition().isEmpty();
        }

        /**
         * Unicité posée sur une colonne qui a déjà des valeurs (docs/cibles/spring-react.md, « Migrations ») : à
         * décider, comme un code retiré, car l'index est refusé dès que deux enregistrements portent la même
         * valeur. L'instruction proposée commence par une garde qui arrête la migration (Flyway l'annule entière)
         * avec un message qui dit quels doublons chercher, plutôt qu'une erreur brute de PostgreSQL.
         */
        private void deciderUnicite(String table, Schema.Index precedent, Schema.Index index) {
            String t = citer(table);
            String c = citer(index.colonne());
            String requete = "SELECT " + c + ", count(*) FROM " + t + " WHERE " + c + " IS NOT NULL" + (index.condition().isEmpty() ? "" : " AND " + index.condition())
                    + " GROUP BY " + c + " HAVING count(*) > 1";
            String message = "Unicité de « " + table + "." + index.colonne() + " » : des enregistrements existants ont la même valeur ; corrigez les doublons ("
                    + requete + ") puis redémarrez.";
            List<String> instructions = new ArrayList<>();
            if (precedent != null) {
                // IF EXISTS : un index partiel (WHERE NOT _supprime) part avec la colonne quand la décision de la
                // suppression logique la supprime ; il reste si elle est gardée. Les deux lectures s'appliquent.
                instructions.add("DROP INDEX IF EXISTS " + citer(precedent.nom()));
            }
            instructions.add(Decisions.garde("EXISTS (" + requete + ")", message));
            instructions.add(SchemaSql.index(table, index));
            // La suppression logique tranchée emporte l'index qui ne valait que pour les vivants.
            boolean desVivants = precedent != null && precedent.unique() && reponses.suppressions().containsKey(table);
            if (desVivants || reponses.uniques().contains(Decisions.cle(table, index.colonne()))) {
                prises.add("« " + table + "." + index.colonne() + " » est unique ; un doublon restant arrête la mise à jour");
                poseesApres.addAll(instructions);
                return;
            }
            decider("« " + table + "." + index.colonne() + " » devient unique (refusé si des enregistrements existants portent la même valeur) : "
                    + "corriger d'abord les doublons, puis décommenter " + (precedent == null ? "" : "le retrait de l'index remplacé, ")
                    + "la garde et l'index (l'application refuse de démarrer d'ici là)",
                    String.join(";\n-- ", instructions), "doublons : " + requete);
        }

        /**
         * Instruction de structure proposée après une écriture ({@code DELETE}, {@code UPDATE}) dans la même
         * transaction : les clés étrangères sont vérifiées en fin de transaction ({@code DEFERRABLE INITIALLY
         * DEFERRED}), et PostgreSQL refuse un {@code ALTER TABLE} tant que des vérifications sont en attente sur la
         * table (« pending trigger events »). On les fait jouer avant, puis on rétablit le report.
         */
        private static String apresUneEcriture(String instruction) {
            return "SET CONSTRAINTS ALL IMMEDIATE;\n-- " + instruction + ";\n-- SET CONSTRAINTS ALL DEFERRED";
        }

        private void comparerCles(Schema.Table avant, Schema.Table apres) {
            String t = citer(apres.nom());
            for (Schema.CleEtrangere cle : apres.clesEtrangeres()) {
                Schema.CleEtrangere precedente = avant.clesEtrangeres().stream().filter(c -> c.nom().equals(cle.nom())).findFirst().orElse(null);
                if (precedente == null) {
                    clesAjoutees.add(SchemaSql.cleEtrangere(apres.nom(), cle));
                } else if (!precedente.equals(cle)) {
                    decider("la relation « " + apres.nom() + "." + cle.colonne() + " » désigne maintenant « " + cle.cible() + " » (avant : « "
                            + precedente.cible() + " ») : les valeurs existantes sont à reprendre",
                            "ALTER TABLE " + t + " DROP CONSTRAINT " + citer(cle.nom()) + ";\n-- " + SchemaSql.cleEtrangere(apres.nom(), cle), null);
                }
            }
            // Clés étrangères retirées, y compris celles d'une colonne qui n'est plus dans le modèle (gardée, avec ses valeurs).
            for (Schema.CleEtrangere cle : avant.clesEtrangeres()) {
                if (apres.clesEtrangeres().stream().noneMatch(c -> c.nom().equals(cle.nom()))) {
                    automatiques.add("ALTER TABLE " + t + " DROP CONSTRAINT " + citer(cle.nom()));
                }
            }
        }

        /** Nouvelle table qui a les mêmes colonnes qu'une table retirée : renommage probable d'une entité. */
        private String remplacante(Schema.Table retiree) {
            Set<String> colonnes = new HashSet<>(retiree.colonnes().stream().map(c -> c.nom() + ":" + c.type()).toList());
            return nouveau.tables().values().stream()
                    .filter(t -> !ancien.tables().containsKey(t.nom()))
                    .filter(t -> new HashSet<>(t.colonnes().stream().map(c -> c.nom() + ":" + c.type()).toList()).equals(colonnes))
                    .map(Schema.Table::nom).findFirst().orElse(null);
        }

        /** Une décision : sa raison (en clair) et l'instruction proposée, en commentaire. */
        private void decider(String raison, String proposition, String variante) {
            decisions.add(raison);
            commentaires.add("");
            commentaires.add("-- À DÉCIDER : " + raison + ".");
            commentaires.add("-- " + proposition + ";");
            if (variante != null) {
                commentaires.add("-- " + variante + ";");
            }
        }
    }
}
