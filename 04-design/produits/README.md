# Photographies produit

Sources livrées par Celia le 22 novembre 2026, par courriel, sujet « Images logo &
lots_Page_Accueil ». Les fichiers sont ici dans leur état d'origine, entre 429 Ko et
2,4 Mo. **Rien d'ici n'est servi au navigateur** : les dérivés web sont produits par
`06-app/theetiptop-contest/tools/build-images.mjs` et écrits dans le dossier public de
l'application.

## Ce qui est utilisable

| Fichier | Contenu | Usage |
|---|---|---|
| `coffret-decouverte-cinq-thes.jpg` | Collection Découverte, le coffret et ses cinq thés | **En ligne**, section « Les lots à gagner » de l'accueil |
| `boite-sveltae-minceur.jpg` | Boîte SVELTAÉ, thé vert sencha maté guarana, certifié AB | Correspond au lot « thé détox », 20 % des codes |
| `coffret-noel-recettes.jpg` | Coffret « Les Recettes de Noël » et deux boîtes | Ne correspond à aucun lot du concours, visuel d'ambiance |

## Ce qui est bloqué, et pourquoi

Deux fichiers portent **la marque déposée d'un concurrent**, visible à l'œil nu. Ce sont
des photographies retouchées dont la marque d'origine n'a pas été entièrement effacée.

| Fichier | Marque visible |
|---|---|
| `coffret-foret-six-boites.jpg` | **TEA SHOP**, en haut du coffret pentagonal |
| `coffret-prestige-cinq-boites.jpg` | **PALAIS DES THÉS**, sur les couvercles des cinq boîtes |

Les publier mettrait la marque d'un concurrent sur les pages du client, en production.
Elles restent ici, non converties et non référencées, tant que des versions propres ne
sont pas fournies.

## Ce qui manque

Deux des cinq lots n'ont aucun visuel :

- **l'infuseur à thé**, qui est attribué à 60 % des codes, soit trois cent mille gagnants,
  donc de très loin le lot que les visiteurs verront le plus ;
- **la boîte de thé signature**, 10 % des codes.

Illustrer deux cartes sur cinq donnerait une grille incohérente. La page des lots reste
donc sans photographies jusqu'à ce que les cinq existent.

## Les deux logos

`logo-propose-fond-clair.png` et `logo-propose-fond-fonce.png` proposent une identité
**différente** de celle du site : une tasse ornementée dorée surmontée d'une feuille, avec
« Thé Tip Top » en script, là où le site utilise une feuille blanche inscrite dans un
disque vert.

Ils ne sont pas intégrés, pour trois raisons :

1. **Format portrait**, 686 × 947 et 626 × 932, inutilisable dans un en-tête de 72 px de
   haut sans une déclinaison horizontale.
2. **Raster et non vectoriel** : flou sur un écran à deux pixels par point, impossible à
   recolorer, et aucune version monochrome pour un tampon ou une gravure.
3. La **partie G du cahier des charges** documente la recherche de logo, justifie la
   famille retenue, et fixe la construction géométrique, la zone de protection et la
   taille minimale. Changer le logo sans réécrire cette partie laisserait le dossier
   décrire un logo qui n'est pas utilisé.

C'est une décision d'équipe, pas une tâche d'intégration.
