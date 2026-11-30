# Mes Objectifs

Application de suivi d'objectifs quotidiens (habit tracker). PWA en HTML/CSS/JS vanilla, hébergée sur GitHub Pages, synchronisée entre téléphone et PC avec Supabase.

- **Aujourd'hui** : grosses cases à cocher, progression du jour, flèches ← → pour revenir sur un oubli, bouton **Modifier** pour tout personnaliser (renommer, déplacer, jours actifs, moments…).
- **Calendrier** : chaque jour coloré selon le % réalisé, un clic ouvre le jour.
- **Stats** : anneau du mois, un anneau par objectif, série actuelle et meilleure série.
- Fonctionne hors ligne : les modifications partent automatiquement au retour du réseau.

## Fichiers

| Fichier | Rôle |
|---|---|
| `index.html` | Structure de la page |
| `style.css` | Design (mobile-first, mode sombre automatique, 3 colonnes sur PC) |
| `app.js` | Toute la logique (état local, écrans, synchronisation). **Configuration Supabase en haut du fichier.** |
| `manifest.json` | Déclaration PWA (nom, icônes, couleurs) |
| `sw.js` | Service worker (ouverture hors ligne) |
| `icons/` | Icônes PNG (+ `make_icons.py` pour les regénérer) |
| `supabase.sql` | Script de création des tables et des règles de sécurité |

---

# Guide de mise en route (pas à pas)

## 1. Créer le projet Supabase et la base de données

1. Allez sur <https://supabase.com> → **Start your project** → connectez-vous avec GitHub.
2. **New project** :
   - *Name* : `mes-objectifs`
   - *Database Password* : cliquez sur **Generate a password** (vous n'en aurez pas besoin ensuite, mais gardez-le dans un coin).
   - *Region* : choisissez la plus proche (ex. *West EU (Paris)* ou *Central EU (Frankfurt)*).
   - Offre **Free** → **Create new project**. Patientez ~1 minute.
3. Dans le menu de gauche : **SQL Editor** → **New query**.
4. Copiez **tout le contenu** du fichier [`supabase.sql`](supabase.sql), collez-le, puis cliquez sur **Run**. Vous devez voir *Success. No rows returned*.
5. Vérification : menu **Table Editor** → les tables `moments`, `goals` et `checks` apparaissent, chacune sans le badge rouge *RLS disabled*. RLS est activé, donc chaque utilisateur ne voit que ses propres données.

> ℹ️ Sur l'offre gratuite, un projet inactif pendant 7 jours est mis en pause. Si vous utilisez l'app chaque jour, cela n'arrive pas. Sinon, un clic sur **Restore** dans le tableau de bord le relance, sans perte de données.

## 2. Activer la connexion par email et l'URL de redirection

1. Menu **Authentication** → **Sign In / Providers** (ou *Providers*) → **Email** : vérifiez qu'il est **activé**.
   - Vous pouvez désactiver *Confirm email*. Ce n'est pas obligatoire : le lien magique confirme de toute façon l'adresse.
2. Menu **Authentication** → **URL Configuration** :
   - **Site URL** : `https://VOTRE-PSEUDO.github.io/mes-objectifs/`
   - **Redirect URLs** → *Add URL* : `https://VOTRE-PSEUDO.github.io/mes-objectifs/**`
   - (Pour tester en local, ajoutez aussi `http://localhost:8000/**`.)
   - **Save**.
3. **Important pour l'iPhone : ajouter le code à 6 chiffres dans l'email.**
   Sur iPhone, l'app installée sur l'écran d'accueil n'a pas la même mémoire que Safari. Un clic sur le lien vous connecterait dans Safari, pas dans l'app. La solution : taper le code reçu par email directement dans l'app.
   Menu **Authentication** → **Emails** (ou *Email Templates*) → **Magic Link** → remplacez le contenu par :
   ```html
   <h2>Connexion à Mes Objectifs</h2>
   <p>Votre code : <strong style="font-size:24px">{{ .Token }}</strong></p>
   <p>Ou cliquez sur ce lien : <a href="{{ .ConfirmationURL }}">Se connecter</a></p>
   ```
   **Save**. Faites de même pour le modèle **Confirm signup** : il est utilisé lors de la toute première connexion d'une adresse.

> ℹ️ L'envoi d'emails intégré à Supabase est limité à quelques emails par heure. Comme on ne se connecte qu'une fois par appareil, c'est largement suffisant.

## 3. Coller l'URL et la clé dans le code

1. Supabase → **Project Settings** (roue dentée) → **Data API** pour l'URL, et **API Keys** pour la clé (selon la version de l'interface, les deux sont parfois sur une même page *API*).
   - **Project URL** : `https://xxxxxxxx.supabase.co`
   - **anon public** key : une longue chaîne `eyJ…`. Si votre projet propose une *publishable key* `sb_publishable_…`, elle fonctionne aussi.
