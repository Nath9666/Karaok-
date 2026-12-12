# Étape 1 : ce que KaraFun Remote expose (relevé du 10/12/2026)

API non officielle, observée dans le client web `karafun.fr/<code>/`. Elle peut changer sans prévenir.

## 1. Titres similaires (HTTP, le plus simple)
`GET https://www.karafun.fr/<code>/?type=song_list&filter=si_<songId>&offset=0&filters=karaoke`
Réponse : `{count, total, songs:[{songId,title,artist,duration,key,year,img,isExplicit}]}` (50 par page, testé : total 50 pour si_11335).
Autres filtres vus dans le code : recherche `sc_<texte>`, styles (Rap=11, Pop=28, Rock=2, Duo=24, Ballade=50, Variété française=34…), playlists.

## 2. File d'attente et chanson en cours (temps réel)
socket.io **v2** (Engine.IO 3), transport `polling` uniquement, sur `https://www.karafun.fr`, query `remote=kf<code>`.
Après `connect` : `emit("authenticate", {login, channel, role:"participant", app:"karafun", socket_id})`.
Événements reçus : `queue` (liste : id, queueId, songId, title, artist, options.singer), `status` (`current` = chanson en cours), `permissions`, `preferences`.
Données utiles par chanson : songId, titre, artiste, **qui l'a chantée**, tonalité, année, durée.

## 3. Historique
Il n'y a pas d'historique côté KaraFun dans ce flux : la file ne contient que ce qui reste à chanter.
=> Notre backend doit rester connecté pendant la soirée et noter chaque nouvelle `status.current`. C'est ce que fait `probe.js` (fichier `soirees/<date>_<code>.json`).

## Points d'attention
- Se connecter crée un participant visible dans la session (pseudo `karaoke-bot` par défaut).
- Pas de tempo ni d'énergie ici : on les ajoutera à l'étape 2 depuis une autre source.
