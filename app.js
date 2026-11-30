/* =====================================================================
   Mes Objectifs — suivi d'objectifs quotidiens (PWA, JS vanilla)
   ---------------------------------------------------------------------
   Organisation du fichier :
     1. Configuration Supabase  ← À REMPLIR (voir README)
     2. Utilitaires (dates, DOM, identifiants) + langues (EN / FR)
     3. État local + persistance (localStorage) + file d'attente de sync
     4. Règles métier (objectif actif un jour donné, scores, séries)
     5. Actions de l'utilisateur (cocher, ajouter, renommer, déplacer…)
     6. Synchronisation Supabase (connexion, envoi, récupération)
     7. Rendu des écrans (Aujourd'hui, Calendrier, Stats, fenêtres)
     8. Gestion des événements + démarrage
   ===================================================================== */
'use strict';

/* =====================================================================
   1. CONFIGURATION SUPABASE
   Collez ici l'URL de votre projet et la clé publique « anon ».
   (Supabase → Project Settings → API). Cette clé est faite pour être
   publique : la sécurité est assurée par les règles RLS côté base.
   Tant que ces valeurs ne sont pas remplies, l'app fonctionne en mode
   local uniquement (sans synchronisation).
   ===================================================================== */
const SUPABASE_URL = 'https://ypphvddlswynoaugexlu.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_FQWXmHmVMDis6zjrnm7ZPg_aHzxvdVa'; // clé publique (publishable)

const APP_VERSION = '1.1.0';
const STORE_KEY = 'mes-objectifs:v1';

/* =====================================================================
   2. UTILITAIRES
   ===================================================================== */

/** Ajoute un zéro devant les nombres < 10. */
const pad = (n) => String(n).padStart(2, '0');

/** Date JS → clé "AAAA-MM-JJ" en heure locale. */
const dk = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** Clé "AAAA-MM-JJ" → Date JS (minuit local). */
const parseDk = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };

const todayKey = () => dk(new Date());

/** Décale une clé de date de n jours. */
const addDays = (s, n) => { const d = parseDk(s); d.setDate(d.getDate() + n); return dk(d); };

/** Jour de la semaine ISO : 1 = lundi … 7 = dimanche. */
const isoWeekday = (s) => ((parseDk(s).getDay() + 6) % 7) + 1;

/** Horodatage ISO (created_at / archived_at) → clé de date locale (avec cache). */
const tsCache = new Map();
const tsToDk = (ts) => {
  let v = tsCache.get(ts);
  if (!v) { v = dk(new Date(ts)); tsCache.set(ts, v); }
  return v;
};

/** Échappe le texte saisi par l'utilisateur avant insertion dans le HTML. */
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
));

/** Identifiant unique (UUID v4) — généré côté client pour fonctionner hors ligne. */
const uuid = () => (crypto.randomUUID ? crypto.randomUUID()
  : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  }));

const $ = (sel, root = document) => root.querySelector(sel);

/** Petit message temporaire en bas de l'écran. */
let toastTimer = null;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 2600);
}

/** Fenêtre de confirmation (remplace window.confirm). Renvoie une promesse booléenne. */
function ask(message, okLabel = t('delete')) {
  const dlg = $('#dlg-confirm');
  $('#confirm-text').textContent = message;
  $('#confirm-ok').textContent = okLabel;
  dlg.returnValue = '';
  dlg.showModal();
  return new Promise((resolve) => {
    dlg.addEventListener('close', () => resolve(dlg.returnValue === 'ok'), { once: true });
  });
}

/* =====================================================================
   2b. LANGUES (anglais par défaut, français en option)
   ---------------------------------------------------------------------
   Tous les textes de l'interface sont ici. t('clé', ...args) renvoie le
   texte dans la langue choisie (mémorisée sur l'appareil).
   Pour ajouter un texte : ajoutez la même clé dans `en` et `fr`.
   ===================================================================== */
const LANG_KEY = 'mes-objectifs:lang';

