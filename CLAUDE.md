# Consignes pour Claude

Projet Optimizer de Thomas, suivi par l'agent Jarvis. Méthode, rôles et règles de merge : vault `ThomasHuyet/One-Piece`, notes `Agents/Methode_commune.md` et `Agents/Jarvis/Jarvis.md`. Fiche, décisions et idées du projet : `Agents/Jarvis/Projets/Optimizer/`.

- Thomas est product owner et ne code pas : PR expliquées pour un non-développeur, section « Ce qui change pour toi » en tête.
- Pas de code sans spec validée ; une PR par fonctionnalité ; écarts à la spec listés dans la PR.
- Français partout (docs, commits, UI, commentaires) ; identifiants de code en anglais.
- Après un merge, mettre à jour la fiche du projet dans le vault (PR sur One-Piece).
- Avant une PR : `npm run typecheck`, `npm run lint`, `npm test`, `npm run validate:templates`, `npm run build`. Commandes et organisation du code : `README.md`.
