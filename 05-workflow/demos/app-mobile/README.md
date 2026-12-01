# demo-app-mobile

Application compagnon du jeu concours Thé Tip Top. Troisième des trois formes de projet que
le workflow de l'agence doit servir, exigence n° 7 de l'expression de besoin.

C'est la forme qui casse les hypothèses confortables des deux autres, et c'est pour cela
qu'elle est au dossier.

## Ce qui est réellement différent

| | Site administrable | Site vitrine | **Cette application** |
|---|---|---|---|
| Artefact | Trois images Docker | Une image Nginx | **Un `.aab` et un `.ipa` signés** |
| Registre | Oui | Oui | **Aucun**, les binaires vont à un store |
| Déploiement | Automatique en dev et préprod | Automatique en dev | **Il n'y en a pas**, une application s'installe |
| Équivalent du dev | `deploy.sh dev` | `deploy.sh dev` | Mise à jour OTA du bundle JavaScript |
| Mise en production | Tag plus approbation | Tag plus approbation | Piste de test interne, puis promotion **manuelle** |
| Tests fonctionnels | Playwright sur l'environnement déployé | Quatre assertions sur le conteneur | Parcours Maestro sur émulateur |

La dernière ligne de production est la plus dure à accepter : une mauvaise version installée
chez des clients ne se révoque pas. C'est pourquoi l'automatisation s'arrête à la piste
interne, et qu'une personne promeut depuis là.

## Ce que le pipeline ne fait pas, et pourquoi il le dit

Quatre étapes ont besoin de choses que l'agence n'a pas sur cette infrastructure :

| Étape | Ce qui manque | Conséquence |
|---|---|---|
| Build Android | Credential `android-keystore` | Pas de bundle signé, et un `.aab` non signé n'est accepté par aucun store |
| Build iOS | Un agent portant le label `macos` | La chaîne Apple ne tourne pas dans un conteneur Linux |
| Parcours sur émulateur | `/dev/kvm` sur l'hôte | Le VPS est lui-même une machine invitée |
| Mise à jour OTA, dépôt store | Comptes Expo et Google Play | Aucun canal de distribution |

Chacune est **écrite en entier** et gardée par une vérification de ce qui lui manque.
Quand l'élément est absent, l'étape passe le build en **UNSTABLE**, en jaune, avec une
phrase qui nomme exactement ce qu'elle attend.

Les supprimer aurait donné un pipeline vert qui ne prouve rien, et les remplacer par un
`echo` qui passe toujours aurait été un mensonge répété à chaque build. Le jour où un
keystore est déposé dans Jenkins, l'étape s'exécute sans qu'une ligne change.

## Ce qui tourne vraiment, à chaque build

```
Install              npm ci
Quality gates        Types, Lint, Unit tests, Secret scan     en parallele
Smoke test           le domaine charge sous le runtime
```

41 tests unitaires, 100 % des lignes du domaine couvertes, seuil bloquant à 90 %.

Les tests portent sur ce qui est pur et coûteux à rater :

- **`code.ts`** : le caractère de contrôle. L'alphabet exclut I, L, O et U, parce qu'une
  caméra confond O avec 0 et I avec 1 en permanence, et les poids alternés du calcul
  distinguent deux caractères voisins intervertis, ce qu'une somme simple ne ferait pas.
- **`gains.ts`** : la répartition déposée chez l'huissier, 60/20/10/6/4. Ce fichier ne
  décide **jamais** de ce qu'un code a gagné ; cette réponse vient du serveur et de lui
  seul. Un client qui calculerait son propre résultat pourrait être amené à afficher
  n'importe quel lot par quiconque sait lire un bundle.
- **`file-attente.ts`** : la file hors ligne, et la raison d'être de l'application. Une
  boutique a des murs épais et une barre de réseau. Une page web y perd le code ; une
  application installée le garde et l'envoie quand le signal revient.

Le rendu n'est pas testé unitairement, volontairement : un moteur React Native simulé ne
prouve rien sur l'une ou l'autre plateforme. Ce qui casse sur mobile, une demande de
permission, un clavier qui couvre un champ, un plantage au démarrage à froid, n'existe que
sur un vrai runtime.

## Travailler dessus

```bash
npm ci
npm run types     # tsc --noEmit
npm run lint      # regles typees, promesses flottantes en erreur
npm test          # 41 tests
npm run test:ci   # avec couverture et rapport JUnit
node scripts/fumee.ts
```

Le test de fumée vérifie ce que les tests unitaires ne peuvent pas : que les modules se
chargent comme **l'application** les charge, avec le runtime qui efface les types, et non
comme le fait le lanceur de tests avec une transformation au milieu. La différence n'est
pas théorique : une propriété de paramètre de constructeur passait tous les tests et
refusait de se charger sous le bundler. C'est exactement le défaut que cette étape a
attrapé la première fois qu'elle a tourné.