const I18N = {
  en: {
    locale: 'en-US',
    appName: 'My Goals',
    dayLetters: ['M', 'T', 'W', 'T', 'F', 'S', 'S'],
    dayShort: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
    defaults: [
      ['Morning', ['Balanced breakfast']],
      ['Lunch', ['Balanced lunch']],
      ['Evening', ['Gym', '1h of German']],
    ],
    // Navigation
    tabToday: 'Today', tabCalendar: 'Calendar', tabStats: 'Stats',
    settings: 'Settings', language: 'Language',
    // Today
    today: 'Today', yesterday: 'Yesterday', backToToday: 'Back to today',
    prevDay: 'Previous day', nextDay: 'Next day',
    goalsDone: (d, n) => `${d} of ${n} goal${n > 1 ? 's' : ''} done`,
    allDone: 'All done. Great day 🎉', noGoalsToday: 'No goals today',
    edit: 'Edit', done: 'Done', nothingPlanned: 'Nothing planned', noMoment: 'No moment',
    momentName: 'Moment name', goalName: 'Goal name',
    moveUp: 'Move up', moveDown: 'Move down', options: 'Options',
    deleteMoment: 'Delete moment', inactiveDay: 'not active this day',
    add: '+ Add', ok: 'OK', close: 'Close', cancel: 'Cancel', addBtn: 'Add',
    addMoment: '+ Add a moment', momentPlaceholder: 'Moment name (e.g. Afternoon)',
    hint: 'Tip: ↑ ↓ at the top or bottom of a list move the goal to the previous / next moment. Use “⋯” to pick days.',
    addedFromToday: 'Added. It counts from today',
    goalDeleted: 'Goal deleted (history kept)',
    confirmDeleteGoal: (n) => `Delete “${n}”?\nIt disappears from today on; past history and stats are kept.`,
    confirmDeleteMoment: (n, c) => (c ? `Delete the moment “${n}”?\nIts ${c} goal(s) will be archived (history is kept).` : `Delete the moment “${n}”?`),
    delete: 'Delete',
    // Calendar
    thisMonth: 'Current month',
    // Stats
    statsOf: (m) => `Stats · ${m}`, overview: 'Monthly score',
    noGoalsPeriod: 'No goals in this period', notStarted: 'This month hasn’t started yet',
    checkedOver: (n) => `goals checked over ${n} elapsed day${n > 1 ? 's' : ''}`,
    msgPerfect: 'Perfect month, 100% committed 🔥', msgGreat: 'Very solid', msgOk: 'Not bad, keep going', msgLow: 'Time to bounce back',
    currentStreak: 'Current streak', streakSub: 'days at 100%', bestStreak: 'Best streak', bestSub: 'all time',
    perGoal: 'Per goal', noDataMonth: 'No data yet this month.',
    daysOf: (d, n) => `${d}/${n} day${n > 1 ? 's' : ''}`, archived: 'archived',
    // Goal sheet
    goal: 'Goal', name: 'Name', moment: 'Moment of the day', activeDays: 'Active days', everyDay: 'Every day',
    createdOn: (d) => `Created on ${d}. It only counts from that date.`,
    // Settings / account
    welcome: 'Welcome 👋', accountSync: 'Account & sync',
    syncNotConfigured: 'Sync is not configured yet. Your data stays on this device.',
    syncNotConfiguredHelp: 'Fill in SUPABASE_URL and SUPABASE_ANON_KEY at the top of <code>app.js</code> (see README).',
    signedInAs: 'Signed in as', lastSync: 'Last sync', pending: (n) => `${n} change(s) waiting to upload`,
    syncNow: 'Sync now', logout: 'Sign out',
    logoutConfirm: 'Sign out on this device? Your data stays saved in your account.',
    emailSent: 'An email was sent to', loginAndroid: '<strong>Android / PC:</strong> just click the link in the email.',
    loginIphone: '<strong>iPhone (installed app):</strong> in Mail, <em>long-press</em> the link → <em>Copy Link</em>, then paste it below. (If the email contains a 6-digit code, you can type it instead.)',
    pastePlaceholder: 'Paste the link (or code)', validate: 'Confirm', changeEmail: 'Change email / resend',
    loginIntro: 'Sign in to sync your goals between phone and computer. No password: you get a link by email. Only once per device.',
    sendLink: 'Send me the link', continueWithout: 'Continue without an account (for now)',
    backup: 'Backup', backupDesc: 'Download all your data (moments, goals, history) as a JSON file.',
    export: 'Export my data (JSON)', version: 'Version',
    pasteFullLink: 'Paste the full link from the email (or the code)',
    invalidLink: 'Invalid or expired link or code. Request a new email',
    error: 'Error',
    // Sync status
    stLocal: 'Local mode (sync not configured)', stNoClient: 'Offline: Supabase client not loaded',
    stSignedOut: 'Signed out. Data kept on this device', stNotSignedIn: 'Not signed in. Data only on this device',
    stOffline: 'Offline. Changes will upload when you’re back online', stRetry: 'Can’t connect. Retrying automatically',
    stSyncing: 'Syncing…', stFirstSync: 'First sync…', stSynced: 'Synced', stPending: 'Changes pending…',
    stError: 'Sync error', dataSynced: 'Data synced ✓',
  },

  fr: {
    locale: 'fr-FR',
    appName: 'Mes Objectifs',
    dayLetters: ['L', 'M', 'M', 'J', 'V', 'S', 'D'],
    dayShort: ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'],
    defaults: [
      ['Matin', ['Petit-déjeuner équilibré']],
      ['Midi', ['Repas équilibré']],
      ['Soir', ['Salle de sport', "1h d'allemand"]],
    ],
    tabToday: 'Aujourd’hui', tabCalendar: 'Calendrier', tabStats: 'Stats',
    settings: 'Réglages', language: 'Langue',
    today: 'Aujourd’hui', yesterday: 'Hier', backToToday: 'Revenir à aujourd’hui',
    prevDay: 'Jour précédent', nextDay: 'Jour suivant',
    goalsDone: (d, n) => `${d} sur ${n} objectif${n > 1 ? 's' : ''} réalisé${d > 1 ? 's' : ''}`,
    allDone: 'Tout est fait. Belle journée 🎉', noGoalsToday: 'Aucun objectif ce jour',
    edit: 'Modifier', done: 'Terminé', nothingPlanned: 'Rien de prévu', noMoment: 'Sans moment',
    momentName: 'Nom du moment', goalName: 'Nom de l’objectif',
    moveUp: 'Monter', moveDown: 'Descendre', options: 'Options',
    deleteMoment: 'Supprimer le moment', inactiveDay: 'non actif ce jour',
    add: '+ Ajouter', ok: 'OK', close: 'Fermer', cancel: 'Annuler', addBtn: 'Ajouter',
    addMoment: '+ Ajouter un moment', momentPlaceholder: 'Nom du moment (ex : Après-midi)',
    hint: 'Astuce : ↑ ↓ en haut ou en bas d’une liste déplacent l’objectif vers le moment précédent / suivant. « ⋯ » pour choisir les jours.',
    addedFromToday: 'Ajouté : compte à partir d’aujourd’hui',
    goalDeleted: 'Objectif supprimé (historique conservé)',
    confirmDeleteGoal: (n) => `Supprimer « ${n} » ?\nIl disparaîtra à partir d’aujourd’hui ; l’historique et les stats passés sont conservés.`,
    confirmDeleteMoment: (n, c) => (c ? `Supprimer le moment « ${n} » ?\nSes ${c} objectif(s) seront archivés (l’historique est conservé).` : `Supprimer le moment « ${n} » ?`),
    delete: 'Supprimer',
    thisMonth: 'Mois en cours',
    statsOf: (m) => `Stats · ${m}`, overview: 'Score du mois',
    noGoalsPeriod: 'Aucun objectif sur cette période', notStarted: 'Ce mois n’a pas encore commencé',
    checkedOver: (n) => `objectifs cochés sur ${n} jour${n > 1 ? 's' : ''} écoulé${n > 1 ? 's' : ''}`,
    msgPerfect: 'Mois parfait, 100 % sérieux 🔥', msgGreat: 'Très solide', msgOk: 'Pas mal, continue', msgLow: 'On se reprend',
    currentStreak: 'Série actuelle', streakSub: 'jours à 100 %', bestStreak: 'Meilleure série', bestSub: 'record',
    perGoal: 'Par objectif', noDataMonth: 'Pas encore de données ce mois-ci.',
    daysOf: (d, n) => `${d}/${n} jour${n > 1 ? 's' : ''}`, archived: 'archivé',
    goal: 'Objectif', name: 'Nom', moment: 'Moment de la journée', activeDays: 'Jours actifs', everyDay: 'Tous les jours',
    createdOn: (d) => `Créé le ${d}. Il ne compte qu’à partir de cette date.`,
    welcome: 'Bienvenue 👋', accountSync: 'Compte & synchronisation',
    syncNotConfigured: 'La synchronisation n’est pas encore configurée. Les données restent sur cet appareil.',
    syncNotConfiguredHelp: 'Renseignez SUPABASE_URL et SUPABASE_ANON_KEY en haut de <code>app.js</code> (voir le README).',
    signedInAs: 'Connecté :', lastSync: 'Dernière synchro', pending: (n) => `${n} modification(s) en attente d’envoi`,
    syncNow: 'Synchroniser maintenant', logout: 'Se déconnecter',
    logoutConfirm: 'Se déconnecter de cet appareil ? Vos données restent enregistrées dans votre compte.',
    emailSent: 'Un email a été envoyé à', loginAndroid: '<strong>Android / PC :</strong> cliquez simplement sur le lien de l’email.',
    loginIphone: '<strong>iPhone (app installée) :</strong> dans Mail, <em>appui long</em> sur le lien → <em>Copier le lien</em>, puis collez-le ci-dessous. (Si l’email contient un code à 6 chiffres, vous pouvez aussi le taper.)',
    pastePlaceholder: 'Coller le lien (ou le code)', validate: 'Valider', changeEmail: 'Changer d’email / renvoyer',
    loginIntro: 'Connectez-vous pour synchroniser vos objectifs entre téléphone et PC. Pas de mot de passe : vous recevez un lien par email. Une seule fois par appareil.',
    sendLink: 'Recevoir le lien', continueWithout: 'Continuer sans compte (pour l’instant)',
    backup: 'Sauvegarde', backupDesc: 'Téléchargez toutes vos données (moments, objectifs, historique) dans un fichier JSON.',
    export: 'Exporter mes données (JSON)', version: 'Version',
    pasteFullLink: 'Collez le lien complet reçu par email (ou le code)',
    invalidLink: 'Lien ou code invalide ou expiré : redemandez un email',
    error: 'Erreur',
    stLocal: 'Mode local (synchronisation non configurée)', stNoClient: 'Hors ligne : client Supabase non chargé',
    stSignedOut: 'Déconnecté : données conservées sur cet appareil', stNotSignedIn: 'Non connecté : données uniquement sur cet appareil',
    stOffline: 'Hors ligne : les modifications seront envoyées au retour du réseau', stRetry: 'Connexion impossible : nouvel essai automatique',
    stSyncing: 'Synchronisation…', stFirstSync: 'Première synchronisation…', stSynced: 'Synchronisé', stPending: 'Modifications en attente…',
    stError: 'Erreur de synchronisation', dataSynced: 'Données synchronisées ✓',
  },
};

/** Langue choisie sur cet appareil (anglais par défaut). */
let LANG = (() => {
  try { const l = localStorage.getItem(LANG_KEY); if (l && I18N[l]) return l; } catch (e) { /* stockage indisponible */ }
  return 'en';
})();

/** Texte traduit. Les entrées « fonction » reçoivent les arguments. */
function t(key, ...args) {
  const v = I18N[LANG][key] ?? I18N.en[key] ?? key;
  return typeof v === 'function' ? v(...args) : v;
}

const capitalize = (s) => s.charAt(0).toUpperCase() + s.slice(1);

/** Nom du mois dans la langue courante. */
const monthName = (m) => capitalize(new Date(2000, m, 1).toLocaleDateString(t('locale'), { month: 'long' }));

/** « Monday, November 30 » / « Lundi 30 novembre » */
const formatLongDate = (s) => capitalize(
  parseDk(s).toLocaleDateString(t('locale'), { weekday: 'long', day: 'numeric', month: 'long' })
);

/* =====================================================================
   3. ÉTAT LOCAL
   ---------------------------------------------------------------------
   state = {
     moments: [{ id, nom, ordre }],
     goals:   [{ id, moment_id, nom, ordre, jours_actifs, created_at, archived_at }],
     checks:  { "AAAA-MM-JJ": { goalId: true } }   (seules les coches vraies)
     outbox:  { clé: { table, kind, row, t } }      (modifs pas encore envoyées)
     meta:    { ownerId, pristine, lastSync, welcomeDone }
   }
   ===================================================================== */

function emptyState() {
  return {
    moments: [], goals: [], checks: {}, outbox: {},
    meta: { ownerId: null, pristine: true, lastSync: null, welcomeDone: false },
  };
}

function loadState() {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (raw) {
      const s = JSON.parse(raw);
      return { ...emptyState(), ...s, meta: { ...emptyState().meta, ...(s.meta || {}) } };
    }
  } catch (e) { console.warn('Lecture du stockage local impossible', e); }
  return null;
}

function saveState() {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); }
  catch (e) { console.warn('Écriture du stockage local impossible', e); }
}

