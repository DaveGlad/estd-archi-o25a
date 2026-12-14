# Thé Tip Top, jeu-concours et workflow CI/CD

> Agence **Furious Ducks** (workflow CI/CD) et client **Thé Tip Top** (site jeu-concours).
> Projet de fin d'études, DSP5 Expert en Stratégie et Transformation Digitale.
> ESTD ARCHI 15M, groupe 3.

**Projet étudiant fictif.** La société Thé Tip Top et l'agence Furious Ducks sont des
supports de formation. Aucun achat, aucune réservation et aucune participation réelle ne
sont possibles.

## En ligne

| | Adresse |
|---|---|
| Site public | <https://dsp5-archi-o25a-15m-g3.fr> |
| API et documentation | <https://api.dsp5-archi-o25a-15m-g3.fr/docs> |
| Back-office | <https://admin.dsp5-archi-o25a-15m-g3.fr> |
| Jenkins | <https://jenkins.wk-archi-o25a-15m-g3.fr> |
| Gitea | <https://git.wk-archi-o25a-15m-g3.fr> |
| Grafana | <https://grafana.wk-archi-o25a-15m-g3.fr> |
| Registry | <https://registry.wk-archi-o25a-15m-g3.fr> |
| Prometheus | <https://prometheus.wk-archi-o25a-15m-g3.fr> |
| Tableau Traefik | <https://proxy.wk-archi-o25a-15m-g3.fr> |

Un sous-domaine par outil, chacun avec son certificat Let's Encrypt. `thétiptop.fr`, le nom
commercial, redirige vers le site.

## Ce que contient ce dépôt

```
workflow/   Le workflow CI/CD : composes Docker, Jenkins en configuration as code,
            supervision Prometheus/Grafana/Loki, sauvegardes, et les pipelines de
            démonstration des deux autres formes de projet
app/        Le site : API NestJS, site public et back-office Next.js, Prisma, et les
            quatre suites de tests
```

Les deux dossiers (cahier des charges, cahier des spécifications techniques), les maquettes
et les livrables datés **ne sont pas dans ce dépôt**. Ils vivent dans les outils où ils sont
produits et rendus. L'historique Git d'avant décembre 2026 les contient toujours.

## Démarrer en local

```bash
cd app/theetiptop-contest
npm ci
docker compose -f ../../workflow/docker/compose.dev.yml up -d   # postgres + redis
npm run db:deploy && npm run db:seed && npm run codes:generate
npx nx run-many -t serve
```

## Les tests

```bash
npm run test               # unitaires
npm run test:integration   # contre une base peuplée
npm run test:e2e           # fonctionnels, 3 navigateurs, serveurs démarrés par la suite
npm run test:perf          # charge, k6
```

Les rapports sortent au format JUnit dans `reports/junit/` et remontent dans l'onglet
**Tests** de chaque build Jenkins.

## Le déploiement

La branche déclenche le déploiement, jamais un bouton.

| Événement | Environnement | Validation |
|---|---|---|
| Fusion dans `develop` | développement | automatique |
| Fusion dans `release/*` | préproduction | automatique, puis seed et chauffe |
| Étiquette `v*` sur `main` | production | validation humaine dans Jenkins |

Le pipeline construit l'image une fois, la pousse dans le registry, et `deploy.sh` la tire
depuis le registry. Il ne reconstruit jamais sur la cible : une image reconstruite sur le
serveur n'est pas l'artefact testé.

En cas d'échec, le script revient aux images précédentes. Il ne revient jamais sur le schéma
de base de données. Une migration inversée sur des données vivantes transforme une panne en
perte de données, et un retour de schéma est une restauration de sauvegarde, donc une
décision humaine.

Procédure complète : `workflow/MISE-EN-LIGNE.md`.

## Branches

GitFlow. `main` pour la production, `develop` pour l'intégration, puis `feature/*`,
`release/*` et `hotfix/*`.
