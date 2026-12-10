# Battle Royale · Classe

Application de révision en classe. Les listes sont classées par niveau de classe et chapitre. La génération prend une classe et plusieurs listes, puis enregistre la répartition des questions entre les trois actions.

## GitHub Pages et Firebase

GitHub Pages héberge l’interface. Firebase Authentication connecte les comptes Google et Cloud Firestore sauvegarde les données. Les règles du dépôt réservent chaque espace au compte Google vérifié qui le possède. La tablette et l’ordinateur utilisent le même compte pour accéder à la même partie.

1. Dans la [console Firebase](https://console.firebase.google.com/), créez ou sélectionnez un projet et ajoutez une application Web. Récupérez son objet de configuration Web.
2. Dans **Authentication**, activez le fournisseur **Google**. Sous **Settings → Authorized domains**, ajoutez `linaturgan.github.io` (sans chemin).
3. Dans **Firestore Database**, créez la base en mode production, dans une région adaptée à votre établissement. Déployez les règles et la configuration des index avec `firebase deploy --only firestore --project ID_DU_PROJET`, ou publiez le contenu de `firestore.rules` depuis la console Firebase et appliquez les exemptions d’index pour `payload`.
4. Dans **Settings → Secrets and variables → Actions → Variables** du dépôt GitHub, créez `FIREBASE_WEB_CONFIG` avec l’objet de configuration au format JSON. N’utilisez aucune clé de compte de service.
5. Dans **Settings → Pages**, choisissez **GitHub Actions** comme source. Relancez le workflow **Publier Battle Royale**. Il se lance aussi à chaque push sur `main`.

Le site est servi à l’adresse [linaturgan.github.io/Battle-Royale](https://linaturgan.github.io/Battle-Royale/). Sans configuration Firebase, il indique que la connexion est en attente. L’ancien site ChatGPT conserve sa propre base.

## Aperçu local

Avec Node.js 24 ou ultérieur, lancez `npm run build` puis `npm run dev` et ouvrez `http://127.0.0.1:4173`. Cet aperçu utilise un compte fictif et une base SQLite locale dans `.preview/`. Pour construire la version statique GitHub Pages, lancez `npm run build:pages`.

## Import des classes

Le CSV peut avoir une colonne `Nom complet`, deux colonnes `Nom` et `Prénom`, ou une ligne par nom sans en-tête. Les séparateurs pris en charge sont le point-virgule, la virgule et la tabulation.
