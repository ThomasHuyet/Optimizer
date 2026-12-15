# Sécurité

## Signaler une faille

Merci de ne pas ouvrir d'issue publique. Utilise le bouton **Report a vulnerability** de l'onglet [Security](https://github.com/ThomasHuyet/Optimizer/security) : le signalement reste privé.

## Ce que fait l'app

Optimizer est une PWA sans compte ni serveur : les objectifs et le journal restent dans le navigateur (IndexedDB) de l'appareil. Aucune donnée n'est envoyée en ligne.

## Contrôles automatiques

- À chaque PR et chaque lundi : recherche de secrets dans tout l'historique (gitleaks), audit des dépendances npm et de leurs signatures, analyse du code (CodeQL), revue des dépendances ajoutées.
- Dependabot : PR de mise à jour hebdomadaires et PR de sécurité dès qu'une faille est publiée.
