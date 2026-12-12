# Capture des soirées KaraFun

Node 22+, aucune dépendance.

## 1. Enregistrer une soirée
```
node probe.js 079802          # démarre à 22:30 (défaut)
node probe.js 079802 now      # démarre tout de suite
node probe.js 079802 21:00    # démarre à 21:00
```
Laisse la fenêtre ouverte pendant la soirée. Ctrl+C pour arrêter et sauvegarder.
Chaque soirée est enregistrée dans `soirees/<date>_<code>.json` :
- `chantees` : chaque chanson lancée, avec qui la chante et l'heure ;
- `fileActuelle` : la file d'attente du moment ;
- `evenementsFile` : les ajouts et retraits dans la file au fil de la soirée (format léger).

## 2. Construire le catalogue
```
node catalogue.js
```
Regroupe toutes les soirées dans `catalogue.json` et le copie dans `../app/public/`
(le fichier que lit l'appli React).

Pour chaque chanson : nombre de fois chantée, qui l'a chantée, nombre de fois ajoutée
à la file, soirées, première et dernière fois.

> API KaraFun non officielle : elle peut changer sans prévenir. Détails dans `NOTES.md`.