/** Objectifs par défaut du premier lancement. */
function seedDefaults(s) {
  const now = new Date().toISOString();
  const plan = t('defaults'); // dans la langue de l'appareil au premier lancement
  plan.forEach(([nom, goals], i) => {
    const m = { id: uuid(), nom, ordre: i };
    s.moments.push(m);
    goals.forEach((g, j) => s.goals.push({
      id: uuid(), moment_id: m.id, nom: g, ordre: j,
      jours_actifs: null, created_at: now, archived_at: null,
    }));
  });
  return s;
}

let state = loadState() || seedDefaults(emptyState());

/** Met une modification en file d'attente pour Supabase (la plus récente gagne). */
function queue(table, kind, row) {
  const key = table === 'checks' ? `checks:${row.date}:${row.goal_id}` : `${table}:${row.id}`;
  state.outbox[key] = { table, kind, row: { ...row }, t: Date.now() + Math.random() };
}

/** Applique une opération de la file sur l'état local (utilisé après un téléchargement). */
function applyOp(op) {
  const { table, kind, row } = op;
  if (table === 'checks') { setCheckLocal(row.date, row.goal_id, row.checked); return; }
  const list = state[table];
  const i = list.findIndex((x) => x.id === row.id);
  if (kind === 'delete') { if (i >= 0) list.splice(i, 1); return; }
  if (i >= 0) list[i] = { ...row }; else list.push({ ...row });
}

function setCheckLocal(date, goalId, checked) {
  if (checked) {
    (state.checks[date] ||= {})[goalId] = true;
  } else if (state.checks[date]) {
    delete state.checks[date][goalId];
    if (!Object.keys(state.checks[date]).length) delete state.checks[date];
  }
}

/** À appeler après chaque action utilisateur : sauvegarde, ré-affiche, synchronise. */
function commit() {
  state.meta.pristine = false;
  saveState();
  render();
  scheduleSync();
}

/* =====================================================================
   4. RÈGLES MÉTIER
   ===================================================================== */

const byOrder = (a, b) => a.ordre - b.ordre || a.nom.localeCompare(b.nom);

const sortedMoments = () => [...state.moments].sort(byOrder);
const findGoal = (id) => state.goals.find((g) => g.id === id);
const findMoment = (id) => state.moments.find((m) => m.id === id);

/** Objectifs non archivés d'un moment, triés. */
const liveGoalsOf = (momentId) => state.goals
  .filter((g) => !g.archived_at && g.moment_id === momentId).sort(byOrder);

/**
 * Un objectif compte-t-il pour ce jour ?
 *  - pas avant sa date de création,
 *  - plus à partir du jour de son archivage,
 *  - seulement les jours de la semaine choisis (si précisés).
 */
function goalActiveOn(g, day) {
  if (tsToDk(g.created_at) > day) return false;
  if (g.archived_at && tsToDk(g.archived_at) <= day) return false;
  if (Array.isArray(g.jours_actifs) && g.jours_actifs.length
      && !g.jours_actifs.includes(isoWeekday(day))) return false;
  return true;
}

const isChecked = (day, goalId) => !!(state.checks[day] && state.checks[day][goalId]);

/** Score d'un jour : { done, total } sur les seuls objectifs actifs ce jour-là. */
function dayStats(day) {
  let done = 0, total = 0;
  for (const g of state.goals) {
    if (!goalActiveOn(g, day)) continue;
    total++;
    if (isChecked(day, g.id)) done++;
  }
  return { done, total };
}

/** Niveau de couleur d'un jour pour le calendrier. */
function dayLevel(day) {
  if (day > todayKey()) return 'future';
  const { done, total } = dayStats(day);
  if (!total) return 'none';
  const p = done / total;
  if (p === 0) return 'zero';
  if (p < 0.5) return 'low';
  if (p < 1) return 'mid';
  return 'full';
}

/** Statistiques d'un mois (jours écoulés uniquement). */
function monthStats(y, m) {
  const today = todayKey();
  const last = new Date(y, m + 1, 0).getDate();
  const perGoal = new Map(); // goalId → { done, total }
  let done = 0, total = 0, elapsed = 0;
  for (let d = 1; d <= last; d++) {
    const day = dk(new Date(y, m, d));
    if (day > today) break;
    let any = false; // on ne compte que les jours où au moins un objectif existait
    for (const g of state.goals) {
      if (!goalActiveOn(g, day)) continue;
      any = true;
      const c = isChecked(day, g.id);
      total++; if (c) done++;
      const pg = perGoal.get(g.id) || { done: 0, total: 0 };
      pg.total++; if (c) pg.done++;
      perGoal.set(g.id, pg);
    }
    if (any) elapsed++;
  }
  return { done, total, elapsed, perGoal };
}

/**
 * Séries de jours à 100 %.
 * Les jours sans objectif actif sont neutres (ne cassent pas la série).
 * Aujourd'hui n'est pas terminé : s'il n'est pas encore à 100 %, il ne casse pas la série.
 */
function streaks() {
  const today = todayKey();
  if (!state.goals.length) return { current: 0, best: 0 };
  let start = today;
  for (const g of state.goals) { const c = tsToDk(g.created_at); if (c < start) start = c; }

  let best = 0, run = 0;
  for (let day = start; day <= today; day = addDays(day, 1)) {
    const { done, total } = dayStats(day);
    if (!total) continue;
    if (done === total) { run++; best = Math.max(best, run); }
    else if (day !== today) run = 0;
  }
  // Série actuelle : en remontant depuis aujourd'hui.
  let current = 0;
  for (let day = today; day >= start; day = addDays(day, -1)) {
    const { done, total } = dayStats(day);
    if (!total) continue;
    if (done === total) current++;
    else if (day === today) continue;
    else break;
  }
  return { current, best };
}

/* =====================================================================
   5. ACTIONS UTILISATEUR
   ===================================================================== */

function toggleCheck(goalId, day) {
  const checked = !isChecked(day, goalId);
  setCheckLocal(day, goalId, checked);
  queue('checks', 'upsert', { date: day, goal_id: goalId, checked });
  commit();
}

function addGoal(momentId, nom) {
  nom = nom.trim();
  if (!nom) return;
  const list = liveGoalsOf(momentId);
  const g = {
    id: uuid(), moment_id: momentId, nom,
    ordre: list.length ? list[list.length - 1].ordre + 1 : 0,
    jours_actifs: null, created_at: new Date().toISOString(), archived_at: null,
  };
  state.goals.push(g);
  queue('goals', 'upsert', g);
  if (ui.day !== todayKey()) toast(t('addedFromToday'));
  commit();
}

function updateGoal(id, patch) {
  const g = findGoal(id);
  if (!g) return;
  Object.assign(g, patch);
  queue('goals', 'upsert', g);
  commit();
}

function renameGoal(id, nom) {
  nom = nom.trim();
  if (nom && findGoal(id)?.nom !== nom) updateGoal(id, { nom });
  else render();
}

/** Suppression = archivage : l'historique reste intact. */
async function deleteGoal(id) {
  const g = findGoal(id);
  if (!g) return false;
  const ok = await ask(t('confirmDeleteGoal', g.nom));
  if (!ok) return false;
  updateGoal(id, { archived_at: new Date().toISOString() });
  toast(t('goalDeleted'));
  return true;
}

/**
 * Place un objectif dans un moment, à une position donnée,
 * puis renumérote l'ordre des listes concernées.
 */
function placeGoal(id, momentId, index) {
  const g = findGoal(id);
  if (!g) return;
  const oldMoment = g.moment_id;
  const source = liveGoalsOf(oldMoment).filter((x) => x.id !== id);
  const target = oldMoment === momentId ? source : liveGoalsOf(momentId);
  index = Math.max(0, Math.min(index, target.length));
  target.splice(index, 0, g);
  g.moment_id = momentId;
  const renumber = (list) => list.forEach((x, i) => {
    if (x.ordre !== i || x === g) { x.ordre = i; queue('goals', 'upsert', x); }
  });
  renumber(target);
  if (source !== target) renumber(source);
  commit();
}

/** Flèche ↑/↓ : change l'ordre, ou passe au moment précédent/suivant aux extrémités. */
function moveGoal(id, dir) {
  const g = findGoal(id);
  const list = liveGoalsOf(g.moment_id);
  const idx = list.findIndex((x) => x.id === id);
  const j = idx + dir;
  if (j >= 0 && j < list.length) { placeGoal(id, g.moment_id, j); return; }
  const ms = sortedMoments();
  const mi = ms.findIndex((m) => m.id === g.moment_id);
  const next = ms[mi + dir];
  if (!next) return;
  placeGoal(id, next.id, dir < 0 ? Infinity : 0);
}

function addMoment(nom) {
  nom = nom.trim();
  if (!nom) return;
  const ms = sortedMoments();
  const m = { id: uuid(), nom, ordre: ms.length ? ms[ms.length - 1].ordre + 1 : 0 };
  state.moments.push(m);
  queue('moments', 'upsert', m);
  commit();
}

