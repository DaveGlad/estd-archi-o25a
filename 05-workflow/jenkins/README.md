# Intégration continue

**Responsable** : R3, avec R4 sur le pipeline du site vitrine.

## La contrainte la plus structurante

Point 5 de l'expression de besoin : « La configuration du workflow devra être modifiable
par les développeurs sans qu'ils aient accès au CI en passant par exemple via les
jenkinsfiles. »

Conséquence directe : **le `Jenkinsfile` vit dans le dépôt du projet, pas dans Jenkins.**
Un développeur modifie son pipeline par une merge request, relue comme n'importe quel
autre code, et personne n'a besoin d'un compte sur le serveur d'intégration pour cela.
L'administration de Jenkins reste à l'équipe plateforme décrite au CST partie C.3.

## Les trois pipelines

Le point 7 impose que le workflow s'adapte à tous les projets de l'agence. Trois formes de
projet, trois pipelines, et c'est ce qui **prouve** la généricité au lieu de l'affirmer.

| Projet | Dépôt | Où vit son `Jenkinsfile` | État |
|---|---|---|---|
| Site administrable (le client Thé Tip Top) | GitHub `DaveGlad/estd-archi-o25a` | `06-app/theetiptop-contest/Jenkinsfile` | `main` et `develop` au vert |
| Site vitrine HTML/CSS | Gitea `furious-ducks/demo-site-vitrine` | à la racine du dépôt | `main` et `develop` au vert |
| Application mobile hybride | Gitea `furious-ducks/demo-app-mobile` | à la racine du dépôt | `main` au vert, `develop` en jaune assumé |

Le code source des deux projets de démonstration est dans `05-workflow/demos/`, et chacun
est poussé à la racine de son propre dépôt Gitea. Le `Jenkinsfile` du client est à la racine
de son monorepo, exactement là où la contrainte n° 5 demande qu'il soit : dans le dépôt du
projet, modifiable par une demande de fusion, sans compte sur le serveur d'intégration.

Le jaune de l'application mobile est voulu. Quatre de ses étapes demandent un keystore
Android, une machine macOS, de la virtualisation matérielle et des comptes de store, que
l'agence n'a pas sur cette infrastructure. Chacune est écrite en entier, gardée par une
vérification de ce qui lui manque, et dit laquelle. Les supprimer aurait donné un vert qui
ne prouve rien ; les remplacer par une commande qui passe toujours aurait été un mensonge
répété à chaque build. Le détail est dans le README du projet.

### Ce que chaque forme impose de différent

| | Vitrine | Site administrable | Mobile |
|---|---|---|---|
| Optimisation des assets | **Tout le build** : minification HTML/CSS/JS, AVIF/WebP, pré-compression | Faite par Next.js et webpack pendant le build | Bundle Metro |
| Tests | Validation HTML, liens morts, budget de poids bloquant | Unitaires, intégration (vraie base), fonctionnels sur l'environnement déployé | Unitaires, puis parcours sur émulateur |
| Artefact | Image Nginx | Trois images Docker | **`.aab` / `.ipa` signés**, pas une image |
| Déploiement | Automatique en dev, validé en prod | Automatique en dev et préprod, validé en prod | **Pas de déploiement** : mise à jour OTA, puis piste de test |

La troisième colonne est celle qui casse les hypothèses confortables des deux autres, et le
dire vaut mieux que de prétendre qu'elle rentre dans le même moule :

- l'artefact n'est pas une image Docker, donc « stocker les images construites »
  (exigence 4c) devient « archiver et versionner les binaires signés », et le registry n'y
  joue aucun rôle ;
- on n'« déploie » pas une application, on l'**installe** ;
- **iOS ne peut pas se construire dans un conteneur Linux.** La chaîne d'outils d'Apple
  exige macOS. La réponse honnête est un agent macOS ; sans lui, l'étape est marquée
  *UNSTABLE* avec un message, et non silencieusement verte. Un pipeline qui annonce un
  succès pour quelque chose qu'il n'a pas fait est pire que celui qui admet le manque.

## Les sept responsabilités du point 4

| # | Exigence | Où elle est traitée |
|---|---|---|
| a | Optimisation des assets | Étape `Optimise assets` (vitrine) ; intégrée au build Next.js et webpack (client) |
| b | Déploiement automatique en dev | `Deploy to dev`, sur merge dans `develop` |
| c | Stockage des images construites | `Push to registry`, registry auto-hébergé |
| d | Déploiement automatique en préproduction | `Deploy to preprod`, sur merge dans `release/*` |
| e | Déploiement en production | `Approve production` puis `Deploy to production`, sur tag |
| f | Tests unitaires et fonctionnels | `Quality gates`, `Integration tests`, `Functional tests on dev` |
| g | Envoi et stockage des rapports | Bloc `post`, `junit` + `archiveArtifacts` + `publishHTML` |

### Pourquoi la production n'est pas entièrement automatique

Le sujet laisse le niveau d'automatisation à notre appréciation, et voici la ligne tracée :
**tout est automatique jusqu'à la production, la franchir est une décision que quelqu'un
signe.**