2. Ouvrez `app.js` et remplacez les deux lignes du début :
   ```js
   const SUPABASE_URL = 'https://xxxxxxxx.supabase.co';
   const SUPABASE_ANON_KEY = 'eyJhbGciOi...';
   ```
   Cette clé est **publique par conception** : on peut la mettre sur GitHub sans risque, c'est RLS qui protège les données. Ne collez jamais la clé `service_role` / `secret`.

## 4. Mettre en ligne sur GitHub Pages

Le code est déjà dans le dépôt `mes-objectifs`.

1. Fusionnez la branche de travail dans `main`. Sur GitHub : **Pull requests** → **New pull request** → base `main` ← la branche `claude/…` → **Create** puis **Merge**.
2. Après avoir modifié `app.js` (étape 3), committez et poussez sur `main`. C'est faisable directement sur github.com : ouvrez `app.js` → icône crayon → modifiez → **Commit changes**.
3. Dépôt → **Settings** → **Pages** :
   - *Source* : **Deploy from a branch**
   - *Branch* : `main`, dossier `/ (root)` → **Save**.
4. Au bout de 1 à 2 minutes, l'adresse s'affiche en haut de la page : `https://VOTRE-PSEUDO.github.io/mes-objectifs/`.
   > GitHub Pages gratuit nécessite un dépôt **public** (ou un compte GitHub Pro pour un dépôt privé). Le code ne contient aucun secret : seules les données sont privées, et elles sont dans Supabase.
5. Vérifiez que cette adresse correspond exactement à celle saisie à l'étape 2.

**Mises à jour futures** : après une modification de l'app, changez `CACHE_VERSION` dans `sw.js` (ex. `v2`) pour que les appareils récupèrent la nouvelle version. Elle apparaît à la 2ᵉ ouverture.

## 5. Installer l'app sur le téléphone

Ouvrez d'abord l'adresse GitHub Pages dans le navigateur du téléphone.

**Android (Chrome)**
1. Menu **⋮** → **Installer l'application** (ou *Ajouter à l'écran d'accueil*).
2. Ouvrez l'app depuis l'icône **Mes Objectifs** → roue dentée → saisissez votre email → **Recevoir le lien** → cliquez sur le lien de l'email, ou tapez le code.

**iPhone (Safari obligatoirement)**
1. Bouton **Partager** (carré avec une flèche) → **Sur l'écran d'accueil** → **Ajouter**.
2. Ouvrez l'app **depuis l'icône** → roue dentée → votre email → **Recevoir le lien**.
3. Dans l'app Mail, **ne cliquez pas sur le lien** : copiez le **code à 6 chiffres**, revenez dans l'app et tapez-le → **Valider**.

**PC** : ouvrez l'adresse dans Chrome ou Edge, connectez-vous de la même façon. Vous pouvez aussi l'installer via l'icône « Installer » de la barre d'adresse.

La session reste mémorisée sur chaque appareil : vous ne vous reconnecterez plus.

---

## Fonctionnement de la synchronisation

- Chaque action est enregistrée **immédiatement** dans le stockage local de l'appareil, puis mise en file d'attente.
- Dès que l'appareil est en ligne et connecté, la file est envoyée à Supabase, puis les données du serveur sont rechargées. Cela se produit à chaque modification, au retour du réseau et à chaque retour sur l'app.
- Pastille en haut à droite : 🟢 synchronisé · 🟠 en cours · ⚪ hors ligne / non connecté · 🔴 erreur (détail dans les réglages).
- Première connexion d'un nouvel appareil : s'il n'a encore rien de personnel, il reprend simplement les données du compte (pas de doublons).
- **Réglages → Exporter mes données (JSON)** : sauvegarde complète de secours.

## Règles de l'historique

- Un objectif ne compte qu'**à partir de sa date de création**.
- Supprimer un objectif l'**archive** : il disparaît à partir du jour de suppression, mais l'historique et les stats passés restent intacts. Supprimer un moment archive ses objectifs.
- Le % d'un jour ne porte que sur les objectifs actifs ce jour-là, en tenant compte des jours de la semaine choisis.
- Séries : les jours sans aucun objectif actif sont neutres. Aujourd'hui ne casse pas la série tant que la journée n'est pas finie.

## Tester en local

```bash
python3 -m http.server 8000
```
puis ouvrez <http://localhost:8000>.