function renameMoment(id, nom) {
  const m = findMoment(id);
  nom = nom.trim();
  if (!m || !nom || m.nom === nom) { render(); return; }
  m.nom = nom;
  queue('moments', 'upsert', m);
  commit();
}

function moveMoment(id, dir) {
  const ms = sortedMoments();
  const i = ms.findIndex((m) => m.id === id);
  const j = i + dir;
  if (j < 0 || j >= ms.length) return;
  [ms[i], ms[j]] = [ms[j], ms[i]];
  ms.forEach((m, k) => { if (m.ordre !== k) { m.ordre = k; queue('moments', 'upsert', m); } });
  commit();
}

/** Supprime un moment : ses objectifs sont archivés (historique conservé). */
async function deleteMoment(id) {
  const m = findMoment(id);
  if (!m) return;
  const live = liveGoalsOf(id);
  if (!(await ask(t('confirmDeleteMoment', m.nom, live.length)))) return;
  const now = new Date().toISOString();
  // Tous les objectifs (même déjà archivés) sont détachés du moment avant sa suppression,
  // pour respecter la clé étrangère côté base.
  for (const g of state.goals) {
    if (g.moment_id !== id) continue;
    g.moment_id = null;
    if (!g.archived_at) g.archived_at = now;
    queue('goals', 'upsert', g);
  }
  state.moments = state.moments.filter((x) => x.id !== id);
  queue('moments', 'delete', { id });
  commit();
}

