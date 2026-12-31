# Capture des soirées KaraFun

Node 22+, aucune dépendance.

## 1. Enregistrer une soirée
```
node probe.js 079802          # démarre tout de suite (défaut)
node probe.js 079802 now      # démarre tout de suite
node probe.js 079802 21:00    # démarre à 21:00
```
Laisse la fenêtre ouverte pendant la soirée. Ctrl+C pour arrêter et sauvegarder.
La capture s'arrête aussi toute seule : après 1 h sans mouvement (ni file, ni chanson), mais pas
avant minuit si aucune chanson n'est passée, ou après 20 min de connexion perdue.
Chaque soirée est enregistrée dans `soirees/<date>_<code>.json`. La date est celle du **début
de la soirée** : le bar ferme à 5h, donc tout ce qui arrive avant midi compte pour la veille
(heure de Paris, modifiable avec la variable `KARAOKE_FUSEAU`). Relancer la capture à 1h du matin
reprend le fichier de la veille. La base range de toute façon chaque chanson dans sa soirée
d'après son heure, même si une soirée est répartie sur deux fichiers.

Contenu du fichier :
- `chantees` : chaque chanson lancée, avec qui la chante et l'heure ;
- `enCours` : la chanson en lecture en ce moment ;
- `fileActuelle` : la file d'attente du moment ;
- `evenementsFile` : les ajouts et retraits dans la file au fil de la soirée (format léger).

## 2. Construire la base
```
node base.js
```
Regroupe toutes les soirées dans `base.json` et la copie dans `../app/public/`
(le fichier que lit l'appli React). Les fichiers `soirees/` restent la source de vérité :
la base est recalculée entièrement à chaque fois, on peut la relancer sans risque.

Ce que contient `base.json` :
| Clé | Contenu |
|---|---|
| `maintenant` | chanson en lecture et file d'attente lors de la dernière capture |
| `chansons` | une fiche par chanson, chantée OU seulement mise en file |
| `chanteurs` | chaque chanteur et ce qu'il a chanté |
| `soirees` | résumé de chaque soirée |
| `passages` | historique de chaque chanson lancée (soirée, heure, chanson, chanteur) |
| `demandes` | historique de chaque ajout en file et son `devenir` : `chantee`, `en_file` ou `pas_chantee` |

Les compteurs d'une chanson :
- `foisChantee` : nombre de fois lancée ;
- `foisAjouteeEnFile` : nombre de fois ajoutée à la file ;
- `foisPasChantee` : ajoutée mais jamais lancée (retirée, ou soirée finie avant) ;
- `foisDemandee` : nombre de fois où quelqu'un a voulu la chanter (chantée + pas chantée + encore en file).
  C'est la meilleure mesure de « ce que les gens aiment chanter » ;
- `statut` : `en_lecture`, `en_file` ou `null` d'après la dernière capture.

Dans `passages`, `demandes` et `chanteurs`, une chanson est désignée par son `id`
(le songId KaraFun), qui renvoie à sa fiche dans `chansons`.

> API KaraFun non officielle : elle peut changer sans prévenir. Détails dans `NOTES.md`.
