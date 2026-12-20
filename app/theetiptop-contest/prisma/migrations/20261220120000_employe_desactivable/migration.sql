-- Désactivation d'un compte employé, sans jamais le supprimer.
--
-- Additive et nullable : aucune valeur par défaut à écrire, aucun verrou long sur la
-- table, et les lignes existantes restent valides telles quelles. Une migration qui se
-- rejoue sur une base de production vivante doit avoir exactement cette forme.
--
-- La suppression n'est pas une option : chaque `PrizeRedemption` porte `issuedById` vers
-- l'employé qui a remis le lot, et l'`AuditLog` en fait autant.
ALTER TABLE "User" ADD COLUMN "disabledAt" TIMESTAMP(3);