/** Téléchargement d'une sauvegarde JSON complète. */
function exportData() {
  const checks = [];
  for (const [date, map] of Object.entries(state.checks)) {
    for (const goal_id of Object.keys(map)) checks.push({ date, goal_id, checked: true });
  }
  checks.sort((a, b) => a.date.localeCompare(b.date));
  const data = {
    app: 'Mes Objectifs', version: APP_VERSION, exported_at: new Date().toISOString(),
    moments: sortedMoments(), goals: state.goals, checks,
  };
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `mes-objectifs-${todayKey()}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/* =====================================================================
   6. SYNCHRONISATION SUPABASE
   ---------------------------------------------------------------------
   Principe « local d'abord » :
     - chaque action modifie l'état local et ajoute une opération dans
       la file d'attente (outbox) ;
     - dès qu'on est en ligne et connecté : on ENVOIE la file, puis on
       RÉCUPÈRE toutes les données du serveur, qui deviennent la référence
       (les opérations éventuellement encore en attente sont ré-appliquées).
   ===================================================================== */

const syncEnabled = () => !SUPABASE_URL.includes('COLLE_ICI') && !SUPABASE_ANON_KEY.includes('COLLE_ICI')
  && typeof window.supabase !== 'undefined';

let sb = null;          // client Supabase
let session = null;     // session de connexion courante
let syncing = false;
let syncAgain = false;
// L'état est stocké sous forme de clé de traduction, pour suivre le changement de langue.
let syncStatus = { kind: 'local', key: 'stLocal', detail: '' };
let syncTimer = null;

const syncLabel = () => t(syncStatus.key) + (syncStatus.detail ? ` : ${syncStatus.detail}` : '');

function setSyncStatus(kind, key, detail = '') {
  syncStatus = { kind, key, detail };
  const dot = $('#sync-dot');
  dot.className = `sync-dot ${kind}`;
  dot.title = syncLabel();
  if ($('#dlg-settings').open) renderSettings();
}

function scheduleSync(delay = 800) {
  if (!session) return;
  clearTimeout(syncTimer);
  syncTimer = setTimeout(syncNow, delay);
}

/** Une erreur renvoyée par la base (≠ erreur réseau) ? */
const isDbError = (e) => e && typeof e.code === 'string' && e.code.length > 0;

/** Lit toute une table (par pages de 1000 lignes, limite de Supabase). */
async function fetchAll(table, build) {
  const size = 1000;
  const all = [];
  for (let from = 0; ; from += size) {
    const { data, error } = await build(sb.from(table).select('*')).range(from, from + size - 1);
    if (error) throw error;
    all.push(...data);
    if (data.length < size) break;
  }
  return all;
}

async function pullRemote() {
  const [moments, goals, checks] = await Promise.all([
    fetchAll('moments', (q) => q.order('id')),
    fetchAll('goals', (q) => q.order('id')),
    fetchAll('checks', (q) => q.eq('checked', true).order('date').order('goal_id')),
  ]);
  return { moments, goals, checks };
}

/** Remplace l'état local par celui du serveur, puis ré-applique ce qui reste à envoyer. */
function applyRemote(r) {
  state.moments = r.moments.map(({ id, nom, ordre }) => ({ id, nom, ordre }));
  state.goals = r.goals.map(({ id, moment_id, nom, ordre, jours_actifs, created_at, archived_at }) => (
    { id, moment_id, nom, ordre, jours_actifs, created_at, archived_at }));
  state.checks = {};
  for (const c of r.checks) setCheckLocal(c.date, c.goal_id, true);
  Object.values(state.outbox).forEach(applyOp);
}

/** Transforme une opération en ligne à envoyer à la base. */
function toRow(op, uid) {
  const r = op.row;
  if (op.table === 'moments') return { id: r.id, user_id: uid, nom: r.nom, ordre: r.ordre };
  if (op.table === 'goals') {
    return {
      id: r.id, user_id: uid, moment_id: r.moment_id, nom: r.nom, ordre: r.ordre,
      jours_actifs: r.jours_actifs, created_at: r.created_at, archived_at: r.archived_at,
    };
  }
  return { user_id: uid, date: r.date, goal_id: r.goal_id, checked: r.checked };
}

/**
 * Envoie un lot. En cas d'erreur de base (ex. clé étrangère après une
 * suppression faite sur un autre appareil), on réessaie ligne par ligne
 * et on corrige / ignore les lignes impossibles pour ne jamais bloquer la file.
 */
async function sendBatch(table, rows) {
  if (!rows.length) return;
  const opts = table === 'checks' ? { onConflict: 'user_id,date,goal_id' } : undefined;
  const { error } = await sb.from(table).upsert(rows, opts);
  if (!error) return;
  if (!isDbError(error)) throw error; // problème réseau → on réessaiera plus tard
  for (const row of rows) {
    let { error: e } = await sb.from(table).upsert(row, opts);
    if (e && !isDbError(e)) throw e;
    if (e && e.code === '23503' && table === 'goals') {
      ({ error: e } = await sb.from(table).upsert({ ...row, moment_id: null }, opts));
    }
    if (e) console.warn(`Ligne ignorée (${table})`, row, e);
  }
}

/** Envoie toute la file d'attente, dans un ordre qui respecte les dépendances. */
async function flushOutbox() {
  const entries = Object.entries(state.outbox);
  if (!entries.length) return;
  const uid = session.user.id;
  const pick = (table, kind) => entries.filter(([, op]) => op.table === table && op.kind === kind)
    .map(([, op]) => toRow(op, uid));

  await sendBatch('moments', pick('moments', 'upsert'));
  await sendBatch('goals', pick('goals', 'upsert'));
  await sendBatch('checks', pick('checks', 'upsert'));
  const delIds = pick('moments', 'delete').map((r) => r.id);
  if (delIds.length) {
    const { error } = await sb.from('moments').delete().in('id', delIds);
    if (error && !isDbError(error)) throw error;
  }
  // On retire de la file uniquement ce qui a été envoyé (et pas modifié entre-temps).
  for (const [key, op] of entries) {
    if (state.outbox[key] && state.outbox[key].t === op.t) delete state.outbox[key];
  }
  saveState();
}

/** Synchronisation complète : envoi puis récupération. */
async function syncNow() {
  if (!sb || !session) return;
  if (!navigator.onLine) { setSyncStatus('offline', 'stOffline'); return; }
  if (syncing) { syncAgain = true; return; }
  syncing = true;
  let failed = false;
  setSyncStatus('busy', 'stSyncing');
  try {
    await flushOutbox();
    const remote = await pullRemote();
    applyRemote(remote);
    state.meta.lastSync = Date.now();
    saveState();
    render({ background: true });
    const pending = Object.keys(state.outbox).length;
    setSyncStatus(pending ? 'busy' : 'ok', pending ? 'stPending' : 'stSynced');
  } catch (e) {
    console.error(e);
    failed = true;
    if (isDbError(e)) setSyncStatus('error', 'stError', e.message || String(e));
    else setSyncStatus('offline', 'stRetry');
  } finally {
    syncing = false;
    // Nouvel essai : rapide si des modifs sont arrivées pendant la synchro, espacé après un échec.
    if (syncAgain || Object.keys(state.outbox).length) { syncAgain = false; scheduleSync(failed ? 30000 : 1500); }
  }
}

/** Ajoute TOUTES les données locales à la file (première connexion d'un appareil). */
function queueSnapshot() {
  state.moments.forEach((m) => queue('moments', 'upsert', m));
  state.goals.forEach((g) => queue('goals', 'upsert', g));
  for (const [date, map] of Object.entries(state.checks)) {
    for (const goal_id of Object.keys(map)) queue('checks', 'upsert', { date, goal_id, checked: true });
  }
}

/**
 * Appelé quand une session est disponible.
 * Première connexion de ce compte sur cet appareil :
 *   - si le compte est vide côté serveur → on y envoie les données locales ;
 *   - si l'appareil n'a encore rien de personnel → on prend les données du serveur ;
 *   - sinon → on fusionne (envoi des données locales puis récupération).
 */
let handlingSession = false;
async function handleSession() {
  if (handlingSession) return;
  const uid = session.user.id;
  if (state.meta.ownerId === uid) { syncNow(); return; }
  if (!navigator.onLine) { setSyncStatus('offline', 'stOffline'); return; }

  handlingSession = true;
  setSyncStatus('busy', 'stFirstSync');
  try {
    if (state.meta.ownerId && state.meta.ownerId !== uid) {
      // Un autre compte était utilisé sur cet appareil : on repart de zéro.
      state = seedDefaults(emptyState());
      state.meta.welcomeDone = true;
    }
    const remote = await pullRemote();
    const remoteEmpty = !remote.moments.length && !remote.goals.length;
    if (!remoteEmpty && state.meta.pristine) {
      state.outbox = {};
      applyRemote(remote);
      state.meta.ownerId = uid;
      state.meta.lastSync = Date.now();
      saveState();
      render({ background: true });
      setSyncStatus('ok', 'stSynced');
    } else {
      state.outbox = {};
      queueSnapshot();
      state.meta.ownerId = uid;
      saveState();
      handlingSession = false;
      await syncNow();
    }
    toast(t('dataSynced'));
  } catch (e) {
    console.error(e);
    setSyncStatus('error', 'stError', e.message || String(e));
  } finally {
    handlingSession = false;
  }
}

/** Initialise Supabase et écoute les changements de session. */
async function initSupabase() {
  if (!syncEnabled()) {
    setSyncStatus('local', typeof window.supabase === 'undefined' && !SUPABASE_URL.includes('COLLE_ICI') ? 'stNoClient' : 'stLocal');
    return;
  }
  sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
  });
  sb.auth.onAuthStateChange((event, s) => {
    session = s;
    // Ne pas appeler Supabase directement dans ce rappel (recommandation officielle).
    if (s && (event === 'SIGNED_IN' || event === 'INITIAL_SESSION')) {
      setTimeout(() => {
        if ($('#dlg-settings').open && loginStep.stage !== 'idle') { loginStep = { stage: 'idle' }; $('#dlg-settings').close(); }
        handleSession();
      }, 0);
    }
    if (event === 'SIGNED_OUT') setSyncStatus('local', 'stSignedOut');
  });
  const { data } = await sb.auth.getSession();
  session = data.session;
  // Nettoie l'URL après un retour de lien magique.
  if (location.hash.includes('access_token') || location.search.includes('code=')) {
    history.replaceState(null, '', location.pathname);
  }
  if (!session) {
    setSyncStatus('local', 'stNotSignedIn');
    if (!state.meta.welcomeDone) openSettings();
  }
}

/* =====================================================================
   7. RENDU
   ===================================================================== */

/** État de l'interface (non sauvegardé). */
const ui = {
  day: todayKey(),          // jour affiché dans l'écran « Aujourd'hui »
  month: { y: new Date().getFullYear(), m: new Date().getMonth() }, // mois du calendrier/stats
  edit: false,              // mode édition des objectifs
  adding: null,             // id du moment dont le champ « Ajouter » est ouvert
  addingMoment: false,      // champ « Ajouter un moment » ouvert
  tab: 'today',
  goalSheet: null,          // id de l'objectif ouvert dans la fenêtre d'options
  focusAdd: false,          // donner le focus au champ d'ajout au prochain rendu
  justChecked: null,        // id de l'objectif qui vient d'être coché (petite animation)
};

const isDesktop = () => window.matchMedia('(min-width: 1024px)').matches;

/**
 * Ré-affiche tous les écrans.
 * Un rendu « en arrière-plan » (après une synchro) est reporté si
 * l'utilisateur est en train de taper dans un champ.
 */
let renderPending = false;
function render(opts = {}) {
  const active = document.activeElement;
  if (opts.background && active && active.tagName === 'INPUT' && $('#app').contains(active)) {
    renderPending = true;
    return;
  }
  renderPending = false;
  renderChrome();
  renderToday();
  renderCalendar();
  renderStats();
  if (ui.goalSheet && $('#dlg-goal').open) renderGoalSheet();
  if (!opts.background && $('#dlg-settings').open) renderSettings();
  ui.justChecked = null;
}

/** Textes fixes de la page (titre, onglets, sélecteur de langue). */
function renderChrome() {
  document.documentElement.lang = LANG;
  document.title = t('appName');
  $('#brand-name').textContent = t('appName');
  document.querySelectorAll('[data-i18n]').forEach((el) => { el.textContent = t(el.dataset.i18n); });
  document.querySelectorAll('[data-i18n-aria]').forEach((el) => { el.setAttribute('aria-label', t(el.dataset.i18nAria)); });
  document.querySelectorAll('.lang-switch button').forEach((b) => {
    b.classList.toggle('on', b.dataset.lang === LANG);
    b.setAttribute('aria-pressed', b.dataset.lang === LANG);
  });
  const dot = $('#sync-dot');
  dot.className = `sync-dot ${syncStatus.kind}`;
  dot.title = syncLabel();
}

/** Change la langue de l'interface (mémorisée sur cet appareil). */
function setLang(lang) {
  if (!I18N[lang] || lang === LANG) return;
  LANG = lang;
  try { localStorage.setItem(LANG_KEY, lang); } catch (e) { /* stockage indisponible */ }
  render();
}

/* ---------- Icônes SVG (petites, inline) ---------- */
const ICON = {
  left: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  right: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  up: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 15l6-6 6 6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  down: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  check: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  more: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="1.8" fill="currentColor"/><circle cx="12" cy="12" r="1.8" fill="currentColor"/><circle cx="19" cy="12" r="1.8" fill="currentColor"/></svg>',
  trash: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  pencil: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16v4zM14 6l4 4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  close: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>',
  plus: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>',
};

/** Résumé des jours actifs : « Mon · Wed · Fri ». */
function daysLabel(g) {
  if (!Array.isArray(g.jours_actifs) || !g.jours_actifs.length || g.jours_actifs.length === 7) return '';
  const names = t('dayShort');
  return [...g.jours_actifs].sort().map((d) => names[d - 1]).join(' · ');
}

/** Couleur selon un pourcentage (mêmes seuils que le calendrier). */
const pctColor = (p) => (p >= 100 ? 'var(--full)' : p >= 50 ? 'var(--mid)' : p > 0 ? 'var(--low-strong)' : 'var(--zero)');

/** Anneau SVG dessiné à la main : un cercle de fond + un arc proportionnel. */
function ring(pct, size, stroke, inner = '', color = null) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const dash = Math.max(0, Math.min(1, pct / 100)) * c;
  const h = size / 2;
  return `<svg class="ring" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" role="img" aria-label="${Math.round(pct)} %">
    <circle cx="${h}" cy="${h}" r="${r}" fill="none" stroke="var(--track)" stroke-width="${stroke}"/>
    ${pct > 0 ? `<circle cx="${h}" cy="${h}" r="${r}" fill="none" stroke="${color || pctColor(pct)}" stroke-width="${stroke}"
      stroke-linecap="round" stroke-dasharray="${dash} ${c}" transform="rotate(-90 ${h} ${h})"/>` : ''}
    ${inner}
  </svg>`;
}

/* ---------- Écran 1 : Aujourd'hui ---------- */
function renderToday() {
  const day = ui.day;
  const today = todayKey();
  const { done, total } = dayStats(day);
  const pct = total ? Math.round((done / total) * 100) : 0;

  // Moments à afficher (+ un groupe « Sans moment » si des objectifs actifs n'en ont plus).
  const groups = sortedMoments().map((m) => ({ moment: m, goals: liveGoalsOf(m.id) }));
  const orphans = state.goals.filter((g) => !g.archived_at && !findMoment(g.moment_id));
  if (orphans.length) groups.push({ moment: null, goals: orphans.sort(byOrder) });

  let eyebrow;
  if (day === today) eyebrow = `<span class="eyebrow">${t('today')}</span>`;
  else if (day === addDays(today, -1)) eyebrow = `<span class="eyebrow">${t('yesterday')}</span> · <button class="link" data-action="go-today">${t('backToToday')}</button>`;
  else eyebrow = `<button class="link" data-action="go-today">${t('backToToday')}</button>`;

  const status = !total ? t('noGoalsToday') : pct === 100 ? t('allDone') : t('goalsDone', done, total);

  let html = `
    <div class="day-nav">
      <button class="icon-btn round" data-action="prev-day" aria-label="${t('prevDay')}">${ICON.left}</button>
      <div class="day-title">
        <div class="day-sub">${eyebrow}</div>
        <h1>${esc(formatLongDate(day))}</h1>
      </div>
      <button class="icon-btn round" data-action="next-day" aria-label="${t('nextDay')}" ${day >= today ? 'disabled' : ''}>${ICON.right}</button>
    </div>

    <div class="hero ${pct === 100 && total ? 'complete' : ''}">
      <div class="hero-main">
        <div class="hero-pct">${pct}<span>%</span></div>
        <div class="hero-sub">${status}</div>
        <div class="progress-track" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100"><span style="width:${pct}%"></span></div>
        <div class="hero-count"><strong>${done}/${total}</strong> — ${pct} %</div>
      </div>
      <div class="hero-ring">${ring(pct, 92, 9, '', pct === 100 ? 'var(--full)' : 'var(--accent)')}</div>
    </div>

    <div class="toolbar">
      <button class="pill ${ui.edit ? 'active' : ''}" data-action="toggle-edit">
        ${ui.edit ? `${ICON.check} ${t('done')}` : `${ICON.pencil} ${t('edit')}`}
      </button>
    </div>`;

  for (const { moment, goals } of groups) {
    const mid = moment ? moment.id : '';
    // Hors mode édition : seuls les objectifs actifs ce jour-là.
    const shown = ui.edit ? goals : goals.filter((g) => goalActiveOn(g, day));
    const items = shown.map((g) => renderGoalRow(g, day)).join('');
    const doneHere = shown.filter((g) => isChecked(day, g.id)).length;

    html += `<section class="moment">
      <header class="moment-head">
        ${ui.edit && moment ? `
          <input class="inline-input moment-name" data-rename-moment="${mid}" value="${esc(moment.nom)}" aria-label="${t('momentName')}" enterkeyhint="done">
          <div class="mini-actions">
            <button class="icon-btn" data-action="moment-up" data-id="${mid}" aria-label="${t('moveUp')}">${ICON.up}</button>
            <button class="icon-btn" data-action="moment-down" data-id="${mid}" aria-label="${t('moveDown')}">${ICON.down}</button>
            <button class="icon-btn danger" data-action="moment-delete" data-id="${mid}" aria-label="${t('deleteMoment')}">${ICON.trash}</button>
          </div>`
        : `<h2>${esc(moment ? moment.nom : t('noMoment'))}</h2>
           ${shown.length ? `<span class="moment-count">${doneHere}/${shown.length}</span>` : ''}`}
      </header>
      <ul class="goals">${items || (ui.edit ? '' : `<li class="empty">${t('nothingPlanned')}</li>`)}</ul>
      ${moment ? renderAddGoal(mid) : ''}
    </section>`;
  }

  if (ui.edit) {
    html += ui.addingMoment
      ? `<form class="add-form add-moment" data-form="add-moment">
          <input id="add-moment-input" class="inline-input" placeholder="${t('momentPlaceholder')}" enterkeyhint="done" autocomplete="off">
          <button class="btn btn-primary">${t('addBtn')}</button>
          <button type="button" class="icon-btn" data-action="cancel-add-moment" aria-label="${t('cancel')}">${ICON.close}</button>
        </form>`
      : `<button class="btn btn-dashed full" data-action="add-moment">${t('addMoment')}</button>`;
    html += `<p class="hint">${t('hint')}</p>`;
  }

  $('#view-today').innerHTML = html;

  // Focus uniquement juste après l'ouverture d'un champ ou un ajout (évite d'ouvrir le clavier à chaque coche).
  if (ui.focusAdd) {
    ui.focusAdd = false;
    if (ui.adding) $(`#add-input-${CSS.escape(ui.adding)}`)?.focus();
    if (ui.addingMoment) $('#add-moment-input')?.focus();
  }
}