La raison est métier, pas technique. Le jeu dure trente jours sur des codes **déjà imprimés
sur des tickets dans la poche des clients**. Un déploiement défaillant ne se rattrape pas
par un correctif : les codes sont dehors, et un joueur dont le code a été consommé à tort
ne peut pas recommencer.

## Jenkins est configuré par code, pas à la souris

`casc/jenkins.yaml` est lu au démarrage par le greffon Configuration as Code. Tout ce dont
Jenkins a besoin pour être opérationnel y est, dans le dépôt, relu en merge request, et
rien n'est cliqué dans l'interface.

C'est ce qui rend la CI reproductible. **Un Jenkins configuré à la main est un flocon de
neige** : il ne se reconstruit pas après une panne de disque, son historique n'existe que
dans la mémoire de quelqu'un, et la personne qui l'a monté devient la seule à pouvoir le
modifier. C'est le dysfonctionnement n° 1 de l'état des lieux, appliqué à l'outil censé le
corriger.

Trois décisions qui s'y lisent :

| Réglage | Pourquoi |
|---|---|
| `numExecutors: 0` sur le contrôleur | Le contrôleur détient les identifiants et le socket Docker. Y exécuter du code de projet, c'est permettre à n'importe quel `Jenkinsfile` de lire tous les secrets |
| Autorisation par matrice | Les développeurs lisent et relancent des builds ; ils ne reconfigurent pas le serveur. C'est exactement la séparation que demande l'exigence n° 5 |
| Jobs **multibranches** | GitFlow crée et supprime des branches en permanence. Une liste de jobs tenue à la main dérive en un sprint, et la branche qui manque est toujours celle qui comptait |

`plugins.txt` épingle les versions. Un greffon qui bouge sous le contrôleur change le
comportement de tous les pipelines sans que rien ne change dans ce dépôt, et une mise à
jour doit être une merge request, comme le reste. La liste ne contient que ce que les
trois `Jenkinsfile` utilisent réellement : un contrôleur à quatre-vingts greffons est un
contrôleur dont chaque montée de version casse quelque chose.

**Aucun secret dans `casc/jenkins.yaml`.** Le mot de passe administrateur est injecté par
variable d'environnement : ce fichier est dans le dépôt, donc dans tous ses clones.

## Les agents

| Label | Image | Pour |
|---|---|---|
| `docker` | Hôte avec le socket Docker | Build d'images, scan, déploiement |
| *(par stage)* | `node:24-alpine` | Installation, lint, types, tests unitaires |
| *(par stage)* | `mcr.microsoft.com/playwright:v1.65.0-noble` | Tests fonctionnels |
| `macos` | Agent physique | Build iOS **uniquement** |

Aucun `agent` global dans les pipelines : une étape qui ne fait que du `docker` n'a pas à
transporter 400 Mo de chaîne d'outils Node, et le socket Docker n'est monté que là où il
sert réellement.

### Caches persistants

| Volume | Contenu | Pourquoi |
|---|---|---|
| `nx-cache` | Cache de build Nx | Tâche W18. Auto-hébergé : un cache distribué en SaaS violerait l'exigence n° 6 |
| `npm-cache` | Paquets npm | Sinon chaque build retélécharge tout l'arbre de dépendances |
| `gradle-cache` | Dépendances Android | Un build Android à froid dépasse 20 minutes |
| `trivy-cache` | Base de vulnérabilités | Téléchargée une fois par jour plutôt qu'à chaque image |

Ce n'est pas qu'une question de vitesse : la bande passante économisée est de l'énergie
non consommée, à chaque build, ce qui relève de la démarche RSE que le sujet demande de
prendre en compte.

## Les identifiants attendus dans Jenkins

Aucun secret n'est dans les dépôts. Chaque pipeline les demande par identifiant :

| Identifiant | Type | Utilisé par |
|---|---|---|
| `registry-credentials` | utilisateur / mot de passe | Les trois pipelines |
| `android-keystore` | fichier | Mobile |
| `android-keystore-password` | texte secret | Mobile |
| `android-key-alias` | texte secret | Mobile |
| `ios-certificate` | fichier | Mobile |
| `ios-certificate-password` | texte secret | Mobile |
| `ios-provisioning-profile` | fichier | Mobile |
| `expo-token` | texte secret | Mobile |
| `google-play-service-account` | fichier | Mobile |

Le keystore Android est effacé du plan de travail immédiatement après signature, succès ou
échec : un keystore laissé là est lu par le job suivant qui atterrit sur cet agent, et
permet de publier une application qui se fait passer pour celle du client.

## Le shallow clone, et pourquoi il est désactivé

`skipDefaultCheckout(true)` puis un checkout explicite avec `shallow: false`. Jenkins clone
en profondeur 1 par défaut, et `nx affected` a besoin de la base de comparaison : sans
l'historique, il ne trouve pas le point de divergence et **reconstruit tout**, en silence.
Le pipeline reste vert, simplement trois fois plus lent, ce qui est la pire forme de
régression, personne ne la cherche. C'est la tâche W19 du backlog.
