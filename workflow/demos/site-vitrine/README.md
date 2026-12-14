# demo-site-vitrine

Site vitrine de Furious Ducks. Deuxième des trois formes de projet que le workflow de
l'agence doit servir, exigence n° 7 de l'expression de besoin.

Ce dépôt existe pour une raison précise : un workflow qui n'a jamais fait tourner qu'un
monorepo Nx ne prouve rien sur les autres clients de l'agence. Trois pages de HTML et de
CSS n'ont ni compilateur, ni migrations, ni base de données, et tout ce que le pipeline du
client tient pour acquis est absent ici.

## Ce que fait le pipeline

| Étape | Ce qu'elle vérifie | Pourquoi elle est ici |
|---|---|---|
| Build and optimise | Minification, AVIF et WebP, pré-compression | Sur ce projet, c'est **tout** le build, pas un effet de bord d'un framework |
| HTML | Balises et règles d'accessibilité | Aucun compilateur ne rattrapera une balise mal fermée |
| Links | Liens morts | Un site vitrine est surtout des liens |
| Weight budget | 120 ko transférés par page, assertion bloquante | Le seul levier de performance d'un site statique |
| Build image | Nginx et les fichiers, rien d'autre | Pas de runtime, donc rien à corriger chaque mois |
| Scan image | Trivy, HIGH et CRITICAL bloquants | Exigence n° 4d |
| Deploy to dev | Bascule après sonde de santé | L'ancien conteneur reste tant que le nouveau n'est pas sain |
| Smoke test on dev | Quatre assertions sur le conteneur servi | « Les fichiers sont construits » n'est pas « le site répond » |

Les étapes absentes le sont volontairement. Il n'y a ni tests d'intégration, ni préproduction,
ni migrations : ce projet n'a pas de base de données et pas de recette fonctionnelle. Une
étape vide qui passe toujours est un mensonge répété à chaque build.

## Le budget de poids

C'est la décision la plus structurante du projet, et la seule mesurée.

```
ok  contact.html               4.6 ko   4 % du budget
ok  index.html                19.1 ko  16 % du budget
ok  mentions-legales.html      5.0 ko   4 % du budget
```

Le chiffre est ce qu'un **visiteur télécharge** pour une page froide : le HTML en brotli,
la feuille de style et le script en brotli, et pour chaque `<picture>` la branche AVIF
seule, puisque c'est celle que le navigateur prend. La première version du rapport
comparait `dist` à `src` et annonçait un gain de moins 7,8 %, parce que `dist` contient
trois encodages de chaque image et deux copies compressées de chaque fichier texte. Le
script de rapport et la porte du pipeline lisent désormais le même nombre.

Aucune police web n'est chargée : la pile système est utilisée telle quelle. C'est la plus
grosse décision de poids du projet, et elle supprime aussi le décalage de mise en page
pendant le chargement d'une police.

## Travailler dessus

```bash
npm ci
npm run build            # src vers dist, avec le rapport de poids
npm run budget           # la porte, sortie 1 si une page depasse
npm run validate:html    # balises et accessibilite
npm run validate:links   # liens morts
```

`npm run build` fait localement, octet pour octet, ce que fait le pipeline. C'est
volontaire : une construction que seule la CI sait reproduire est une construction que
personne ne peut corriger.

## Déployer à la main

```bash
./scripts/deploy.sh dev 9f2c1ab4de77
```

Mêmes arguments que depuis Jenkins. Le script démarre le nouveau conteneur, attend sa
sonde de santé, et ne libère le port qu'ensuite ; si la sonde échoue, l'ancien reste en
place et le script sort en erreur.