function renderGoalRow(g, day) {
  const active = goalActiveOn(g, day);
  const checked = isChecked(day, g.id);
  const tag = daysLabel(g);
  if (ui.edit) {
    return `<li class="goal editing ${active ? '' : 'inactive'}">
      <input class="inline-input" data-rename-goal="${g.id}" value="${esc(g.nom)}" aria-label="${t('goalName')}" enterkeyhint="done">
      <div class="mini-actions">
        <button class="icon-btn" data-action="goal-up" data-id="${g.id}" aria-label="${t('moveUp')}">${ICON.up}</button>
        <button class="icon-btn" data-action="goal-down" data-id="${g.id}" aria-label="${t('moveDown')}">${ICON.down}</button>
        <button class="icon-btn" data-action="goal-menu" data-id="${g.id}" aria-label="${t('options')}">${ICON.more}</button>
      </div>
      ${tag || !active ? `<div class="goal-meta">${tag ? esc(tag) : ''}${!active ? `${tag ? ' · ' : ''}${t('inactiveDay')}` : ''}</div>` : ''}
    </li>`;
  }
  return `<li class="goal ${checked ? 'done' : ''} ${ui.justChecked === g.id && checked ? 'pop' : ''}">
    <button class="goal-check" data-action="toggle" data-id="${g.id}" role="checkbox" aria-checked="${checked}">
      <span class="box">${ICON.check}</span>
      <span class="goal-text">
        <span class="goal-name">${esc(g.nom)}</span>
        ${tag ? `<span class="goal-meta">${esc(tag)}</span>` : ''}
      </span>
    </button>
  </li>`;
}

function renderAddGoal(mid) {
  if (ui.adding === mid) {
    return `<form class="add-form" data-form="add-goal" data-moment="${mid}">
      <input id="add-input-${mid}" class="inline-input" placeholder="${t('goalName')}" enterkeyhint="done" autocomplete="off">
      <button class="btn btn-primary">${t('ok')}</button>
      <button type="button" class="icon-btn" data-action="cancel-add" aria-label="${t('close')}">${ICON.close}</button>
    </form>`;
  }
  return `<button class="add-btn" data-action="add-goal" data-moment="${mid}">${t('add')}</button>`;
}

/* ---------- Écran 2 : Calendrier ---------- */
function renderCalendar() {
  const { y, m } = ui.month;
  const first = new Date(y, m, 1);
  const offset = (first.getDay() + 6) % 7; // lundi en premier
  const days = new Date(y, m + 1, 0).getDate();
  const today = todayKey();
  const now = new Date();
  const isCurrentMonth = y === now.getFullYear() && m === now.getMonth();

  let cells = t('dayLetters').map((l) => `<div class="cal-head">${l}</div>`).join('');
  for (let i = 0; i < offset; i++) cells += '<div class="cal-empty"></div>';
  for (let d = 1; d <= days; d++) {
    const day = dk(new Date(y, m, d));
    const lvl = dayLevel(day);
    const { done, total } = lvl === 'future' ? { done: 0, total: 0 } : dayStats(day);
    const label = lvl === 'future' ? `${d}` : `${d} — ${done}/${total}`;
    cells += `<button class="cal-day lvl-${lvl} ${day === today ? 'today' : ''} ${day === ui.day ? 'selected' : ''}"
      data-action="open-day" data-day="${day}" ${lvl === 'future' ? 'disabled' : ''} aria-label="${label}">${d}</button>`;
  }

  $('#view-calendar').innerHTML = `
    <div class="month-nav">
      <button class="icon-btn round" data-action="prev-month" aria-label="‹">${ICON.left}</button>
      <div class="month-title">
        <h2>${monthName(m)}</h2>
        <div class="day-sub">${isCurrentMonth ? y : `${y} · <button class="link" data-action="this-month">${t('thisMonth')}</button>`}</div>
      </div>
      <button class="icon-btn round" data-action="next-month" aria-label="›">${ICON.right}</button>
    </div>
    <div class="card">
      <div class="cal-grid">${cells}</div>
      <div class="legend">
        <span><i class="lvl-zero"></i>0%</span>
        <span><i class="lvl-low"></i>1–49%</span>
        <span><i class="lvl-mid"></i>50–99%</span>
        <span><i class="lvl-full"></i>100%</span>
      </div>
    </div>`;
}

/* ---------- Écran 3 : Statistiques ---------- */
function monthMessage(p) {
  if (p >= 100) return t('msgPerfect');
  if (p >= 80) return t('msgGreat');
  if (p >= 50) return t('msgOk');
  return t('msgLow');
}

