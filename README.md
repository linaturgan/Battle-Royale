# Battle Royale · Classe

Le site privé utilise la connexion ChatGPT de Sites. Les classes, listes et parties sont sauvegardées dans D1 par compte. Une partie conserve les questions, la répartition des zones et la liste d’élèves du jour de sa génération.

## Lancer l’aperçu local

Avec Node.js 24 ou ultérieur, lancez `npm run build` puis `npm run dev`. Ouvrez `http://127.0.0.1:4173`. L’aperçu utilise un compte fictif et une base SQLite locale dans `.preview/`.

## Import des classes

Le CSV peut avoir une colonne `Nom complet`, deux colonnes `Nom` et `Prénom`, ou une ligne par nom sans en-tête. Les séparateurs pris en charge sont le point-virgule, la virgule et la tabulation.
