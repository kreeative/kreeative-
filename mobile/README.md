# L'application Jehre

Le tableau de bord et l'éditeur de `admin.jehre.com`, dans une application (Android d'abord, iPhone ensuite), avec Capacitor.
L'application charge le site en ligne : une page changée sur le site l'est aussi dans l'application, sans nouvelle version.

## Ce qui est où
- `capacitor.config.json` : le nom, l'identifiant (`com.jehre.app`, définitif une fois publié), l'adresse ouverte.
- `www/index.html` : la page « Pas de connexion ».
- `android/app/src/main/java/com/jehre/app/` : `MainActivity` (ouverture, barres, clavier, retour), `JehreWebClient` (où va chaque lien), `JehreFiles` (un fichier dans les téléchargements).
- Côté site : `app-react/src/lib/app.ts` (`isApp()`, `APP_SCRIPT`).

## Règle : rien ne s'achète dans l'application
Formules, modèles, options et noms de domaine se prennent sur le site. Un nouvel écran qui vend quelque chose se cache avec `isApp()`.
Les tests « in the app » de `app-react/tests/admin.test.mjs` le vérifient sur toutes les pages.

## Fabriquer l'application d'essai
Il faut Node 24, Java 21 et le SDK Android (`platforms/android-37.0`, `build-tools/37.0.0`), avec `ANDROID_HOME`.

    npm install
    npm run essai

Le fichier est dans `android/app/build/outputs/apk/essai/`. Il est signé avec une clé d'essai : celle des boutiques d'applications ne va jamais dans ce dossier.