function renderStats() {
  const { y, m } = ui.month;
  const st = monthStats(y, m);
  const s = streaks();
  const label = `${monthName(m)} ${y}`;

  let main;
  if (!st.total) {
    main = `<div class="donut-wrap">${ring(0, 200, 16,
      `<text x="100" y="112" text-anchor="middle" class="ring-big muted">—</text>`)}
      <p class="donut-msg muted">${st.elapsed ? t('noGoalsPeriod') : t('notStarted')}</p></div>`;
  } else {
    const p = (st.done / st.total) * 100;
    main = `<div class="donut-wrap">
      ${ring(p, 200, 16, `<text x="100" y="106" text-anchor="middle" class="ring-big">${Math.round(p)}%</text>
        <text x="100" y="134" text-anchor="middle" class="ring-small">${st.done} / ${st.total}</text>`)}
      <p class="donut-msg">${monthMessage(p)}</p>
      <p class="muted small">${t('checkedOver', st.elapsed)}</p>
    </div>`;
  }

  // Un petit anneau par objectif ayant compté au moins un jour ce mois-ci.
  const goals = state.goals.filter((g) => st.perGoal.has(g.id)).sort((a, b) => {
    const ma = findMoment(a.moment_id)?.ordre ?? 99, mb = findMoment(b.moment_id)?.ordre ?? 99;
    return (a.archived_at ? 1 : 0) - (b.archived_at ? 1 : 0) || ma - mb || a.ordre - b.ordre;
  });
  const goalRings = goals.map((g) => {
    const { done, total } = st.perGoal.get(g.id);
    const p = (done / total) * 100;
    return `<div class="goal-stat ${g.archived_at ? 'archived' : ''}">
      ${ring(p, 58, 7, `<text x="29" y="33.5" text-anchor="middle" class="ring-mini">${Math.round(p)}%</text>`)}
      <div class="goal-stat-text">
        <div class="goal-stat-name">${esc(g.nom)}${g.archived_at ? ` <span class="badge">${t('archived')}</span>` : ''}</div>
        <div class="muted small">${t('daysOf', done, total)}</div>
      </div>
    </div>`;
  }).join('');

  $('#view-stats').innerHTML = `
    <div class="month-nav stats-nav">
      <button class="icon-btn round" data-action="prev-month" aria-label="‹">${ICON.left}</button>
      <div class="month-title">
        <h2>${t('overview')}</h2>
        <div class="day-sub">${label}</div>
      </div>
      <button class="icon-btn round" data-action="next-month" aria-label="›">${ICON.right}</button>
    </div>
    <div class="card">${main}</div>
    <div class="streaks">
      <div class="tile"><div class="tile-label">${t('currentStreak')}</div><div class="tile-num">${s.current}<span>🔥</span></div><div class="muted small">${t('streakSub')}</div></div>
      <div class="tile"><div class="tile-label">${t('bestStreak')}</div><div class="tile-num">${s.best}<span>🏆</span></div><div class="muted small">${t('bestSub')}</div></div>
    </div>
    <h3 class="section-title">${t('perGoal')}</h3>
    <div class="goal-stats">${goalRings || `<p class="muted">${t('noDataMonth')}</p>`}</div>`;
}

/* ---------- Fenêtre : options d'un objectif ---------- */
function openGoalSheet(id) {
  ui.goalSheet = id;
  renderGoalSheet();
  $('#dlg-goal').showModal();
}

function renderGoalSheet() {
  const g = findGoal(ui.goalSheet);
  if (!g) { $('#dlg-goal').close(); return; }
  const days = Array.isArray(g.jours_actifs) && g.jours_actifs.length ? g.jours_actifs : null;
  const options = sortedMoments().map((m) => `<option value="${m.id}" ${m.id === g.moment_id ? 'selected' : ''}>${esc(m.nom)}</option>`).join('');
  $('#goal-body').innerHTML = `
    <div class="sheet-head">
      <h2>${t('goal')}</h2>
      <button class="icon-btn" data-action="close-dialog" aria-label="${t('close')}">${ICON.close}</button>
    </div>
    <label class="field">${t('name')}
      <input class="inline-input" data-rename-goal="${g.id}" value="${esc(g.nom)}" enterkeyhint="done">
    </label>
    <label class="field">${t('moment')}
      <select class="inline-input" data-goal-moment="${g.id}">${options}</select>
    </label>
    <div class="field">${t('activeDays')}
      <div class="chips">
        <button class="chip ${days ? '' : 'on'}" data-action="days-all" data-id="${g.id}">${t('everyDay')}</button>
        ${t('dayShort').map((d, i) => `<button class="chip ${days && days.includes(i + 1) ? 'on' : ''}" data-action="days-toggle" data-id="${g.id}" data-day="${i + 1}">${d}</button>`).join('')}
      </div>
    </div>
    <p class="muted small">${t('createdOn', esc(parseDk(tsToDk(g.created_at)).toLocaleDateString(t('locale'))))}</p>
    <div class="row-end">
      <button class="btn btn-danger" data-action="goal-delete" data-id="${g.id}">${ICON.trash} ${t('delete')}</button>
      <button class="btn btn-primary" data-action="close-dialog">${t('ok')}</button>
    </div>`;
}

/** Active / désactive un jour de la semaine pour un objectif. */
function toggleGoalDay(id, d) {
  const g = findGoal(id);
  let days = Array.isArray(g.jours_actifs) && g.jours_actifs.length ? [...g.jours_actifs] : [];
  days = days.includes(d) ? days.filter((x) => x !== d) : [...days, d].sort();
  // Aucun jour ou les 7 jours = « tous les jours ».
  updateGoal(id, { jours_actifs: days.length && days.length < 7 ? days : null });
}

/* ---------- Fenêtre : réglages & connexion ---------- */
let loginStep = { stage: 'idle' }; // idle | sent

function openSettings() {
  renderSettings();
  const dlg = $('#dlg-settings');
  if (!dlg.open) dlg.showModal();
}

function renderSettings() {
  const pending = Object.keys(state.outbox).length;
  let account;
  if (!syncEnabled()) {
    const configured = !SUPABASE_URL.includes('COLLE_ICI');
    account = configured
      ? `<p class="muted small"><span class="sync-dot inline offline"></span> ${t('stNoClient')}</p>`
      : `<p>${t('syncNotConfigured')}</p>
      <p class="muted small">${t('syncNotConfiguredHelp')}</p>`;
  } else if (session) {
    account = `<p>${t('signedInAs')} <strong>${esc(session.user.email)}</strong></p>
      <p class="muted small"><span class="sync-dot inline ${syncStatus.kind}"></span> ${esc(syncLabel())}
      ${state.meta.lastSync ? `<br>${t('lastSync')} : ${new Date(state.meta.lastSync).toLocaleString(t('locale'))}` : ''}
      ${pending ? `<br>${t('pending', pending)}` : ''}</p>
      <div class="row">
        <button class="btn" data-action="sync-now">${t('syncNow')}</button>
        <button class="btn btn-ghost" data-action="logout">${t('logout')}</button>
      </div>`;
  } else if (loginStep.stage === 'sent') {
    account = `<p>${t('emailSent')} <strong>${esc(loginStep.email)}</strong>.</p>
      <p class="small">${t('loginAndroid')}</p>
      <p class="small">${t('loginIphone')}</p>
      <form data-form="otp" class="row">
        <input class="inline-input" name="code" autocomplete="one-time-code" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="${t('pastePlaceholder')}" required>
        <button class="btn btn-primary">${t('validate')}</button>
      </form>
      <button class="link" data-action="login-restart">${t('changeEmail')}</button>`;
  } else {
    account = `<p>${t('loginIntro')}</p>
      <form data-form="login" class="row">
        <input class="inline-input" name="email" type="email" autocomplete="email" placeholder="you@example.com" required>
        <button class="btn btn-primary">${t('sendLink')}</button>
      </form>`;
  }

  const welcome = !state.meta.welcomeDone && !session && syncEnabled();
  $('#settings-body').innerHTML = `
    <div class="sheet-head">
      <h2>${welcome ? t('welcome') : t('settings')}</h2>
      <button class="icon-btn" data-action="close-dialog" aria-label="${t('close')}">${ICON.close}</button>
    </div>
    <h3 class="section-title">${t('language')}</h3>
    <div class="lang-switch big" role="group" aria-label="${t('language')}">
      <button data-action="lang" data-lang="en" class="${LANG === 'en' ? 'on' : ''}">English</button>
      <button data-action="lang" data-lang="fr" class="${LANG === 'fr' ? 'on' : ''}">Français</button>
    </div>
    <h3 class="section-title">${t('accountSync')}</h3>
    ${account}
    ${welcome ? `<button class="btn btn-ghost full" data-action="close-dialog">${t('continueWithout')}</button>` : `
    <h3 class="section-title">${t('backup')}</h3>
    <p class="muted small">${t('backupDesc')}</p>
    <button class="btn" data-action="export">${t('export')}</button>
    <p class="muted small about">${t('appName')} · ${t('version')} ${APP_VERSION}</p>`}`;
}

