# Karaoké

Outils pour construire des playlists karaoké à partir des soirées KaraFun.

Le projet a trois parties :
- `capture/` récupère les soirées KaraFun ;
- `serveur/` range tout dans une base de données et trouve le genre, le tempo et l'énergie de chaque chanson ;
- `app/` est l'appli (dans le navigateur).

## Lancer l'appli (Windows, Mac ou Linux)

Il faut **Node 22.13 ou plus récent** (`node -v` pour vérifier, sinon https://nodejs.org).
Rien d'autre à installer : la base de données (SQLite) est intégrée à Node. Pas besoin de Docker.

Toutes les commandes se lancent **à la racine du projet** (le dossier qui contient ce README),
dans Git Bash, PowerShell ou un terminal.

```
npm run installer    # une seule fois : installe l'appli
npm run dev          # lance le serveur ET l'appli
```
Puis ouvre http://localhost:5173. `Ctrl+C` arrête tout.

### Trouver genre, tempo et énergie des chansons
Dans un **deuxième** terminal (le premier peut rester sur `npm run dev`) :
```
npm run enrichir
```
Ça prend environ 2 secondes par chanson (une quinzaine de minutes pour 400 chansons).
On peut l'arrêter avec `Ctrl+C` à tout moment : la fois suivante, il reprend là où il en était
et ne refait que les nouvelles chansons. Recharge la page de l'appli pour voir le résultat.
`npm run enrichir -- tout` réessaie aussi les chansons qui n'avaient pas été trouvées.

### Pendant une soirée : tout est automatique
Avec `npm run dev` lancé, va sur l'écran **Ce soir**, entre le code de session KaraFun
(ex. `079802`) et clique sur **Se connecter**. Tu peux aussi lancer directement
`npm run dev -- 079802`.
1. le serveur lance la capture (`capture/probe.js`), qui enregistre la soirée dans `capture/soirees/` ;
2. à chaque changement, le serveur réimporte la base (le même calcul que `base.js`) ;
3. chaque chanson **jamais vue** reçoit tout de suite son genre, son tempo et son énergie, en commençant
   par celle en lecture puis la file. Le serveur vérifie d'abord la base : une chanson déjà enrichie
   n'est jamais redemandée.

L'écran se met à jour toutes les 10 secondes. **Arrêter** (ou `Ctrl+C`) arrête la capture sans rien perdre.
Lancer `probe.js` à la main dans `capture/` marche toujours : le serveur voit aussi ces fichiers.

Si internet coupe, les chansons concernées sont notées « en erreur » : `npm run enrichir` les réessaie.
Pour couper l'enrichissement automatique : variable d'environnement `KARAOKE_ENRICHIR_AUTO=0`.

### Exporter les playlists vers Spotify
Avec `npm run dev` lancé, va sur l'écran **Spotify** de l'appli. La première fois :
1. sur https://developer.spotify.com/dashboard, clique **Create app** (nom libre), coche **Web API** ;
2. dans **Redirect URIs**, mets exactement `http://127.0.0.1:3001/api/spotify/retour`
   (Spotify refuse `localhost`, il faut bien `127.0.0.1`) ;
3. copie le **Client ID** de l'appli dans l'écran Spotify, puis clique **Se connecter à Spotify**.

Ensuite chaque bouton « Exporter vers Spotify » (écrans Spotify, Soirées et Suggestions) crée une
playlist **privée** sur ton compte. Exporter de nouveau la même playlist la **met à jour** au lieu d'en
créer une deuxième. Chaque chanson est cherchée une seule fois sur Spotify (par ISRC quand
l'enrichissement l'a trouvé, sinon par titre + artiste), puis gardée en base : la pochette Spotify
s'affiche alors dans l'appli.

Bon à savoir : une appli Spotify « Personal » ne marche que pour son créateur (compte Premium) et les
comptes ajoutés dans **User Management** de l'appli (5 maximum). Le Client ID peut aussi être donné
par la variable d'environnement `SPOTIFY_CLIENT_ID`. La connexion est gardée dans `serveur/karaoke.db`.

### Toutes les commandes
| Commande | Ce qu'elle fait |
|---|---|
| `npm run installer` | installe l'appli (une seule fois, ou après une mise à jour) |
| `npm run dev` | lance le serveur (port 3001) et l'appli (port 5173) |
| `npm run dev -- 079802` | pareil, et lance la capture de la session KaraFun 079802 |
| `npm run serveur` | lance seulement le serveur |
| `npm run importer` | relit `capture/soirees/` et remplit la base (le serveur le fait aussi tout seul) |
| `npm run enrichir` | cherche genre, tempo et énergie des chansons pas encore faites ou en erreur (le serveur fait les nouvelles tout seul) |
| `npm run exporter` | écrit `app/public/base.json` avec genre/tempo/énergie, pour utiliser l'appli sans serveur |
| `npm test` | vérifie que le serveur fonctionne (sans internet) |

## `capture/` : récupérer les soirées
Scripts Node (sans dépendance) qui écoutent une session KaraFun Remote
et enregistrent ce qui est chanté.
- `probe.js <code> [HH:MM|now]` : se connecte à une session et enregistre la soirée dans `soirees/`.
- `base.js` : regroupe toutes les soirées dans une base `base.json` (chansons chantées et mises en file,
  passages, demandes, chanteurs, soirées, et ce qui est en lecture) et la copie dans `app/public/`.
  Le calcul lui-même est dans `construire-base.js`, partagé avec le serveur.

Voir `capture/NOTES.md` pour le détail de l'API KaraFun (non officielle).

## `serveur/` : la base de données
Petit serveur Node, sans dépendance, avec une base **SQLite** dans `serveur/karaoke.db`
(un simple fichier, pas versionné dans git).
- Les fichiers `capture/soirees/*.json` restent la source de vérité : à chaque import, les tables
  des soirées sont recalculées depuis ces fichiers. On peut supprimer `karaoke.db` sans rien perdre
  d'autre que l'enrichissement (à relancer).
- Tables : `soirees`, `chansons`, `passages` (chaque chanson chantée), `demandes` (chaque ajout en file),
  `chanteurs`, et `enrichissements` (genre, année, tempo, énergie, dansabilité, valence, ISRC).
- API : `GET /api/base` (toute la base, même format que `base.json` + genre/tempo/énergie),
  `GET /api/sante`, `POST /api/importer`, `GET|POST /api/enrichir`,
  `GET /api/capture`, `POST /api/capture` (`{"code":"079802"}`), `POST /api/capture/arreter`,
  `GET /api/spotify`, `POST /api/spotify/reglages|connexion|deconnexion|exporter`, `GET /api/spotify/retour`.
- Tables Spotify (jamais vidées par un import) : `spotify_reglages` (Client ID, connexion),
  `spotify_titres` (chanson KaraFun → titre Spotify), `spotify_playlists` (playlists déjà exportées).

D'où viennent genre, tempo et énergie ? L'API Spotify qui donnait ces infos est fermée aux nouvelles
applis depuis novembre 2024. On utilise donc deux services gratuits, sans compte ni clé :
1. **Deezer** : on retrouve la chanson par titre + artiste. Il donne le genre de l'album, l'année,
   souvent le BPM, l'ISRC (code unique de l'enregistrement, utile pour l'export Spotify) et un extrait de 30 s.
2. **ReccoBeats** : il analyse cet extrait de 30 s et calcule l'énergie, la dansabilité, la valence
   (joyeux ou triste) et le tempo quand Deezer ne le connaît pas.

Limites : l'année est celle de la version trouvée sur Deezer (une réédition peut donner une année
plus récente), et le genre est celui de l'album, ramené à la liste de l'appli.

## `app/` : l'appli
Appli React (Vite). Elle lit les données du serveur (`/api/base`) et, si le serveur est arrêté,
le fichier `app/public/base.json`. En bas du menu, « ● Serveur » ou « ○ Fichier » indique d'où
viennent les données.
Cinq écrans :
- **Ce soir** : session KaraFun Remote (en lecture, file, déjà chanté, similaires).
- **Suggestions** : par mood (énergie, tempo, genres, ambiances) ou à partir d'une chanson.
- **Soirées** : historique, déroulé de chaque soirée, chanteurs, profil de mood (énergie, tempo, genres).
- **Catalogue** : toutes les chansons, recherche, tri, filtres.
- **Spotify** : une playlist par soirée (« Karaoké du 12/12 ») et une par mood.

Ce qui n'est pas encore branché (similaires KaraFun) est affiché avec un badge
« Bientôt · étape N ».

## Prochaines étapes
- Docker, puis hébergement (Next.js / Vercel) pour ne plus avoir à laisser un PC allumé.
