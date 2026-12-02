# My Goals / Mes Objectifs

Outil de suivi d'objectifs quotidiens. PWA en HTML/CSS/JS vanilla, hébergée sur GitHub Pages, synchronisée entre téléphone et PC avec Supabase.

- **Navigation** : quatre onglets **Jour / Semaine / Mois / Année** (barre en bas sur mobile, en haut sur PC). L'app s'ouvre toujours sur **Jour**, à la date du jour.
- **Jour** : taux du jour (barre segmentée), bande de la semaine, objectifs par moment ; à droite (sur PC) : **tâches**, **agenda** de la journée (événements placés à leur heure, durée si heure de fin) et **note**. Couleur uniquement pour les jours à 100 %.
- **Année** : bilan de l'année pour tous les objectifs ou un seul (grille des jours, fois réalisé, taux, meilleure série, total chiffré, mois par mois).
- **Tâches récurrentes** (chaque jour, en semaine, chaque semaine), **minuteur** pour les objectifs en minutes, **glisser-déposer** des objectifs (mode Modifier).
- **Mois** : calendrier (clic sur un jour = ouvrir ce jour) et statistiques du mois côte à côte sur PC, l'un sous l'autre sur mobile.
- **Aujourd'hui** : taux de réalisation du jour, objectifs à cocher ou **chiffrés** (valeur saisie, prorata), note du jour, **jour excusé** (maladie, voyage, repos…), flèches ← → pour corriger un jour passé.
- **Jour de repos** (objectifs où c'est activé, ex. salle de sport) : bouton « Repos » dans la vue Jour ; ce jour-là l'objectif ne compte pas (ni dans le taux ni dans la série).
- **Fréquences** : quotidien, jours précis de la semaine, ou **X fois par semaine** avec compteur hebdomadaire (2/3).
- **Calendrier** : heatmap à une seule teinte (intensité = % réalisé), jours excusés hachurés, point = note. Un clic affiche le détail du jour et sa note.
- **Statistiques** : taux du mois et écart avec le mois précédent (en points), séries, taux par jour de la semaine, détail par objectif, totaux cumulés des objectifs chiffrés.
- **Langue** : français par défaut, anglais disponible dans les réglages (mémorisé par appareil).
- Fonctionne hors ligne ; synchronisation automatique au retour du réseau.

### Règles de calcul
- Un objectif ne compte qu'à partir de sa date de création ; un objectif supprimé disparaît de tous les jours, passés compris (il ne fausse plus les pourcentages).
- Objectif chiffré : réalisé / cible, plafonné à 100 % (ex : 30 / 60 min = 50 %).
- Objectifs « X fois par semaine » : mesurés à la semaine. Ils n'entrent pas dans le % du jour ni dans les séries, mais comptent dans le taux du mois (cible = X × jours éligibles / 7).
- Jour excusé : exclu de toutes les statistiques, neutre pour les séries.
- « Jours actifs » = jours où au moins un objectif existait (hors jours excusés).

- **Bilan de la semaine** : taux de la semaine (anneau) et écart avec la semaine précédente (mêmes jours pour la semaine en cours), jours à 100 %, jours actifs, jours excusés, série actuelle ; les 7 jours en barres aux couleurs du calendrier (clic = ouvrir le jour) ; par objectif, 7 cases fait / partiel / raté / excusé / non prévu, compteur des objectifs hebdomadaires et total des objectifs chiffrés (ex : 4 h 30 / 7 h) ; tendance des 8 dernières semaines.
- **Planification** : navigation vers les jours et semaines à venir ; tâches ponctuelles avec heure facultative (statut fait / pas fait, hors taux de réalisation), ajoutées depuis la vue Jour ou la section « À venir cette semaine » ; note sur n'importe quel jour. Les jours à venir ne se cochent pas et ne comptent pas dans les stats.

## ⚠️ Mise à jour de la base (à faire AVANT de fusionner)

Exécutez dans Supabase → **SQL Editor** → **New query** → **Run**, dans l'ordre, les scripts pas encore lancés :

1. [`supabase-migration-v3.sql`](supabase-migration-v3.sql) — nouvelles colonnes et tables (inclut la v2).
2. [`supabase-migration-v4-doublons.sql`](supabase-migration-v4-doublons.sql) — supprime les doublons (garde le plus ancien, rattache les coches) et ajoute des contraintes uniques.

Les deux scripts peuvent être relancés sans risque. Si la base n'est pas à jour, la synchronisation se met en pause sans perte de données.

### Objectifs par défaut et doublons
Les objectifs par défaut ne sont créés qu'**après** avoir vérifié que le compte Supabase est vide (ou si l'on choisit « Continuer sans compte »). À la première connexion d'un appareil, ses données sont fusionnées **par nom** avec celles du compte : un moment ou un objectif qui existe déjà n'est jamais recréé. La base refuse en plus tout doublon (contraintes uniques).

### Thème et langue
Réglages (roue dentée) : thème **Clair** (par défaut), **Sombre** ou **Système**, et langue **Français** (par défaut) / English.

## Fichiers