async function sendMagicLink(email) {
  const redirect = location.origin + location.pathname;
  const { error } = await sb.auth.signInWithOtp({ email, options: { emailRedirectTo: redirect } });
  if (error) { toast(`${t('error')} : ${error.message}`); return; }
  loginStep = { stage: 'sent', email };
  renderSettings();
}

/**
 * Connexion sans ouvrir le lien dans le navigateur :
 *  - soit un code à 6 chiffres (si l'email en contient un),
 *  - soit le lien de l'email collé tel quel : on en extrait le jeton
 *    (paramètre « token ») et on le vérifie directement depuis l'app.
 * Indispensable sur iPhone, où l'app installée ne partage pas la session de Safari.
 */
async function verifyCode(input) {
  const value = input.trim();
  let error;
  if (/^\d{6,10}$/.test(value)) {
    ({ error } = await sb.auth.verifyOtp({ email: loginStep.email, token: value, type: 'email' }));
  } else {
    let url = null;
    try { url = new URL(value); } catch (e) { /* pas un lien */ }
    const tokenHash = url && (url.searchParams.get('token') || url.searchParams.get('token_hash'));
    if (!tokenHash) { toast(t('pasteFullLink')); return; }
    const linkType = url.searchParams.get('type');
    // Le type du lien (magiclink ou signup) d'abord, puis « email » en secours.
    const types = [...new Set([linkType === 'signup' ? 'signup' : 'magiclink', 'email'])];
    for (const type of types) {
      ({ error } = await sb.auth.verifyOtp({ token_hash: tokenHash, type }));
      if (!error) break;
    }
  }
  if (error) { toast(t('invalidLink')); return; }
  loginStep = { stage: 'idle' };
  $('#dlg-settings').close();
}

/* =====================================================================
   8. ÉVÉNEMENTS + DÉMARRAGE
   ===================================================================== */

function setTab(tab) {
  ui.tab = tab;
  document.body.dataset.tab = tab;
  document.querySelectorAll('.tab').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
  window.scrollTo(0, 0);
}

function setDay(day) {
  ui.day = day;
  const d = parseDk(day);
  ui.month = { y: d.getFullYear(), m: d.getMonth() };
  ui.adding = null;
  render();
}

function shiftMonth(n) {
  const d = new Date(ui.month.y, ui.month.m + n, 1);
  ui.month = { y: d.getFullYear(), m: d.getMonth() };
  render();
}

/** Tous les clics passent par ici (délégation d'événements via data-action). */
document.addEventListener('click', async (e) => {
  const btn = e.target.closest('[data-action]');
  if (!btn || btn.disabled) return;
  const { action, id } = btn.dataset;

  switch (action) {
    case 'toggle':
      ui.justChecked = id;
      toggleCheck(id, ui.day);
      if (navigator.vibrate) navigator.vibrate(8);
      break;
    case 'prev-day': setDay(addDays(ui.day, -1)); break;
    case 'next-day': if (ui.day < todayKey()) setDay(addDays(ui.day, 1)); break;
    case 'go-today': setDay(todayKey()); break;
    case 'toggle-edit': ui.edit = !ui.edit; ui.addingMoment = false; render(); break;

    case 'add-goal': ui.adding = btn.dataset.moment; ui.focusAdd = true; render(); break;
    case 'cancel-add': ui.adding = null; render(); break;
    case 'add-moment': ui.addingMoment = true; ui.focusAdd = true; render(); break;
    case 'cancel-add-moment': ui.addingMoment = false; render(); break;

    case 'goal-up': moveGoal(id, -1); break;
    case 'goal-down': moveGoal(id, 1); break;
    case 'goal-menu': openGoalSheet(id); break;
    case 'goal-delete': {
      $('#dlg-goal').close();
      if (!(await deleteGoal(id))) openGoalSheet(id);
      else ui.goalSheet = null;
      break;
    }
    case 'days-all': updateGoal(id, { jours_actifs: null }); break;
    case 'days-toggle': toggleGoalDay(id, Number(btn.dataset.day)); break;

    case 'moment-up': moveMoment(id, -1); break;
    case 'moment-down': moveMoment(id, 1); break;
    case 'moment-delete': deleteMoment(id); break;

    case 'open-day':
      setDay(btn.dataset.day);
      if (!isDesktop()) setTab('today');
      break;
    case 'prev-month': shiftMonth(-1); break;
    case 'next-month': shiftMonth(1); break;
    case 'this-month': { const n = new Date(); ui.month = { y: n.getFullYear(), m: n.getMonth() }; render(); break; }

    case 'tab': setTab(btn.dataset.tab); break;
    case 'lang': setLang(btn.dataset.lang); break;
    case 'open-settings': openSettings(); break;
    case 'close-dialog': btn.closest('dialog').close(); break;
    case 'export': exportData(); break;
    case 'sync-now': syncNow(); break;
    case 'login-restart': loginStep = { stage: 'idle' }; renderSettings(); break;
    case 'logout':
      if (await ask(t('logoutConfirm'), t('logout'))) {
        await sb.auth.signOut();
        session = null;
        renderSettings();
      }
      break;
    default: break;
  }
});

/** Envoi des formulaires (ajout rapide, connexion, code). */
document.addEventListener('submit', (e) => {
  const form = e.target.closest('[data-form]');
  if (!form) return;
  e.preventDefault();
  const kind = form.dataset.form;
  if (kind === 'add-goal') {
    const input = form.querySelector('input');
    if (!input.value.trim()) { ui.adding = null; render(); return; }
    ui.focusAdd = true;
    addGoal(form.dataset.moment, input.value); // le champ reste ouvert pour enchaîner
  } else if (kind === 'add-moment') {
    const v = form.querySelector('input').value;
    ui.addingMoment = false;
    if (v.trim()) addMoment(v); else render();
  } else if (kind === 'login') {
    sendMagicLink(form.email.value.trim());
  } else if (kind === 'otp') {
    verifyCode(form.code.value);
  }
});

/** Renommage (validé quand on quitte le champ ou appuie sur Entrée). */
document.addEventListener('change', (e) => {
  const tg = e.target;
  if (tg.dataset.renameGoal) renameGoal(tg.dataset.renameGoal, tg.value);
  else if (tg.dataset.renameMoment) renameMoment(tg.dataset.renameMoment, tg.value);
  else if (tg.dataset.goalMoment) placeGoal(tg.dataset.goalMoment, tg.value, Infinity);
});

document.addEventListener('keydown', (e) => {
  const tg = e.target;
  if (tg.tagName !== 'INPUT') return;
  if (e.key === 'Enter' && (tg.dataset.renameGoal || tg.dataset.renameMoment)) { e.preventDefault(); tg.blur(); }
  if (e.key === 'Escape') {
    if (ui.adding) { ui.adding = null; render(); }
    if (ui.addingMoment) { ui.addingMoment = false; render(); }
  }
});

// Raccourcis clavier sur PC : ← / → pour changer de jour.
document.addEventListener('keydown', (e) => {
  if (e.target.closest('input, select, textarea, dialog')) return;
  if (e.key === 'ArrowLeft') setDay(addDays(ui.day, -1));
  if (e.key === 'ArrowRight' && ui.day < todayKey()) setDay(addDays(ui.day, 1));
});

// Un rendu reporté (pendant une saisie) est effectué dès qu'on quitte le champ.
document.addEventListener('focusout', () => { setTimeout(() => { if (renderPending) render({ background: true }); }, 50); });

// Fermeture des fenêtres : on oublie l'objectif ouvert, on mémorise le premier accueil.
$('#dlg-goal').addEventListener('close', () => { ui.goalSheet = null; });
$('#dlg-settings').addEventListener('close', () => {
  if (!state.meta.welcomeDone) { state.meta.welcomeDone = true; saveState(); }
});
// Clic sur le fond sombre = fermer.
document.querySelectorAll('dialog').forEach((d) => d.addEventListener('click', (e) => {
  if (e.target === d) d.close('cancel');
}));

// Retour au premier plan : nouveau jour éventuel + synchronisation.
let lastToday = todayKey();
function onResume() {
  const tk = todayKey();
  if (tk !== lastToday) {
    if (ui.day === lastToday) setDay(tk); else render();
    lastToday = tk;
  }
  if (session) syncNow();
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') onResume(); });
window.addEventListener('focus', onResume);
window.addEventListener('online', () => { if (session) syncNow(); });
window.addEventListener('offline', () => { if (session) setSyncStatus('offline', 'stOffline'); });

/* ---------- Démarrage ---------- */
saveState();
setTab('today');
render();
initSupabase().catch((e) => { console.error(e); setSyncStatus('error', 'stError', e.message); });

// Service worker : permet l'ouverture hors ligne.
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(console.warn));
}
