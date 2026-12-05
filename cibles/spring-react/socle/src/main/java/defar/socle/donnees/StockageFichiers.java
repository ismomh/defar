package defar.socle.donnees;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.file.AtomicMoveNotSupportedException;
import java.nio.file.Files;
import java.nio.file.NoSuchFileException;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;

/**
 * Où vit le contenu des fichiers déposés. Leur description (nom, type, taille, déposant) est toujours
 * dans la table {@code defar_fichier} ; le contenu y est aussi ({@link #enBase}) ou dans un dossier
 * ({@link #surDisque}), partagé par toutes les instances.
 */
public interface StockageFichiers {

    /** Taille maximale d'un fichier déposé, en octets. */
    long tailleMaximale();

    /** Range le contenu d'un fichier ; rend ce qu'il faut écrire dans la colonne {@code contenu} (ou {@code null}). */
    byte[] ranger(String id, byte[] contenu);

    /** Contenu d'un fichier, d'après ce que la colonne {@code contenu} a gardé. */
    byte[] lire(String id, byte[] colonne);

    /** Contenu dans la base (colonne {@code bytea}) : rien d'autre à sauvegarder que la base. */
    static StockageFichiers enBase(long tailleMaximale) {
        return new StockageFichiers() {
            @Override
            public long tailleMaximale() {
                return tailleMaximale;
            }

            @Override
            public byte[] ranger(String id, byte[] contenu) {
                return contenu;
            }

            @Override
            public byte[] lire(String id, byte[] colonne) {
                return colonne;
            }
        };
    }

    /**
     * Contenu dans un dossier : {@code <dossier>/<deux premiers caractères de l'identifiant>/<identifiant>}.
     * Le fichier est écrit à côté puis déplacé : un lecteur ne voit jamais un contenu partiel. Un dépôt
     * dont la transaction échoue laisse un fichier orphelin, sans effet sur l'application.
     */
    static StockageFichiers surDisque(Path dossier, long tailleMaximale) {
        return new StockageFichiers() {
            @Override
            public long tailleMaximale() {
                return tailleMaximale;
            }

            @Override
            public byte[] ranger(String id, byte[] contenu) {
                Path cible = emplacement(id);
                try {
                    Files.createDirectories(cible.getParent());
                    Path provisoire = Files.createTempFile(cible.getParent(), id, ".depot");
                    Files.write(provisoire, contenu);
                    try {
                        Files.move(provisoire, cible, StandardCopyOption.ATOMIC_MOVE);
                    } catch (AtomicMoveNotSupportedException e) {
                        Files.move(provisoire, cible, StandardCopyOption.REPLACE_EXISTING);
                    }
                } catch (IOException e) {
                    throw new UncheckedIOException("fichier « " + id + " » : écriture impossible dans " + dossier, e);
                }
                return null;
            }

            @Override
            public byte[] lire(String id, byte[] colonne) {
                if (colonne != null) {
                    return colonne; // déposé quand le stockage était en base
                }
                try {
                    return Files.readAllBytes(emplacement(id));
                } catch (NoSuchFileException e) {
                    throw new IllegalStateException("fichier « " + id + " » : contenu absent de " + dossier, e);
                } catch (IOException e) {
                    throw new UncheckedIOException("fichier « " + id + " » : lecture impossible dans " + dossier, e);
                }
            }

            private Path emplacement(String id) {
                // L'identifiant est un UUID engendré par le socle : il ne peut pas sortir du dossier.
                return dossier.resolve(id.substring(0, 2)).resolve(id);
            }
        };
    }
}