| Fichier | Rôle |
|---|---|
| `index.html` | Structure de la page |
| `style.css` | Design (thème sombre, mobile-first, 3 colonnes sur PC) |
| `app.js` | Toute la logique (état local, traductions EN/FR, écrans, synchronisation). **Configuration Supabase en haut du fichier.** |
| `manifest.json` | Déclaration PWA (nom, icônes, couleurs) |
| `sw.js` | Service worker (ouverture hors ligne) |
| `icons/` | Icônes PNG (+ `make_icons.py` pour les regénérer) |
| `supabase.sql` | Script complet pour une installation neuve (tables + RLS) |
| `supabase-migration-v2.sql` | Migration v1 → v2 (incluse dans la v3) |
| `supabase-migration-v3.sql` | Migration vers la v3 (inclut la v2), sans perte de données |
| `supabase-migration-v4-doublons.sql` | Nettoyage des doublons + contraintes uniques |
| `supabase-migration-v5-phrases.sql` | Table des phrases (fonction retirée, la table peut rester) |
| `supabase-migration-v6-agenda.sql` | Heure de fin des événements (agenda) |
| `supabase-migration-v7-repos.sql` | Réglage « jour de repos possible » par objectif |
| `supabase-migration-v8-recurrence.sql` | Tâches récurrentes (+ rappels v6/v7) |
| `widget/mes-objectifs-widget.js` | Widget iPhone (app Scriptable) |
| `supabase-suppression-sport.sql` | Facultatif : supprime les tables de l'ancien module Sport |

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
3. **Modèles d'email : rien à modifier.** Supabase n'autorise la personnalisation des emails qu'avec un serveur SMTP à vous, ce qui est inutile ici. L'email par défaut contient un lien, qui suffit :
   - **Android / PC** : on clique sur le lien.
   - **iPhone** : l'app installée sur l'écran d'accueil ne partage pas sa mémoire avec Safari. Dans Mail, on fait un *appui long sur le lien → Copier le lien*, puis on le colle dans l'app (voir étape 5).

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
2. Ouvrez l'app depuis l'icône **Mes Objectifs** → roue dentée → saisissez votre email → **Recevoir le lien** → cliquez sur le lien de l'email.

**iPhone (Safari obligatoirement)**

> Le plus simple sur iPhone : sur le PC (déjà connecté), Réglages → **Mot de passe** → définissez un mot de passe. Puis dans l'app installée sur l'iPhone : Réglages → onglet **Mot de passe** → email + mot de passe.

1. Bouton **Partager** (carré avec une flèche) → **Sur l'écran d'accueil** → **Ajouter**.
2. Ouvrez l'app **depuis l'icône** → roue dentée → votre email → **Recevoir le lien**.
3. Dans l'app Mail, **ne touchez pas le lien** : faites un **appui long** dessus → **Copier le lien**. Revenez dans l'app, collez-le dans le champ → **Valider**.

**PC** : ouvrez l'adresse dans Chrome ou Edge, connectez-vous de la même façon. Vous pouvez aussi l'installer via l'icône « Installer » de la barre d'adresse.

La session reste mémorisée sur chaque appareil : vous ne vous reconnecterez plus.

---

## Widget iPhone (app Scriptable)

Une app web ne peut pas créer de widget iOS ; on passe par **Scriptable** (gratuite, App Store).

1. Installez **Scriptable** depuis l'App Store.
2. Ouvrez-la → **+** (nouveau script) → collez tout le contenu de [`widget/mes-objectifs-widget.js`](widget/mes-objectifs-widget.js).
3. En haut du script, remplacez `votre@email.com` et `votre-mot-de-passe` par votre email et votre mot de passe de l'app. Nommez le script « Mes Objectifs ».
4. Touchez ▶ pour tester : un aperçu du widget s'affiche.
5. Écran d'accueil → appui long → **+** → **Scriptable** → taille **petite** ou **moyenne** → **Ajouter**. Appui long sur le widget → **Modifier le widget** → **Script : Mes Objectifs**.

Le widget affiche le % du jour, une barre de progression et (taille moyenne) les objectifs restants ; il se met à jour environ toutes les 15 minutes (fréquence décidée par iOS).

## Notification du matin (iPhone, app Raccourcis)

1. App **Raccourcis** → onglet **Automatisation** → **+** → **Heure de la journée** → **06:00**, **Tous les jours** → **Exécuter immédiatement** → **Suivant**.
2. **Nouvelle automatisation vide** → **Ajouter une action** → **Afficher la notification** → saisissez le texte, par exemple :
   *A good year starts with a good month, a good month starts with a good week, and a good week starts with a good day.*
3. **OK**. La notification s'affichera chaque matin à 6 h sur l'écran verrouillé.

## Fonctionnement de la synchronisation

- Chaque action est enregistrée **immédiatement** dans le stockage local de l'appareil, puis mise en file d'attente.
- Dès que l'appareil est en ligne et connecté, la file est envoyée à Supabase, puis les données du serveur sont rechargées. Cela se produit à chaque modification, au retour du réseau et à chaque retour sur l'app.
- Pastille en haut à droite : 🟢 synchronisé · 🟠 en cours · ⚪ hors ligne / non connecté · 🔴 erreur (détail dans les réglages).
- Première connexion d'un nouvel appareil : s'il n'a encore rien de personnel, il reprend simplement les données du compte (pas de doublons).
- **Réglages → Exporter mes données (JSON)** : sauvegarde complète de secours.

## Tester en local

```bash
python3 -m http.server 8000
```
puis ouvrez <http://localhost:8000>.
