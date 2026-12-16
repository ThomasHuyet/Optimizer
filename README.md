# Optimizer

PWA d'aide à la complétion d'objectifs personnels (« How to X »), courts comme longs.

## Stack

| Brique | Choix | Rôle |
| --- | --- | --- |
| Interface | React 19 + TypeScript | Écrans de l'app |
| Build | Vite 8 | Serveur de dev, compilation en fichiers statiques |
| PWA | vite-plugin-pwa | Manifest et service worker : installable, hors ligne |
| Style | Tailwind CSS 4 | Classes utilitaires dans le JSX |
| Schémas | Zod 4 | Validation des templates et des données, types TypeScript |
| Base locale | Dexie 4 (IndexedDB) | Objectifs, étapes et journal stockés sur l'appareil |
| Routeur | React Router 8 | Une URL par écran |
| Tests | Vitest | Tests unitaires |
| CI | GitHub Actions | Types, lint, tests, templates, build à chaque PR |
| Hébergement | Vercel | Production + URL de preview par PR |

## Commandes

```bash
npm install                 # installer les dépendances (une fois)
npm run dev                 # lancer l'app en local (http://localhost:5173)
npm test                    # tests
npm run validate:templates  # valider templates/*.json
npm run schema:export       # régénérer templates/template.schema.json après un changement de schéma
npm run build               # compiler dans dist/
```

## Organisation

```
templates/            9 templates V1 (un fichier JSON par template) + JSON Schema
src/catalog/schema.ts schémas Zod du catalogue (forme des données)
src/catalog/rules.ts  règles croisées (ids, dépendances, paramètres…)
src/catalog/catalog.ts chargement et validation des templates dans l'app
src/tracking/         suivi : schémas, base Dexie, lancement (buildGoal), dates prévues, moteur du suivi (progress), actions, sauvegarde
src/pages/            écrans (catalogue, lancement, mes objectifs, objectif et cartes d’étape, sauvegarde)
src/lib/days.ts       calculs de jours (format AAAA-MM-JJ)
scripts/              validation des templates (CI) et export du JSON Schema
tests/                tests Vitest
```

## Écrire un template

Chaque fichier commence par `"$schema": "./template.schema.json"` : VS Code propose alors les champs et souligne les erreurs pendant la saisie. L'`id` doit être égal au nom du fichier. `npm run validate:templates` vérifie le reste.
