package defar.socle.migrations;

import static defar.socle.donnees.Nommage.citer;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Objects;
import java.util.Set;

import defar.socle.donnees.Nommage;
import defar.socle.donnees.Schema;
import defar.socle.donnees.SchemaSql;

/**
 * Migration Flyway d'une version du modèle à la suivante, écrite par comparaison des deux schémas.
 *
 * <p>Ce qui ne peut pas perdre de données est écrit tel quel : tables, colonnes, index et clés
 * étrangères ajoutés, codes d'énumération ajoutés, contraintes relâchées (index ou clé étrangère
 * retirés, unicité changée). Ce qui demande une décision humaine est écrit <b>en commentaire</b>,
 * précédé de « À DÉCIDER » : table ou colonne retirée (renommage possible), type changé, codes retirés,
 * relation qui désigne une autre entité, collation changée. Tant qu'une décision manque, la base ne
 * correspond pas au modèle, et l'application refuse de démarrer ({@link VerificationDeLaBase}).
 *
 * @param sql         texte de la migration ; vide si les deux schémas sont identiques
 * @param automatiques nombre d'instructions écrites telles quelles
 * @param aDecider    décisions laissées en commentaire, une ligne chacune
 */
public record Migration(String sql, int automatiques, List<String> aDecider) {

    /** Vrai si les deux versions donnent le même schéma. */
    public boolean vide() {
        return automatiques == 0 && aDecider.isEmpty();
    }

    /** Migration initiale : le schéma complet, dans une base vide. */
    public static Migration initiale(Schema schema, String entete) {
        List<String> instructions = SchemaSql.instructions(schema);
        return new Migration(entete(entete) + SchemaSql.script(instructions), instructions.size(), List.of());
    }

    /** Migration qui mène une base au schéma {@code nouveau} depuis le schéma {@code ancien}. */
    public static Migration suivante(Schema ancien, Schema nouveau, String entete) {
        Comparaison comparaison = new Comparaison(ancien, nouveau);
        comparaison.comparer();
        if (comparaison.automatiques.isEmpty() && comparaison.decisions.isEmpty()) {
            return new Migration("", 0, List.of());
        }
        StringBuilder sql = new StringBuilder(entete(entete));
        if (!comparaison.decisions.isEmpty()) {
            sql.append("--\n-- ").append(comparaison.decisions.size()).append(" décision(s) à prendre : les instructions « À DÉCIDER » sont en commentaire.\n")
                    .append("-- Décommentez celles qui conviennent (ou écrivez la reprise des données), puis redémarrez :\n")
                    .append("-- l'application refuse de démarrer tant que la base ne correspond pas au modèle.\n");
        }
        sql.append('\n').append(SchemaSql.script(comparaison.automatiques));
        comparaison.commentaires.forEach(ligne -> sql.append(ligne).append('\n'));
        return new Migration(sql.toString(), comparaison.automatiques.size(), List.copyOf(comparaison.decisions));
    }

    private static String entete(String entete) {
        StringBuilder sql = new StringBuilder();
        entete.lines().forEach(ligne -> sql.append("-- ").append(ligne).append('\n'));
        return sql.toString();
    }

    /** Comparaison de deux schémas, table par table. */
    private static final class Comparaison {

        private final Schema ancien;
        private final Schema nouveau;
        private final List<String> automatiques = new ArrayList<>();
        private final List<String> clesAjoutees = new ArrayList<>();
        private final List<String> commentaires = new ArrayList<>();
        private final List<String> decisions = new ArrayList<>();

        Comparaison(Schema ancien, Schema nouveau) {
            this.ancien = ancien;
            this.nouveau = nouveau;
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
                    String remplacante = remplacante(table);
                    decider("la table « " + table.nom() + " » n'est plus dans le modèle" + (remplacante == null ? ""
                            : " ; si « " + remplacante + " » la remplace (renommage), supprimer plutôt la nouvelle table vide et renommer l'ancienne"),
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
                if (!precedente.type().equals(colonne.type())) {
                    decider("le type de « " + apres.nom() + "." + colonne.nom() + " » passe de " + precedente.type() + " à " + colonne.type()
                            + " : conversion des valeurs existantes à écrire",
                            "ALTER TABLE " + t + " ALTER COLUMN " + citer(colonne.nom()) + " TYPE " + colonne.type() + " USING "
                                    + citer(colonne.nom()) + "::" + colonne.type(), null);
                }
                if (precedente.nonNul() != colonne.nonNul() || !Objects.equals(precedente.defaut(), colonne.defaut())) {
                    decider("la colonne « " + apres.nom() + "." + colonne.nom() + " » change d'obligation ou de valeur par défaut",
                            "ALTER TABLE " + t + " ALTER COLUMN " + citer(colonne.nom()) + (colonne.nonNul() ? " SET NOT NULL" : " DROP NOT NULL"), null);
                }
                comparerCodes(apres.nom(), precedente, colonne);
            }
            for (Schema.Colonne colonne : avant.colonnes()) {
                if (apres.colonne(colonne.nom()) == null) {
                    colonnesRetirees.add(colonne.nom());
                    String remplacante = apres.colonnes().stream()
                            .filter(c -> avant.colonne(c.nom()) == null && c.type().equals(colonne.type())).map(Schema.Colonne::nom).findFirst().orElse(null);
                    decider("la colonne « " + apres.nom() + "." + colonne.nom() + " » n'est plus dans le modèle" + (remplacante == null ? ""
                            : " ; si « " + remplacante + " » la remplace (renommage), recopier les valeurs avant de la supprimer"),
                            remplacante == null ? "ALTER TABLE " + t + " DROP COLUMN " + citer(colonne.nom())
                                    : "UPDATE " + t + " SET " + citer(remplacante) + " = " + citer(colonne.nom()) + ";\n-- ALTER TABLE " + t
                                            + " DROP COLUMN " + citer(colonne.nom()),
                            null);
                }
            }
            comparerIndex(avant, apres, colonnesRetirees);
            comparerCles(avant, apres, colonnesRetirees);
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
                decider("les codes permis de « " + table + "." + apres.nom() + " » changent" + (retires.isEmpty() ? " (la colonne devient une énumération)"
                        : " (retirés : " + String.join(", ", retires) + ")") + " : les valeurs existantes sont à reprendre",
                        (avant.codes() == null ? "" : "ALTER TABLE " + t + " DROP CONSTRAINT " + contrainte + ";\n-- ") + "ALTER TABLE " + t
                                + " ADD CONSTRAINT " + contrainte + " " + SchemaSql.verification(apres), null);
            }
        }

        private void comparerIndex(Schema.Table avant, Schema.Table apres, Set<String> colonnesRetirees) {
            String t = apres.nom();
            for (Schema.Index index : apres.index()) {
                Schema.Index precedent = avant.index().stream().filter(i -> i.nom().equals(index.nom())).findFirst().orElse(null);
                if (precedent != null && precedent.equals(index)) {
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

        private void comparerCles(Schema.Table avant, Schema.Table apres, Set<String> colonnesRetirees) {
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
            for (Schema.CleEtrangere cle : avant.clesEtrangeres()) {
                if (apres.clesEtrangeres().stream().noneMatch(c -> c.nom().equals(cle.nom())) && !colonnesRetirees.contains(cle.colonne())) {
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
