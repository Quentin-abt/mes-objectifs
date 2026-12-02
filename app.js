/* =====================================================================
   My Goals / Mes Objectifs — suivi d'objectifs quotidiens (PWA, JS vanilla)
   ---------------------------------------------------------------------
   Organisation du fichier :
     1. Configuration Supabase
     2. Utilitaires (dates, nombres, DOM, identifiants)
     3. Langues (FR par défaut / EN)
     4. État local + persistance (localStorage) + file d'attente de sync
     5. Règles métier (activité d'un objectif, scores, semaines, séries)
     6. Actions de l'utilisateur
     7. Synchronisation Supabase
     8. Rendu des écrans
     9. Événements + démarrage

   (Le module Sport a été retiré à la demande : ses tables Supabase restent
   intactes mais ne sont plus utilisées.)

   Modèle :
     - objectif « check » (à cocher) ou « number » (valeur chiffrée + cible) ;
     - fréquence : quotidienne, jours précis (jours_actifs) ou X fois par
       semaine (fois_semaine) ;
     - jours : excusé (exclu des stats) et note du jour.
   Les objectifs hebdomadaires sont évalués à la semaine : ils ne comptent
   pas dans le % du jour ni dans les séries, mais comptent dans le taux du
   mois (au prorata des jours de la semaine concernés).
   ===================================================================== */
'use strict';

/* =====================================================================
   1. CONFIGURATION SUPABASE
   Supabase → Project Settings → API. Clé « publishable » / « anon » :
   publique par conception, la sécurité est assurée par les règles RLS.
   ===================================================================== */
const SUPABASE_URL = 'https://ypphvddlswynoaugexlu.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_FQWXmHmVMDis6zjrnm7ZPg_aHzxvdVa'; // clé publique (publishable)

const APP_VERSION = '4.3.3';
const STORE_KEY = 'mes-objectifs:v1';
// Nouvelle clé : un ancien choix « English » mémorisé avec l'ancienne clé est ignoré,
// l'interface repart donc en français ; seul un choix fait dans les réglages compte.
const LANG_KEY = 'mes-objectifs:langue';

/* =====================================================================
   2. UTILITAIRES
   ===================================================================== */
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

/** Lundi de la semaine d'une date. */
const weekStart = (s) => addDays(s, -(isoWeekday(s) - 1));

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

/** Identifiant unique (UUID v4), généré côté client pour fonctionner hors ligne. */
const uuid = () => (crypto.randomUUID ? crypto.randomUUID()
  : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  }));

const $ = (sel, root = document) => root.querySelector(sel);
const EPS = 1e-9;

/** Petit message temporaire en bas de l'écran. */
let toastTimer = null;
function toast(msg) {
  const el = $('#toast');
  // Une fenêtre ouverte passe au-dessus de toute la page : on y place le message pour qu'il reste visible.
  const dialogs = [...document.querySelectorAll('dialog[open]')];
  const host = dialogs[dialogs.length - 1] || document.body;
  if (el.parentElement !== host) host.appendChild(el);
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2600);
}

/** Fenêtre de confirmation. Renvoie une promesse booléenne. */
function ask(message, okLabel) {
  const dlg = $('#dlg-confirm');
  $('#confirm-text').textContent = message;
  $('#confirm-ok').textContent = okLabel || t('delete');
  $('#confirm-cancel').textContent = t('cancel');
  dlg.returnValue = '';
  dlg.showModal();
  return new Promise((resolve) => {
    dlg.addEventListener('close', () => resolve(dlg.returnValue === 'ok'), { once: true });
  });
}

/* =====================================================================
   3. LANGUES (français par défaut, anglais en option)
   Tous les textes de l'interface sont ici : t('clé', ...args).
   Pour ajouter un texte : même clé dans `en` et `fr`.
   ===================================================================== */
const I18N = {
  en: {
    locale: 'en-US',
    appName: 'My Goals',
    dayLetters: ['M', 'T', 'W', 'T', 'F', 'S', 'S'],
    dayShort: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
    defaults: [['Morning', ['Balanced breakfast']], ['Lunch', ['Balanced lunch']], ['Evening', ['Gym', '1h of German']]],
    tabDay: 'Day', tabMonth: 'Month', tabYear: 'Year',
    settings: 'Settings', language: 'Language', statsTitle: 'Statistics',
    // Today
    today: 'Today', yesterday: 'Yesterday', backToToday: 'Back to today',
    prevDay: 'Previous day', nextDay: 'Next day',
    dailyCompletion: 'Daily completion',
    dayCount: (d, n) => `${d} / ${n} goals completed`,
    noGoalsToday: 'No daily goals scheduled',
    excusedDay: 'Excused day', excusedHint: 'Excluded from statistics and streaks.',
    excuseDay: 'Excuse day', removeExcuse: 'Remove excuse',
    edit: 'Edit', done: 'Done', nothingPlanned: 'Nothing scheduled', noMoment: 'Unassigned',
    momentName: 'Moment name', goalName: 'Goal name',
    moveUp: 'Move up', moveDown: 'Move down', options: 'Options',
    deleteMoment: 'Delete moment', inactiveDay: 'not scheduled this day',
    add: 'Add goal', ok: 'OK', close: 'Close', cancel: 'Cancel', addBtn: 'Add',
    addMoment: 'Add a moment', momentPlaceholder: 'Moment name (e.g. Afternoon)',
    hint: 'Arrows at the top or bottom of a list move the goal to the previous or next moment. Use the options menu for type and frequency.',
    addedFromToday: 'Goal added. It counts from today.',
    addedFromDay: (d) => `Goal added. It counts from ${d}.`,
    startDate: 'Starts on', startDateDesc: 'The goal counts from this day. Pick an earlier date to catch up on days you forgot.',
    goalDeleted: 'Goal deleted.',
    confirmDeleteGoal: (n) => `Delete “${n}”?\nIt is removed from every day, past days included, and no longer counts in your percentages.`,
    confirmDeleteMoment: (n, c) => (c ? `Delete the moment “${n}”?\nIts ${c} goal(s) will be deleted too.` : `Delete the moment “${n}”?`),
    delete: 'Delete',
    note: 'Note', notePlaceholder: 'Short note about the day',
    perWeek: (x) => `${x}× per week`, thisWeek: (d, x) => `${d}/${x} this week`,
    weeklyNotCounted: 'Weekly goals are measured per week, not in the daily rate.',
    valueOf: (v, c, u) => `${v} / ${c}${u ? ` ${u}` : ''}`,
    value: 'Value',
    // Excuse dialog
    excuseTitle: 'Excuse this day', excuseDesc: 'The day is excluded from statistics and does not break your streak.',
    reasonSick: 'Illness', reasonTravel: 'Travel', reasonRest: 'Rest', reasonOther: 'Other',
    reasonPlaceholder: 'Reason (optional)', confirm: 'Confirm',
    // Calendar
    thisMonth: 'Current month', less: 'Less', more: 'More', excused: 'Excused',
    openDay: 'Open day', noNote: 'No note', noGoals: 'No goals', future: 'Upcoming',
    // Stats
    rateLabel: (m) => `Completion rate · ${m}`,
    vsPrev: (d, m) => `${d} pts vs ${m}`, noPrev: 'No data for the previous month',
    completedOf: 'Completed', activeDays: 'Active days', excusedDays: 'Excused days',
    noData: 'No data for this period.', notStarted: 'This month has not started yet.',
    currentStreak: 'Current streak', bestStreak: 'Best streak', days: (n) => `${n} day${n === 1 ? '' : 's'}`,
    streakNote: 'Consecutive days at 100%. Excused days are neutral.',
    byWeekday: 'Rate by day of week', perGoal: 'By goal', totals: 'Cumulative totals',
    total: 'All time', thisMonthShort: 'This month',
    daysOf: (d, n) => `${d}/${n} days`, sessionsOf: (d, x) => `${d} done · target ${x}`,
    archived: 'archived',
    // Goal sheet
    goal: 'Goal', name: 'Name', moment: 'Moment', type: 'Type', typeCheck: 'Checkbox', typeNumber: 'Numeric',
    target: 'Target', unit: 'Unit', unitPlaceholder: 'min, pages…',
    frequency: 'Frequency', freqDaily: 'Daily', freqDays: 'Specific days', freqWeekly: 'Per week',
    timesPerWeek: 'Times per week',
    createdOn: (d) => `Created on ${d}. It only counts from that date.`,
    // Settings
    welcome: 'Welcome', accountSync: 'Account and sync',
    syncNotConfigured: 'Sync is not configured. Your data stays on this device.',
    signedInAs: 'Signed in as', lastSync: 'Last sync', pending: (n) => `${n} change(s) waiting to upload`,
    syncNow: 'Sync now', logout: 'Sign out',
    logoutConfirm: 'Sign out on this device? Your data stays saved in your account.',
    emailSent: 'An email was sent to', loginAndroid: '<strong>Android / computer:</strong> click the link in the email.',
    loginIphone: '<strong>iPhone (installed app):</strong> in Mail, long-press the link, choose <em>Copy Link</em>, then paste it below.',
    pastePlaceholder: 'Paste the link (or code)', validate: 'Confirm', changeEmail: 'Change email or resend',
    loginIntro: 'Sign in to sync your goals between phone and computer. No password: you receive a link by email, once per device.',
    sendLink: 'Send link', continueWithout: 'Continue without an account',
    backup: 'Backup', backupDesc: 'Download all your data (moments, goals, history, notes) as a JSON file.',
    export: 'Export data (JSON)', version: 'Version',
    pasteFullLink: 'Paste the full link from the email, or the code.',
    invalidLink: 'Invalid or expired link. Request a new email.',
    error: 'Error',
    stLocal: 'Local mode (sync not configured)', stNoClient: 'Supabase client not loaded (offline)',
    stSignedOut: 'Signed out. Data kept on this device', stNotSignedIn: 'Not signed in. Data only on this device',
    stOffline: 'Offline. Changes will upload when the connection returns', stRetry: 'Connection failed. Retrying automatically',
    stSyncing: 'Syncing…', stFirstSync: 'First sync…', stSynced: 'Synced', stPending: 'Changes pending…',
    stError: 'Sync error', stSchema: 'Database update required: run supabase-migration-v3.sql (see README)',
    dataSynced: 'Data synced',
    // Navigation v3
    tabWeek: 'Week',
    // Planning
    tomorrow: 'Tomorrow', plannedDay: 'Planned',
    plannedGoals: (n) => `${n} goal${n === 1 ? '' : 's'} scheduled`,
    futureLocked: 'Future days can be planned but not checked.',
    tasks: 'Tasks', addTaskTitle: 'Add a task', addTask: 'Add', taskPlaceholder: 'Task (e.g. Appointment)', time: 'Time',
    noTasks: 'No tasks', deleteTask: 'Delete task', tasksDone: (d, n) => `${d}/${n} done`,
    week: 'Week', weekNo: (n) => `Week ${n}`, currentWeek: 'Current week', addTaskShort: 'Task',
    theme: 'Theme', themeLight: 'Light', themeDark: 'Dark', themeSystem: 'System',
    alreadyExists: (n) => `“${n}” already exists.`,
    emptyTitle: 'No goals yet',
    emptyDesc: 'Sign in to load your goals, or start with the default goals.',
    emptyDescLocal: 'Start with the default goals, or add your own moments with Edit.',
    createDefaults: 'Create default goals', signIn: 'Sign in',
    accentColor: 'Accent colour', accent_green: 'Green', accent_blue: 'Blue', accent_violet: 'Violet', accent_graphite: 'Graphite',
    loginWithLink: 'Email link', loginWithPassword: 'Password', password: 'Password', newPassword: 'New password (6+ characters)',
    passwordIntro: 'Sign in with your email and password (set it first in Settings on a device where you are already signed in).',
    setPasswordDesc: 'Set a password to sign in on another device (e.g. the installed iPhone app) without an email link.',
    savePassword: 'Save', passwordSaved: 'Password saved. You can now sign in with it on your other devices.',
    passwordTooShort: 'The password must be at least 6 characters.', wrongPassword: 'Wrong email or password. Has a password been set for this account?',
    verifying: 'Checking…', loginError: 'Sign-in failed.',
    linkUsed: 'This link has already been used or has expired. Request a new email and do not tap the link: long-press it, Copy Link, then paste it here. Or use the Password tab.',
    restDay: 'Rest', restDayLong: 'Rest day', markRest: 'Mark as a rest day', cancelRest: 'Cancel rest day', cancelRestShort: 'Rest',
    allowRest: 'Rest days allowed', allowRestDesc: 'Adds a “Rest” button to this goal in the Day view: on a rest day it does not count (no effect on the rate or the streak).', yes: 'Yes', no: 'No',
    yearReview: 'Year in review', thisYear: 'This year', yGoal: 'Goal', yAllGoals: 'All goals', yRate: 'Completion rate',
    yTimesDone: 'Times done', ySessions: 'Sessions', yPerWeek: 'Per week (average)', yDays: 'Every day of the year',
    yPerMonthCount: 'Times done per month', yPerMonthRate: 'Completion rate per month',
    ySummaryGoal: (n, c, y) => `${n}: done ${c} time${c === 1 ? '' : 's'} in ${y}.`, ySummarySessions: (n, c, y) => `${n}: ${c} session${c === 1 ? '' : 's'} in ${y}.`,
    ySummaryAll: (c, y) => `${c} day${c === 1 ? '' : 's'} at 100% in ${y}.`,
    dragGoal: 'Drag to move', startTimer: 'Start timer', timerStopShort: 'Stop', markDone: 'Mark as done', markNotDone: 'Mark as not done',
    taskTimerDone: (n, d) => `${n}: ${d}. Marked as done.`, timerStart: 'Start timer', timerStop: 'Stop and add the time', timerAdded: (m, n) => `+${m} min added to “${n}”.`,
    repeat: 'Repeat', repeat_none: 'Never', repeat_daily: 'Every day', repeat_weekdays: 'Weekdays (Mon–Fri)', repeat_weekly: 'Every week',
    repeat_weeklyOn: (d) => `Every week (${d})`, deleteRecurring: (n) => `“${n}” repeats.\nDelete only this day, or the whole series?`,
    deleteThisDay: 'This day only', deleteSeries: 'Whole series',
    agenda: 'Schedule', agendaHint: 'Tap an hour to add an event.', addAt: (h) => `Add an event at ${h}`, startTime: 'Start', endTime: 'End',
    dayComplete: 'Day complete', weekStrip: 'This week', under100: 'Under 100%', stNotDone: 'Not done',
    weekRateLabel: (n) => `Completion rate · week ${n}`, vsPrevWeek: (d) => `${d} pts vs previous week`, vsPrevWeekPartial: (d) => `${d} pts vs same days last week`, noPrevWeek: 'No data for the previous week',
    perfectDays: 'Days at 100%', excusedShort: 'Exc.', weekAtGlance: 'The 7 days', trend8: 'Trend · last 8 weeks',
    weekShort: 'W', weekShortRate: 'Week', upcomingWeek: 'Coming up this week', weekPlanning: 'Planning',
    stDone: 'Done', stPartial: 'Partial', stMissed: 'Missed', stOff: 'Not scheduled', stOpen: 'Not done',
  },

  fr: {
    locale: 'fr-FR',
    appName: 'Mes Objectifs',
    dayLetters: ['L', 'M', 'M', 'J', 'V', 'S', 'D'],
    dayShort: ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'],
    defaults: [['Matin', ['Petit-déjeuner équilibré']], ['Midi', ['Repas équilibré']], ['Soir', ['Salle de sport', "1h d'allemand"]]],
    tabDay: 'Jour', tabMonth: 'Mois', tabYear: 'Année',
    settings: 'Réglages', language: 'Langue', statsTitle: 'Statistiques',
    today: 'Aujourd’hui', yesterday: 'Hier', backToToday: 'Revenir à aujourd’hui',
    prevDay: 'Jour précédent', nextDay: 'Jour suivant',
    dailyCompletion: 'Réalisation du jour',
    dayCount: (d, n) => `${d} / ${n} objectifs réalisés`,
    noGoalsToday: 'Aucun objectif quotidien prévu',
    excusedDay: 'Jour excusé', excusedHint: 'Exclu des statistiques et des séries.',
    excuseDay: 'Excuser le jour', removeExcuse: 'Annuler l’excuse',
    edit: 'Modifier', done: 'Terminé', nothingPlanned: 'Rien de prévu', noMoment: 'Sans moment',
    momentName: 'Nom du moment', goalName: 'Nom de l’objectif',
    moveUp: 'Monter', moveDown: 'Descendre', options: 'Options',
    deleteMoment: 'Supprimer le moment', inactiveDay: 'non prévu ce jour',
    add: 'Ajouter un objectif', ok: 'OK', close: 'Fermer', cancel: 'Annuler', addBtn: 'Ajouter',
    addMoment: 'Ajouter un moment', momentPlaceholder: 'Nom du moment (ex : Après-midi)',
    hint: 'Les flèches en haut ou en bas d’une liste déplacent l’objectif vers le moment précédent ou suivant. Le menu d’options règle le type et la fréquence.',
    addedFromToday: 'Objectif ajouté. Il compte à partir d’aujourd’hui.',
    addedFromDay: (d) => `Objectif ajouté. Il compte à partir du ${d.charAt(0).toLowerCase() + d.slice(1)}.`,
    startDate: 'Commence le', startDateDesc: 'L’objectif compte à partir de ce jour. Choisissez une date passée pour rattraper des jours oubliés.',
    goalDeleted: 'Objectif supprimé.',
    confirmDeleteGoal: (n) => `Supprimer « ${n} » ?\nIl disparaît de tous les jours, passés compris, et ne compte plus dans tes pourcentages.`,
    confirmDeleteMoment: (n, c) => (c ? `Supprimer le moment « ${n} » ?\nSes ${c} objectif(s) seront aussi supprimés.` : `Supprimer le moment « ${n} » ?`),
    delete: 'Supprimer',
    note: 'Note', notePlaceholder: 'Courte note sur la journée',
    perWeek: (x) => `${x}× par semaine`, thisWeek: (d, x) => `${d}/${x} cette semaine`,
    weeklyNotCounted: 'Les objectifs hebdomadaires sont mesurés à la semaine, pas dans le taux du jour.',
    valueOf: (v, c, u) => `${v} / ${c}${u ? ` ${u}` : ''}`,
    value: 'Valeur',
    excuseTitle: 'Excuser ce jour', excuseDesc: 'Le jour est exclu des statistiques et ne casse pas la série.',
    reasonSick: 'Maladie', reasonTravel: 'Voyage', reasonRest: 'Repos', reasonOther: 'Autre',
    reasonPlaceholder: 'Raison (facultatif)', confirm: 'Valider',
    thisMonth: 'Mois en cours', less: 'Moins', more: 'Plus', excused: 'Excusé',
    openDay: 'Ouvrir le jour', noNote: 'Pas de note', noGoals: 'Aucun objectif', future: 'À venir',
    rateLabel: (m) => `Taux de réalisation · ${m}`,
    vsPrev: (d, m) => `${d} pts vs ${m}`, noPrev: 'Pas de données le mois précédent',
    completedOf: 'Réalisés', activeDays: 'Jours actifs', excusedDays: 'Jours excusés',
    noData: 'Pas de données sur cette période.', notStarted: 'Ce mois n’a pas encore commencé.',
    currentStreak: 'Série actuelle', bestStreak: 'Meilleure série', days: (n) => `${n} jour${n > 1 ? 's' : ''}`,
    streakNote: 'Jours consécutifs à 100 %. Les jours excusés sont neutres.',
    byWeekday: 'Taux par jour de la semaine', perGoal: 'Par objectif', totals: 'Totaux cumulés',
    total: 'Total', thisMonthShort: 'Ce mois',
    daysOf: (d, n) => `${d}/${n} jours`, sessionsOf: (d, x) => `${d} réalisés · cible ${x}`,
    archived: 'archivé',
    goal: 'Objectif', name: 'Nom', moment: 'Moment', type: 'Type', typeCheck: 'À cocher', typeNumber: 'Chiffré',
    target: 'Cible', unit: 'Unité', unitPlaceholder: 'min, pages…',
    frequency: 'Fréquence', freqDaily: 'Quotidien', freqDays: 'Jours précis', freqWeekly: 'Par semaine',
    timesPerWeek: 'Fois par semaine',
    createdOn: (d) => `Créé le ${d}. Il ne compte qu’à partir de cette date.`,
    welcome: 'Bienvenue', accountSync: 'Compte et synchronisation',
    syncNotConfigured: 'La synchronisation n’est pas configurée. Les données restent sur cet appareil.',
    signedInAs: 'Connecté :', lastSync: 'Dernière synchro', pending: (n) => `${n} modification(s) en attente d’envoi`,
    syncNow: 'Synchroniser', logout: 'Se déconnecter',
    logoutConfirm: 'Se déconnecter de cet appareil ? Vos données restent enregistrées dans votre compte.',
    emailSent: 'Un email a été envoyé à', loginAndroid: '<strong>Android / ordinateur :</strong> cliquez sur le lien de l’email.',
    loginIphone: '<strong>iPhone (app installée) :</strong> dans Mail, appui long sur le lien, <em>Copier le lien</em>, puis collez-le ci-dessous.',
    pastePlaceholder: 'Coller le lien (ou le code)', validate: 'Valider', changeEmail: 'Changer d’email ou renvoyer',
    loginIntro: 'Connectez-vous pour synchroniser vos objectifs entre téléphone et ordinateur. Pas de mot de passe : vous recevez un lien par email, une fois par appareil.',
    sendLink: 'Recevoir le lien', continueWithout: 'Continuer sans compte',
    backup: 'Sauvegarde', backupDesc: 'Téléchargez toutes vos données (moments, objectifs, historique, notes) dans un fichier JSON.',
    export: 'Exporter les données (JSON)', version: 'Version',
    pasteFullLink: 'Collez le lien complet reçu par email, ou le code.',
    invalidLink: 'Lien invalide ou expiré. Redemandez un email.',
    error: 'Erreur',
    stLocal: 'Mode local (synchronisation non configurée)', stNoClient: 'Client Supabase non chargé (hors ligne)',
    stSignedOut: 'Déconnecté. Données conservées sur cet appareil', stNotSignedIn: 'Non connecté. Données uniquement sur cet appareil',
    stOffline: 'Hors ligne. Les modifications seront envoyées au retour du réseau', stRetry: 'Connexion impossible. Nouvel essai automatique',
    stSyncing: 'Synchronisation…', stFirstSync: 'Première synchronisation…', stSynced: 'Synchronisé', stPending: 'Modifications en attente…',
    stError: 'Erreur de synchronisation', stSchema: 'Mise à jour de la base requise : exécutez supabase-migration-v3.sql (voir README)',
    dataSynced: 'Données synchronisées',
    tabWeek: 'Semaine',
    tomorrow: 'Demain', plannedDay: 'Prévu',
    plannedGoals: (n) => `${n} objectif${n > 1 ? 's' : ''} prévu${n > 1 ? 's' : ''}`,
    futureLocked: 'Les jours à venir se planifient mais ne se cochent pas.',
    tasks: 'Tâches', addTaskTitle: 'Ajouter une tâche', addTask: 'Ajouter', taskPlaceholder: 'Tâche (ex : Rendez-vous)', time: 'Heure',
    noTasks: 'Aucune tâche', deleteTask: 'Supprimer la tâche', tasksDone: (d, n) => `${d}/${n} faites`,
    week: 'Semaine', weekNo: (n) => `Semaine ${n}`, currentWeek: 'Semaine en cours', addTaskShort: 'Tâche',
    theme: 'Thème', themeLight: 'Clair', themeDark: 'Sombre', themeSystem: 'Système',
    alreadyExists: (n) => `« ${n} » existe déjà.`,
    emptyTitle: 'Aucun objectif pour l’instant',
    emptyDesc: 'Connectez-vous pour récupérer vos objectifs, ou commencez avec les objectifs par défaut.',
    emptyDescLocal: 'Commencez avec les objectifs par défaut, ou ajoutez vos propres moments avec Modifier.',
    createDefaults: 'Créer les objectifs par défaut', signIn: 'Se connecter',
    accentColor: 'Couleur d’accent', accent_green: 'Vert', accent_blue: 'Bleu', accent_violet: 'Violet', accent_graphite: 'Graphite',
    loginWithLink: 'Lien par email', loginWithPassword: 'Mot de passe', password: 'Mot de passe', newPassword: 'Nouveau mot de passe (6 caractères min.)',
    passwordIntro: 'Connectez-vous avec votre email et votre mot de passe (à définir d’abord dans les Réglages, sur un appareil déjà connecté).',
    setPasswordDesc: 'Définissez un mot de passe pour vous connecter sur un autre appareil (par exemple l’app installée sur iPhone) sans lien par email.',
    savePassword: 'Enregistrer', passwordSaved: 'Mot de passe enregistré. Vous pouvez maintenant vous connecter avec sur vos autres appareils.',
    passwordTooShort: 'Le mot de passe doit faire au moins 6 caractères.', wrongPassword: 'Email ou mot de passe incorrect. Un mot de passe a-t-il bien été défini pour ce compte ?',
    verifying: 'Vérification…', loginError: 'La connexion a échoué.',
    linkUsed: 'Ce lien a déjà été utilisé ou a expiré. Redemandez un email et ne touchez pas le lien : appui long, Copier le lien, puis collez-le ici. Ou utilisez l’onglet Mot de passe.',
    restDay: 'Repos', restDayLong: 'Jour de repos', markRest: 'Marquer comme jour de repos', cancelRest: 'Annuler le jour de repos', cancelRestShort: 'Repos',
    allowRest: 'Jour de repos possible', allowRestDesc: 'Ajoute un bouton « Repos » à cet objectif dans la vue Jour : un jour de repos ne compte pas (sans effet sur le taux ni sur la série).', yes: 'Oui', no: 'Non',
    yearReview: 'Bilan de l’année', thisYear: 'Cette année', yGoal: 'Objectif', yAllGoals: 'Tous les objectifs', yRate: 'Taux de réalisation',
    yTimesDone: 'Fois réalisé', ySessions: 'Séances', yPerWeek: 'Par semaine (moyenne)', yDays: 'Tous les jours de l’année',
    yPerMonthCount: 'Nombre de fois par mois', yPerMonthRate: 'Taux de réalisation par mois',
    ySummaryGoal: (n, c, y) => `${n} : fait ${c} fois en ${y}.`, ySummarySessions: (n, c, y) => `${n} : ${c} séance${c > 1 ? 's' : ''} en ${y}.`,
    ySummaryAll: (c, y) => `${c} jour${c > 1 ? 's' : ''} à 100 % en ${y}.`,
    dragGoal: 'Glisser pour déplacer', startTimer: 'Démarrer le minuteur', timerStopShort: 'Arrêter', markDone: 'Marquer comme fait', markNotDone: 'Marquer comme non fait',
    taskTimerDone: (n, d) => `${n} : ${d}. Tâche marquée comme faite.`, timerStart: 'Lancer le chrono', timerStop: 'Arrêter et ajouter le temps', timerAdded: (m, n) => `+${m} min ajoutées à « ${n} ».`,
    repeat: 'Répéter', repeat_none: 'Jamais', repeat_daily: 'Chaque jour', repeat_weekdays: 'En semaine (lun–ven)', repeat_weekly: 'Chaque semaine',
    repeat_weeklyOn: (d) => `Chaque semaine (${d})`, deleteRecurring: (n) => `« ${n} » se répète.\nSupprimer seulement ce jour, ou toute la série ?`,
    deleteThisDay: 'Ce jour seulement', deleteSeries: 'Toute la série',
    agenda: 'Agenda', agendaHint: 'Touchez une heure pour ajouter un événement.', addAt: (h) => `Ajouter un événement à ${h}`, startTime: 'Début', endTime: 'Fin',
    dayComplete: 'Journée complète', weekStrip: 'Cette semaine', under100: 'Moins de 100 %', stNotDone: 'Pas fait',
    weekRateLabel: (n) => `Taux de réalisation · semaine ${n}`, vsPrevWeek: (d) => `${d} pts vs semaine précédente`, vsPrevWeekPartial: (d) => `${d} pts vs mêmes jours la semaine précédente`, noPrevWeek: 'Pas de données la semaine précédente',
    perfectDays: 'Jours à 100 %', excusedShort: 'Exc.', weekAtGlance: 'Les 7 jours', trend8: 'Tendance · 8 dernières semaines',
    weekShort: 'S', weekShortRate: 'Sem.', upcomingWeek: 'À venir cette semaine', weekPlanning: 'Planification',
    stDone: 'Fait', stPartial: 'Partiel', stMissed: 'Raté', stOff: 'Non prévu', stOpen: 'Pas fait',
  },
};

/** Langue choisie sur cet appareil (français par défaut). */
let LANG = (() => {
  try {
    localStorage.removeItem('mes-objectifs:lang'); // ancienne clé
    const l = localStorage.getItem(LANG_KEY); if (l && I18N[l]) return l;
  } catch (e) { /* stockage indisponible */ }
  return 'fr';
})();

/** Texte traduit. Les entrées « fonction » reçoivent les arguments. */
function t(key, ...args) {
  const v = I18N[LANG][key] ?? I18N.en[key] ?? key;
  return typeof v === 'function' ? v(...args) : v;
}

/* ---------- Thème : clair (défaut) / sombre / système ---------- */
const THEME_KEY = 'mes-objectifs:theme';
let THEME = (() => {
  try { const v = localStorage.getItem(THEME_KEY); if (['light', 'dark', 'system'].includes(v)) return v; } catch (e) { /* stockage indisponible */ }
  return 'light';
})();

/** Applique le thème (attribut data-theme sur <html> + couleur de la barre système). */
const ACCENT_KEY = 'mes-objectifs:accent';
const ACCENTS = ['green', 'blue', 'violet', 'graphite'];
let ACCENT = (() => {
  try { const v = localStorage.getItem(ACCENT_KEY); if (ACCENTS.includes(v)) return v; } catch (e) { /* stockage indisponible */ }
  return 'green';
})();

function setAccent(v) {
  if (!ACCENTS.includes(v)) return;
  ACCENT = v;
  try { localStorage.setItem(ACCENT_KEY, v); } catch (e) { /* stockage indisponible */ }
  applyTheme();
  render();
}

function applyTheme() {
  document.documentElement.dataset.theme = THEME;
  document.documentElement.dataset.accent = ACCENT;
  const dark = THEME === 'dark' || (THEME === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#181a1e' : '#f4f5f7');
}

function setTheme(v) {
  THEME = v;
  try { localStorage.setItem(THEME_KEY, v); } catch (e) { /* stockage indisponible */ }
  applyTheme();
  render();
}

const capitalize = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const monthName = (m) => capitalize(new Date(2000, m, 1).toLocaleDateString(t('locale'), { month: 'long' }));
const formatLongDate = (s) => capitalize(parseDk(s).toLocaleDateString(t('locale'), { weekday: 'long', day: 'numeric', month: 'long' }));

/** Nombre formaté (1 décimale max) dans la langue courante. */
const fmt = (n, digits = 1) => new Intl.NumberFormat(t('locale'), { maximumFractionDigits: digits }).format(n);

/** Total avec unité ; les minutes au-delà d'une heure sont affichées « 4 h 30 ». */
function fmtAmount(v, unit) {
  const u = (unit || '').trim();
  if (/^(min|mins|minute|minutes)$/i.test(u) && v >= 60) {
    const m = Math.round(v);
    return `${Math.floor(m / 60)} h${m % 60 ? ` ${pad(m % 60)}` : ''}`;
  }
  return `${fmt(v)}${u ? ` ${u}` : ''}`;
}

/* =====================================================================
   4. ÉTAT LOCAL
   ---------------------------------------------------------------------
   state = {
     moments: [{ id, nom, ordre }],
     goals:   [{ id, moment_id, nom, ordre, type, cible, unite,
                 jours_actifs, fois_semaine, created_at, archived_at }],
     checks:  { "AAAA-MM-JJ": { goalId: true | valeur } }
     days:    { "AAAA-MM-JJ": { excuse, raison, note } }
     tasks:   [{ id, date, titre, heure, done, ordre, created_at }]
     outbox:  { clé: { table, kind, row, t } }      (modifs pas encore envoyées)
     meta:    { ownerId, pristine, lastSync, welcomeDone }
   }
   ===================================================================== */
function emptyState() {
  return {
    moments: [], goals: [], checks: {}, days: {}, outbox: {},
    tasks: [],
    meta: { ownerId: null, pristine: true, lastSync: null, welcomeDone: false },
  };
}

/** Complète un objectif avec les champs par défaut (données anciennes ou distantes). */
function normGoal(g) {
  return {
    id: g.id, moment_id: g.moment_id ?? null, nom: g.nom, ordre: g.ordre ?? 0,
    type: g.type === 'number' ? 'number' : 'check',
    cible: g.cible != null ? Number(g.cible) : null,
    unite: g.unite ?? null,
    jours_actifs: Array.isArray(g.jours_actifs) && g.jours_actifs.length ? g.jours_actifs.map(Number) : null,
    fois_semaine: g.fois_semaine ? Number(g.fois_semaine) : null,
    module: g.module || null,
    repos: !!g.repos, // « jour de repos » possible pour cet objectif (ex. salle de sport)
    created_at: g.created_at, archived_at: g.archived_at ?? null,
  };
}

function loadState() {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (raw) {
      const s = JSON.parse(raw);
      const st = { ...emptyState(), ...s, meta: { ...emptyState().meta, ...(s.meta || {}) } };
      st.goals = (st.goals || []).map(normGoal);
      st.days ||= {};
      st.tasks ||= [];
      delete st.phrases; // « Phrase du jour » retirée
      // Module Sport retiré : on efface ses anciennes données locales et opérations en attente.
      for (const k of ['workout_types', 'exercises', 'workouts', 'workout_sets']) delete st[k];
      for (const [key, op] of Object.entries(st.outbox || {})) if (!['moments', 'goals', 'checks', 'days', 'tasks'].includes(op.table)) delete st.outbox[key];
      return st;
    }
  } catch (e) { console.warn('Lecture du stockage local impossible', e); }
  return null;
}

function saveState() {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); }
  catch (e) { console.warn('Écriture du stockage local impossible', e); }
}

/** Objectifs par défaut du premier lancement (dans la langue de l'appareil). */
function seedDefaults(s) {
  const now = new Date().toISOString();
  t('defaults').forEach(([nom, goals], i) => {
    const m = { id: uuid(), nom, ordre: i };
    s.moments.push(m);
    goals.forEach((g, j) => s.goals.push(normGoal({ id: uuid(), moment_id: m.id, nom: g, ordre: j, created_at: now })));
  });
  return s;
}

/**
 * Synchronisation configurée (URL + clé renseignées) ?
 * Dans ce cas, AUCUN objectif par défaut n'est créé au premier lancement :
 * ils ne le sont qu'après avoir vérifié que le compte Supabase est vide
 * (voir handleSession), ou si l'utilisateur choisit de continuer sans compte.
 * C'était la cause des doublons : chaque appareil créait ses propres objectifs
 * par défaut (identifiants différents), puis les envoyait au serveur.
 */
const syncConfigured = () => !SUPABASE_URL.includes('COLLE_ICI') && !SUPABASE_ANON_KEY.includes('COLLE_ICI');

let state = loadState() || (syncConfigured() ? emptyState() : seedDefaults(emptyState()));

/** Nom normalisé pour comparer (sans casse ni espaces superflus). */
const normName = (s) => String(s || '').trim().replace(/\s+/g, ' ').toLocaleLowerCase();

/** Noms d'objectifs de sport : le bouton « Repos » y est activé automatiquement. */
const GYM_RE = /(salle de sport|gym|sport|musculation|fitness|muscu)/i;

/**
 * Active « jour de repos possible » sur les objectifs de sport, UNE fois par
 * objectif (nouvel objectif, ou première apparition sur cet appareil). Si
 * l'utilisateur choisit ensuite « Non », ce choix est respecté.
 */
function autoEnableRest() {
  const seen = new Set(state.meta.restSeen || []);
  let changed = false;
  for (const g of state.goals) {
    if (g.archived_at || seen.has(g.id)) continue;
    seen.add(g.id); changed = true;
    if (!g.repos && GYM_RE.test(g.nom)) {
      g.repos = true;
      queue('goals', 'upsert', g);
    }
  }
  if (changed) { state.meta.restSeen = [...seen]; saveState(); }
}

/** Crée les objectifs par défaut si (et seulement si) il n'y a encore ni moment ni objectif. */
function seedIfEmpty() {
  if (state.moments.length || state.goals.length) return false;
  seedDefaults(state);
  state.moments.forEach((m) => queue('moments', 'upsert', m));
  state.goals.forEach((g) => queue('goals', 'upsert', g));
  return true;
}

/** Met une modification en file d'attente pour Supabase (la plus récente gagne). */
function queue(table, kind, row) {
  const key = table === 'checks' ? `checks:${row.date}:${row.goal_id}`
    : table === 'days' ? `days:${row.date}` : `${table}:${row.id}`;
  state.outbox[key] = { table, kind, row: { ...row }, t: Date.now() + Math.random() };
}

/** Enregistre une coche / valeur localement. */
function setCheckLocal(date, goalId, checked, valeur) {
  // valeur -1 = jour de repos pour cet objectif (stocké localement sous la forme 'rest')
  const v = valeur === 'rest' || Number(valeur) === -1 ? 'rest'
    : valeur != null && Number(valeur) > 0 ? Number(valeur) : (checked ? true : null);
  if (v != null) {
    (state.checks[date] ||= {})[goalId] = v;
  } else if (state.checks[date]) {
    delete state.checks[date][goalId];
    if (!Object.keys(state.checks[date]).length) delete state.checks[date];
  }
}

/** Enregistre l'état d'un jour (excuse, note) localement. */
function setDayLocal(date, d) {
  const clean = { excuse: !!d.excuse, raison: d.raison || null, note: d.note || null };
  if (!clean.excuse && !clean.note) delete state.days[date];
  else state.days[date] = clean;
}

/** Applique une opération de la file sur l'état local (utilisé après un téléchargement). */
function applyOp(op) {
  const { table, kind, row } = op;
  if (table === 'checks') { setCheckLocal(row.date, row.goal_id, row.checked, row.valeur); return; }
  if (table === 'days') { setDayLocal(row.date, row); return; }
  const list = state[table];
  const i = list.findIndex((x) => x.id === row.id);
  if (kind === 'delete') { if (i >= 0) list.splice(i, 1); return; }
  const v = table === 'goals' ? normGoal(row) : { ...row };
  if (i >= 0) list[i] = v; else list.push(v);
}

/** À appeler après chaque action utilisateur : sauvegarde, ré-affiche, synchronise. */
function commit() {
  state.meta.pristine = false;
  saveState();
  render();
  scheduleSync();
}

/* =====================================================================
   5. RÈGLES MÉTIER
   ===================================================================== */
const byOrder = (a, b) => a.ordre - b.ordre || a.nom.localeCompare(b.nom);
const sortedMoments = () => [...state.moments].sort(byOrder);
const findGoal = (id) => state.goals.find((g) => g.id === id);
const findMoment = (id) => state.moments.find((m) => m.id === id);
const liveGoalsOf = (momentId) => state.goals.filter((g) => !g.archived_at && g.moment_id === momentId).sort(byOrder);

const isWeekly = (g) => !!g.fois_semaine;
const isNumber = (g) => g.type === 'number' && g.cible > 0;

/**
 * L'objectif existe-t-il ce jour-là ? Il doit être créé à cette date et ne pas être
 * supprimé : un objectif supprimé disparaît de tous les jours, passés compris,
 * pour ne plus fausser les pourcentages.
 */
function goalExists(g, day) {
  if (g.archived_at) return false;
  return tsToDk(g.created_at) <= day;
}

/** Jour prévu par les « jours précis » (ou tous les jours). */
const scheduledWeekday = (g, day) => !g.jours_actifs || g.jours_actifs.includes(isoWeekday(day));

/** Compte dans le % du jour : existe, pas hebdomadaire, jour prévu. */
const isRest = (g, day) => entryOf(day, g.id) === 'rest';
/** Compte dans le % du jour : existe, pas hebdomadaire, jour prévu, pas un jour de repos. */
const goalActiveOn = (g, day) => goalExists(g, day) && !isWeekly(g) && scheduledWeekday(g, day) && !isRest(g, day);

/** Affiché dans l'écran du jour (les hebdomadaires sont visibles tous les jours). */
const goalVisibleOn = (g, day) => goalExists(g, day) && (isWeekly(g) || scheduledWeekday(g, day));

const entryOf = (day, gid) => (state.checks[day] ? state.checks[day][gid] : undefined);

/** Valeur saisie pour un objectif chiffré (0 si rien). */
function valueOf(g, day) {
  const v = entryOf(day, g.id);
  if (v === true) return g.cible || 0; // ancienne coche sur un objectif devenu chiffré
  return typeof v === 'number' ? v : 0;
}

/** Part réalisée d'un objectif un jour donné, entre 0 et 1 (prorata pour les chiffrés). */
function fracOf(g, day) {
  const v = entryOf(day, g.id);
  if (v == null || v === 'rest') return 0;
  if (isNumber(g)) return v === true ? 1 : Math.min(1, v / g.cible);
  return 1;
}

const dayInfo = (day) => state.days[day] || null;
const isExcused = (day) => !!(state.days[day] && state.days[day].excuse);

/** Score d'un jour sur les seuls objectifs actifs ce jour-là. */
function dayStats(day) {
  let score = 0, total = 0, full = 0;
  for (const g of state.goals) {
    if (!goalActiveOn(g, day)) continue;
    total++;
    const f = fracOf(g, day);
    score += f;
    if (f >= 1 - EPS) full++;
  }
  return { score, total, full, excused: isExcused(day) };
}

/** Niveau de la heatmap du calendrier. */
function dayLevel(day) {
  if (day > todayKey()) return 'future';
  const { score, total, excused } = dayStats(day);
  if (excused) return 'excused';
  if (!total) return 'none';
  // Deux états seulement : tous les objectifs réalisés (couleur d'accent) ou non (neutre).
  return score >= total - EPS ? 'l5' : 'l0';
}

/** Progression hebdomadaire d'un objectif « X fois par semaine » (semaine du jour donné). */
function weekProgress(g, day) {
  const start = weekStart(day);
  let done = 0;
  for (let i = 0; i < 7; i++) {
    const d = addDays(start, i);
    if (goalExists(g, d) && !isExcused(d)) done += fracOf(g, d);
  }
  return { done, target: g.fois_semaine };
}

/**
 * Statistiques d'un mois (jours écoulés, hors jours excusés).
 *  - objectifs quotidiens / jours précis : 1 possibilité par jour actif ;
 *  - objectifs hebdomadaires : cible = X × (jours éligibles de la semaine / 7),
 *    réalisé plafonné à la cible.
 */
function monthStats(y, m) {
  const today = todayKey();
  const last = new Date(y, m + 1, 0).getDate();
  const perGoal = new Map(); // id → { score, possible, full, days, count }
  const weekly = new Map();  // "id|semaine" → { g, eligible, done }
  const weekday = Array.from({ length: 7 }, () => ({ score: 0, possible: 0 }));
  const monthTotals = new Map(); // id → somme des valeurs (chiffrés)
  let score = 0, possible = 0, elapsed = 0, excused = 0;
  const pg = (id) => { let v = perGoal.get(id); if (!v) { v = { score: 0, possible: 0, full: 0, days: 0, count: 0 }; perGoal.set(id, v); } return v; };

  for (let d = 1; d <= last; d++) {
    const day = dk(new Date(y, m, d));
    if (day > today) break;
    for (const g of state.goals) if (isNumber(g) && goalExists(g, day)) {
      const v = valueOf(g, day);
      if (v) monthTotals.set(g.id, (monthTotals.get(g.id) || 0) + v);
    }
    if (isExcused(day)) { if (state.goals.some((g) => goalExists(g, day))) excused++; continue; }
    let any = false;
    for (const g of state.goals) {
      if (!goalExists(g, day)) continue;
      if (isWeekly(g)) {
        any = true;
        const key = `${g.id}|${weekStart(day)}`;
        const w = weekly.get(key) || { g, eligible: 0, done: 0 };
        w.eligible++;
        w.done += fracOf(g, day);
        weekly.set(key, w);
        continue;
      }
      if (!scheduledWeekday(g, day) || isRest(g, day)) continue;
      any = true;
      const f = fracOf(g, day);
      score += f; possible++;
      const p = pg(g.id);
      p.score += f; p.possible++; p.days++;
      if (f >= 1 - EPS) p.full++;
      const wd = weekday[isoWeekday(day) - 1];
      wd.score += f; wd.possible++;
    }
    if (any) elapsed++;
  }
  for (const { g, eligible, done } of weekly.values()) {
    const target = g.fois_semaine * (eligible / 7);
    const got = Math.min(done, target);
    score += got; possible += target;
    const p = pg(g.id);
    p.score += got; p.possible += target; p.count += done;
  }
  return { score, possible, rate: possible > EPS ? score / possible : null, elapsed, excused, perGoal, weekday, monthTotals };
}

/** Total cumulé (toutes dates) d'un objectif chiffré. */
function allTimeTotal(g) {
  let sum = 0;
  for (const [day, map] of Object.entries(state.checks)) {
    if (map[g.id] != null) sum += valueOf(g, day);
  }
  return sum;
}

/**
 * Séries de jours à 100 % (objectifs quotidiens / jours précis).
 * Jours sans objectif et jours excusés : neutres.
 * Aujourd'hui ne casse pas la série tant qu'il n'est pas terminé.
 */
function streaks() {
  const today = todayKey();
  if (!state.goals.length) return { current: 0, best: 0 };
  let start = today;
  for (const g of state.goals) { const c = tsToDk(g.created_at); if (c < start) start = c; }
  const perfect = (day) => {
    if (isExcused(day)) return null;
    const { score, total } = dayStats(day);
    if (!total) return null;
    return score >= total - EPS;
  };
  let best = 0, run = 0;
  for (let day = start; day <= today; day = addDays(day, 1)) {
    const p = perfect(day);
    if (p === null) continue;
    if (p) { run++; best = Math.max(best, run); } else if (day !== today) run = 0;
  }
  let current = 0;
  for (let day = today; day >= start; day = addDays(day, -1)) {
    const p = perfect(day);
    if (p === null) continue;
    if (p) current++;
    else if (day === today) continue;
    else break;
  }
  return { current, best };
}

/* =====================================================================
   6. ACTIONS UTILISATEUR
   ===================================================================== */
/** Valeur envoyée à la base pour une entrée locale (true, nombre ou 'rest'). */
const entryValeur = (v) => (v === 'rest' ? -1 : typeof v === 'number' ? v : null);

function queueCheck(day, g) {
  const v = entryOf(day, g.id);
  queue('checks', 'upsert', { date: day, goal_id: g.id, checked: v != null, valeur: entryValeur(v) });
}

/** Marque / démarque un jour de repos pour un objectif (ex. salle de sport). */
function toggleRest(goalId, day) {
  const g = findGoal(goalId);
  if (!g) return;
  setCheckLocal(day, g.id, false, entryOf(day, g.id) === 'rest' ? null : 'rest');
  queueCheck(day, g);
  commit();
}

/** Coche / décoche. Pour un objectif chiffré : bascule entre 0 et la cible. */
function toggleCheck(goalId, day) {
  const g = findGoal(goalId);
  if (!g || day > todayKey()) return; // les jours à venir ne se cochent pas
  if (isNumber(g)) setCheckLocal(day, g.id, false, fracOf(g, day) >= 1 - EPS ? 0 : g.cible);
  else setCheckLocal(day, g.id, entryOf(day, g.id) == null);
  queueCheck(day, g);
  commit();
}

/** Saisie de la valeur réalisée d'un objectif chiffré. */
function setValue(goalId, day, raw) {
  const g = findGoal(goalId);
  if (!g || day > todayKey()) return;
  const v = Math.max(0, Number(String(raw).replace(',', '.')) || 0);
  setCheckLocal(day, g.id, false, v);
  queueCheck(day, g);
  commit();
}

function addGoal(momentId, nom) {
  nom = nom.trim();
  if (!nom) return;
  const list = liveGoalsOf(momentId);
  if (list.some((g) => normName(g.nom) === normName(nom))) { toast(t('alreadyExists', nom)); return; }
  // Ajouté en regardant un jour passé : l'objectif compte à partir de ce jour-là
  // (pratique pour rattraper un oubli). Sinon, à partir d'aujourd'hui.
  const past = ui.day < todayKey();
  const g = normGoal({
    id: uuid(), moment_id: momentId, nom,
    ordre: list.length ? list[list.length - 1].ordre + 1 : 0,
    created_at: past ? parseDk(ui.day).toISOString() : new Date().toISOString(),
    repos: GYM_RE.test(nom), // bouton « Repos » d'office pour un objectif de sport
  });
  state.meta.restSeen = [...(state.meta.restSeen || []), g.id];
  state.goals.push(g);
  queue('goals', 'upsert', g);
  if (past) toast(t('addedFromDay', formatLongDate(ui.day)));
  else if (ui.day > todayKey()) toast(t('addedFromToday'));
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
  const g = findGoal(id);
  if (!nom || !g || g.nom === nom) { render(); return; }
  // Renommé en objectif de sport : bouton « Repos » activé.
  updateGoal(id, GYM_RE.test(nom) && !GYM_RE.test(g.nom) ? { nom, repos: true } : { nom });
}

/** Suppression : l'objectif est archivé et ne compte plus nulle part, jours passés compris. */
async function deleteGoal(id) {
  const g = findGoal(id);
  if (!g) return false;
  if (!(await ask(t('confirmDeleteGoal', g.nom)))) return false;
  updateGoal(id, { archived_at: new Date().toISOString() });
  toast(t('goalDeleted'));
  return true;
}

/** Place un objectif dans un moment, à une position donnée, puis renumérote. */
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
  const next = ms[ms.findIndex((m) => m.id === g.moment_id) + dir];
  if (next) placeGoal(id, next.id, dir < 0 ? Infinity : 0);
}

function addMoment(nom) {
  nom = nom.trim();
  if (!nom) return;
  const ms = sortedMoments();
  if (ms.some((m) => normName(m.nom) === normName(nom))) { toast(t('alreadyExists', nom)); return; }
  const m = { id: uuid(), nom, ordre: ms.length ? ms[ms.length - 1].ordre + 1 : 0 };
  state.moments.push(m);
  queue('moments', 'upsert', m);
  commit();
}

function renameMoment(id, nom) {
  const m = findMoment(id);
  nom = nom.trim();
  if (!m || !nom || m.nom === nom) { render(); return; }
  if (state.moments.some((x) => x.id !== id && normName(x.nom) === normName(nom))) { toast(t('alreadyExists', nom)); render(); return; }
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
  if (!(await ask(t('confirmDeleteMoment', m.nom, liveGoalsOf(id).length)))) return;
  const now = new Date().toISOString();
  // Tous les objectifs (même archivés) sont détachés avant la suppression (clé étrangère).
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

/** Met à jour l'excuse et/ou la note d'un jour. */
function updateDay(day, patch) {
  const cur = state.days[day] || { excuse: false, raison: null, note: null };
  const next = { ...cur, ...patch };
  setDayLocal(day, next);
  queue('days', 'upsert', { date: day, excuse: !!next.excuse, raison: next.raison || null, note: next.note || null });
  commit();
}

/** Téléchargement d'une sauvegarde JSON complète. */
function exportData() {
  const checks = [];
  for (const [date, map] of Object.entries(state.checks)) {
    for (const [goal_id, v] of Object.entries(map)) checks.push({ date, goal_id, checked: true, valeur: entryValeur(v) });
  }
  checks.sort((a, b) => a.date.localeCompare(b.date));
  const days = Object.entries(state.days).map(([date, d]) => ({ date, ...d })).sort((a, b) => a.date.localeCompare(b.date));
  const data = {
    app: 'My Goals', version: APP_VERSION, exported_at: new Date().toISOString(),
    moments: sortedMoments(), goals: state.goals, checks, days,
  };
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `my-goals-${todayKey()}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/* =====================================================================
   7. SYNCHRONISATION SUPABASE
   ---------------------------------------------------------------------
   « Local d'abord » : chaque action modifie l'état local et s'ajoute à la
   file d'attente. En ligne et connecté : on ENVOIE la file, puis on
   RÉCUPÈRE les données du serveur, qui deviennent la référence (les
   opérations encore en attente sont ré-appliquées par-dessus).
   ===================================================================== */
const syncEnabled = () => !SUPABASE_URL.includes('COLLE_ICI') && !SUPABASE_ANON_KEY.includes('COLLE_ICI')
  && typeof window.supabase !== 'undefined';

let sb = null;
let session = null;
let syncing = false;
let syncAgain = false;
let syncStatus = { kind: 'local', key: 'stLocal', detail: '' };
let syncTimer = null;
/** Tables facultatives absentes côté serveur lors de la dernière synchro (script SQL pas encore lancé). */
let syncSkipped = new Set();
const pendingCount = () => Object.values(state.outbox).filter((op) => !syncSkipped.has(op.table)).length;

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

/** Erreur renvoyée par la base (≠ erreur réseau) ? */
const isDbError = (e) => e && typeof e.code === 'string' && e.code.length > 0;

/**
 * Base pas encore migrée (colonne ou table inconnue) : on ne jette RIEN,
 * on garde la file et on affiche qu'une mise à jour SQL est nécessaire.
 */
const SCHEMA_CODES = ['PGRST204', 'PGRST205', '42703', '42P01'];
const isSchemaError = (e) => e && SCHEMA_CODES.includes(e.code);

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

/**
 * Description des tables synchronisées : colonnes envoyées (en plus de
 * user_id), clé de conflit et colonne de clé étrangère « facultative »
 * (remise à null si la ligne référencée a été supprimée ailleurs).
 * L'ordre du tableau respecte les dépendances (parents avant enfants).
 */
const SYNC_TABLES = [
  { name: 'moments', cols: ['id', 'nom', 'ordre'] },
  // repos : colonne facultative (script SQL v7) ; sans elle, le réglage reste sur l'appareil.
  { name: 'goals', cols: ['id', 'moment_id', 'nom', 'ordre', 'type', 'cible', 'unite', 'jours_actifs', 'fois_semaine', 'repos', 'created_at', 'archived_at'], nullableFk: 'moment_id', optionalCols: ['repos'] },
  { name: 'checks', cols: ['date', 'goal_id', 'checked', 'valeur'], conflict: 'user_id,date,goal_id' },
  { name: 'days', cols: ['date', 'excuse', 'raison', 'note'], conflict: 'user_id,date' },
  // heure_fin : colonne facultative (script SQL v6) ; sans elle, les tâches se synchronisent sans l'heure de fin.
  // Colonnes facultatives (scripts SQL v6 / v8) : sans elles, la tâche se synchronise sans ces informations.
  { name: 'tasks', cols: ['id', 'date', 'titre', 'heure', 'heure_fin', 'repetition', 'dates_faites', 'dates_sautees', 'done', 'ordre', 'created_at'], optionalCols: ['heure_fin', 'repetition', 'dates_faites', 'dates_sautees'] },
];
const TABLE = Object.fromEntries(SYNC_TABLES.map((x) => [x.name, x]));
/** Tables simples (listes d'objets avec id) gérées génériquement. */
const LIST_TABLES = ['tasks'];
/** Ordre des suppressions (enfants avant parents). */
const DELETE_ORDER = ['tasks', 'moments'];

async function pullRemote() {
  const order = { checks: ['date', 'goal_id'], days: ['date'] };
  const entries = await Promise.all(SYNC_TABLES.map(async ({ name, optional }) => {
    try {
      const rows = await fetchAll(name, (q) => {
        let x = name === 'checks' ? q.eq('checked', true) : q;
        for (const col of order[name] || ['id']) x = x.order(col);
        return x;
      });
      return [name, rows];
    } catch (e) {
      if (optional && isSchemaError(e)) return [name, null]; // table pas encore créée
      throw e;
    }
  }));
  return Object.fromEntries(entries);
}

/** Retire user_id d'une ligne distante. */
const stripUser = ({ user_id, ...rest }) => rest;

/** Remplace l'état local par celui du serveur, puis ré-applique ce qui reste à envoyer. */
function applyRemote(r) {
  state.moments = r.moments.map(({ id, nom, ordre }) => ({ id, nom, ordre }));
  state.goals = r.goals.map(normGoal);
  state.checks = {};
  for (const c of r.checks) setCheckLocal(c.date, c.goal_id, true, c.valeur);
  state.days = {};
  for (const d of r.days) setDayLocal(d.date, d);
  // null = table indisponible côté serveur : on garde les données locales.
  for (const name of LIST_TABLES) if (r[name] !== null) state[name] = (r[name] || []).map(stripUser);
  Object.values(state.outbox).forEach(applyOp);
}

/** Opération → ligne à envoyer (colonnes connues + user_id). */
function toRow(op, uid) {
  const row = { user_id: uid };
  for (const col of TABLE[op.table].cols) row[col] = op.row[col] ?? null;
  if (op.table === 'goals') row.type ||= 'check';
  if (op.table === 'checks') row.checked = !!op.row.checked;
  if (op.table === 'days') row.excuse = !!op.row.excuse;
  if (op.table === 'tasks') row.done = !!op.row.done;
  return row;
}

/**
 * Envoie un lot. Si la base refuse une ligne (ex. clé étrangère après une
 * suppression faite sur un autre appareil), on réessaie ligne par ligne et
 * on corrige / ignore les lignes impossibles pour ne jamais bloquer la file.
 */
/** Colonnes facultatives absentes côté serveur (script SQL pas encore lancé). */
const missingCols = new Set();
const stripMissing = (table, row) => {
  const out = { ...row };
  for (const c of TABLE[table].optionalCols || []) if (missingCols.has(`${table}.${c}`)) delete out[c];
  return out;
};

async function sendBatch(table, rows) {
  if (!rows.length) return;
  const { conflict, nullableFk, optionalCols } = TABLE[table];
  const opts = conflict ? { onConflict: conflict } : undefined;
  rows = rows.map((r) => stripMissing(table, r));
  let { error } = await sb.from(table).upsert(rows, opts);
  // Colonne facultative inconnue de la base : on la retire et on réessaie.
  if (error && optionalCols && (error.code === 'PGRST204' || error.code === '42703')) {
    for (const c of optionalCols) if (String(error.message || '').includes(c)) missingCols.add(`${table}.${c}`);
    if (!optionalCols.some((c) => missingCols.has(`${table}.${c}`))) optionalCols.forEach((c) => missingCols.add(`${table}.${c}`));
    rows = rows.map((r) => stripMissing(table, r));
    ({ error } = await sb.from(table).upsert(rows, opts));
  }
  if (!error) return;
  if (!isDbError(error) || isSchemaError(error)) throw error;
  for (const row of rows) {
    let { error: e } = await sb.from(table).upsert(row, opts);
    if (e && (!isDbError(e) || isSchemaError(e))) throw e;
    if (e && e.code === '23503' && nullableFk) {
      ({ error: e } = await sb.from(table).upsert({ ...row, [nullableFk]: null }, opts));
    }
    if (e) console.warn(`Ligne ignorée (${table})`, row, e);
  }
}

/** Envoie toute la file d'attente, dans un ordre qui respecte les dépendances. */
async function flushOutbox() {
  const entries = Object.entries(state.outbox);
  if (!entries.length) return;
  const uid = session.user.id;
  const pick = (table, kind) => entries.filter(([, op]) => op.table === table && op.kind === kind);

  const skipped = new Set(); // tables facultatives pas encore créées : leurs opérations restent en attente
  syncSkipped = skipped;
  const guard = async (name, fn) => {
    try { await fn(); } catch (e) {
      if (TABLE[name].optional && isSchemaError(e)) skipped.add(name); else throw e;
    }
  };
  for (const { name } of SYNC_TABLES) await guard(name, () => sendBatch(name, pick(name, 'upsert').map(([, op]) => toRow(op, uid))));
  for (const name of DELETE_ORDER) {
    const ids = pick(name, 'delete').map(([, op]) => op.row.id);
    if (!ids.length) continue;
    await guard(name, async () => {
      const { error } = await sb.from(name).delete().in('id', ids);
      if (error && (!isDbError(error) || isSchemaError(error))) throw error;
    });
  }
  // On retire de la file uniquement ce qui a été envoyé (et pas modifié entre-temps).
  for (const [key, op] of entries) {
    if (skipped.has(op.table)) continue;
    if (state.outbox[key] && state.outbox[key].t === op.t) delete state.outbox[key];
  }
  saveState();
}

function reportSyncError(e) {
  console.error(e);
  if (isSchemaError(e)) setSyncStatus('error', 'stSchema');
  else if (isDbError(e)) setSyncStatus('error', 'stError', e.message || String(e));
  else setSyncStatus('offline', 'stRetry');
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
    applyRemote(await pullRemote());
    autoEnableRest();
    state.meta.lastSync = Date.now();
    saveState();
    render({ background: true });
    const pending = pendingCount();
    setSyncStatus(pending ? 'busy' : 'ok', pending ? 'stPending' : 'stSynced');
  } catch (e) {
    failed = true;
    reportSyncError(e);
  } finally {
    syncing = false;
    if (syncAgain || pendingCount()) { syncAgain = false; scheduleSync(failed ? 30000 : 1500); }
  }
}

/** Ajoute TOUTES les données locales à la file (première connexion d'un appareil). */
function queueSnapshot() {
  state.moments.forEach((m) => queue('moments', 'upsert', m));
  state.goals.forEach((g) => queue('goals', 'upsert', g));
  for (const [date, map] of Object.entries(state.checks)) {
    for (const [goal_id, v] of Object.entries(map)) queue('checks', 'upsert', { date, goal_id, checked: true, valeur: entryValeur(v) });
  }
  for (const [date, d] of Object.entries(state.days)) queue('days', 'upsert', { date, ...d });
  for (const name of LIST_TABLES) state[name].forEach((x) => queue(name, 'upsert', x));
}

/**
 * Fusionne les données locales dans celles du serveur SANS créer de doublon :
 * un moment ou un objectif qui existe déjà côté serveur sous le même nom est
 * rattaché à celui-ci (ses coches suivent). Seuls les éléments vraiment nouveaux sont envoyés.
 */
function mergeLocalIntoRemote(remote) {
  const idMap = new Map();
  const re = (id) => idMap.get(id) ?? id;
  const match = (list, pick) => { const used = new Set(); return (x) => { const r = list.find((y) => !used.has(y.id) && pick(x, y)); if (r) used.add(r.id); return r; }; };

  const findM = match(remote.moments, (x, y) => normName(x.nom) === normName(y.nom));
  for (const m of state.moments) { const r = findM(m); if (r) idMap.set(m.id, r.id); }
  const findG = match(remote.goals, (x, y) => normName(x.nom) === normName(y.nom) && re(x.moment_id) === y.moment_id && !x.archived_at === !y.archived_at);
  for (const g of state.goals) { const r = findG(g); if (r) idMap.set(g.id, r.id); }

  // Éléments nouveaux uniquement (les autres existent déjà côté serveur).
  state.moments.filter((m) => !idMap.has(m.id)).forEach((m) => queue('moments', 'upsert', m));
  state.goals.filter((g) => !idMap.has(g.id)).forEach((g) => queue('goals', 'upsert', { ...g, moment_id: re(g.moment_id) }));
  // Données saisies : rattachées aux éléments conservés.
  for (const [date, map] of Object.entries(state.checks)) {
    for (const [gid, v] of Object.entries(map)) queue('checks', 'upsert', { date, goal_id: re(gid), checked: true, valeur: entryValeur(v) });
  }
  const remoteDays = new Set((remote.days || []).map((d) => d.date));
  for (const [date, d] of Object.entries(state.days)) if (!remoteDays.has(date)) queue('days', 'upsert', { date, ...d });
  state.tasks.forEach((x) => queue('tasks', 'upsert', x));
}

/**
 * Première connexion d'un compte sur cet appareil. On charge d'abord les
 * données du serveur, puis :
 *  - compte vide → on y envoie les données locales, ou les objectifs par
 *    défaut s'il n'y en a aucune (seul cas où ils sont créés) ;
 *  - appareil sans données personnelles → on prend celles du serveur ;
 *  - sinon → fusion par nom, sans doublon.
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
      state = emptyState();
      state.meta.welcomeDone = true;
    }
    const remote = await pullRemote();
    const remoteEmpty = !remote.moments.length && !remote.goals.length;
    const localHasData = state.moments.length || state.goals.length;
    state.outbox = {};
    if (remoteEmpty) {
      if (!localHasData) seedDefaults(state);
      queueSnapshot();
    } else if (localHasData && !state.meta.pristine) {
      mergeLocalIntoRemote(remote);
    }
    applyRemote(remote); // serveur + opérations en attente ré-appliquées
    autoEnableRest();
    state.meta.ownerId = uid;
    saveState();
    render({ background: true });
    handlingSession = false;
    await syncNow();
    toast(t('dataSynced'));
  } catch (e) {
    reportSyncError(e);
  } finally {
    handlingSession = false;
  }
}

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
  if (location.hash.includes('access_token') || location.search.includes('code=')) {
    history.replaceState(null, '', location.pathname);
  }
  if (!session) {
    setSyncStatus('local', 'stNotSignedIn');
    if (!state.meta.welcomeDone) openSettings();
  }
}

/* =====================================================================
   8. RENDU
   ===================================================================== */
const ui = {
  day: todayKey(),
  month: { y: new Date().getFullYear(), m: new Date().getMonth() },
  edit: false,
  adding: null,          // id du moment dont le champ « Ajouter » est ouvert
  addingMoment: false,
  tab: 'day',
  goalSheet: null,
  focusAdd: false,
  addingTaskDay: null,   // jour dont le champ « tâche » est ouvert (vue Semaine)
  year: new Date().getFullYear(), // année affichée dans l'onglet Année
  yearGoal: 'all',       // objectif choisi dans le bilan de l'année
};

/**
 * Ré-affiche tout. Un rendu « en arrière-plan » (après une synchro) est
 * reporté si l'utilisateur est en train de saisir dans un champ.
 */
let renderPending = false;
function render(opts = {}) {
  const active = document.activeElement;
  if (opts.background && active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA')
      && (active.closest('#app') || active.closest('dialog'))) {
    renderPending = true;
    return;
  }
  renderPending = false;
  renderChrome();
  renderToday();
  renderWeek();
  renderCalendar();
  renderStats();
  renderYear();
  renderTimerBar();
  if (ui.goalSheet && $('#dlg-goal').open) renderGoalSheet();
  if (!opts.background && $('#dlg-settings').open) renderSettings();
}

/* Onglets construits par le code (et non lus dans index.html) : si le navigateur
   garde quelques minutes une ancienne page en cache, la navigation reste juste. */
const TAB_ICONS = {
  year: '<path d="M3 3v18h18"/><path d="M7 15l4-4 3 3 5-6"/>',
  day: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="m9 12 2 2 4-4"/>',
  week: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18M8.5 9v11M15.5 9v11"/>',
  month: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18M8 14h.01M12 14h.01M16 14h.01M8 18h.01M12 18h.01"/>',
};
const TAB_LABEL = { day: 'tabDay', week: 'tabWeek', month: 'tabMonth', year: 'tabYear' };

function renderNav() {
  const on = (tab) => (tab === ui.tab ? ' active on" aria-current="page' : '');
  const desk = $('.desk-nav');
  if (desk) {
    desk.innerHTML = TABS.map((tab) => `<button data-action="tab" data-tab="${tab}" class="${on(tab)}">${t(TAB_LABEL[tab])}</button>`).join('');
  }
  const bar = $('.tabbar');
  if (bar) {
    bar.innerHTML = TABS.map((tab) => `<button data-action="tab" data-tab="${tab}" class="tab${on(tab)}">
      <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">${TAB_ICONS[tab]}</svg>
      <span>${t(TAB_LABEL[tab])}</span></button>`).join('');
  }
}

/** Textes fixes de la page (titre, onglets, sélecteur de langue). */
function renderChrome() {
  renderNav();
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

function setLang(lang) {
  if (!I18N[lang] || lang === LANG) return;
  LANG = lang;
  try { localStorage.setItem(LANG_KEY, lang); } catch (e) { /* stockage indisponible */ }
  render();
}

/* ---------- Icônes linéaires (style Lucide) ---------- */
const svg = (d, w = 2) => `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const ICON = {
  left: svg('<path d="m15 18-6-6 6-6"/>'),
  right: svg('<path d="m9 18 6-6-6-6"/>'),
  up: svg('<path d="m18 15-6-6-6 6"/>'),
  down: svg('<path d="m6 9 6 6 6-6"/>'),
  check: svg('<path d="M20 6 9 17l-5-5"/>', 2.5),
  more: svg('<circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/><circle cx="5" cy="12" r="1"/>'),
  trash: svg('<path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>', 1.75),
  pencil: svg('<path d="M12 20h9M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/>', 1.75),
  close: svg('<path d="M18 6 6 18M6 6l12 12"/>'),
  plus: svg('<path d="M12 5v14M5 12h14"/>'),
  refresh: svg('<path d="M3 12a9 9 0 0 1 15.5-6.2L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-15.5 6.2L3 16"/><path d="M3 21v-5h5"/>', 1.75),
  repeat: svg('<path d="m17 2 4 4-4 4"/><path d="M3 11v-1a4 4 0 0 1 4-4h14"/><path d="m7 22-4-4 4-4"/><path d="M21 13v1a4 4 0 0 1-4 4H3"/>', 1.75),
  play: svg('<path d="M7 4.5v15l12-7.5Z"/>', 1.75),
  stop: svg('<rect x="6" y="6" width="12" height="12" rx="1.5"/>', 1.75),
  grip: svg('<circle cx="9" cy="6" r="1"/><circle cx="15" cy="6" r="1"/><circle cx="9" cy="12" r="1"/><circle cx="15" cy="12" r="1"/><circle cx="9" cy="18" r="1"/><circle cx="15" cy="18" r="1"/>', 2),
  moon: svg('<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/>', 1.75),
  pause: svg('<circle cx="12" cy="12" r="10"/><path d="M10 15V9M14 15V9"/>', 1.75),
};

/** Libellé de fréquence : « Lun · Mer · Ven » ou « 3× par semaine ». */
function freqLabel(g) {
  if (isWeekly(g)) return t('perWeek', g.fois_semaine);
  if (!g.jours_actifs || g.jours_actifs.length === 7) return '';
  const names = t('dayShort');
  return [...g.jours_actifs].sort().map((d) => names[d - 1]).join(' · ');
}

/** Anneau SVG fait main : fond + arc proportionnel. */
function ring(pct, size, stroke, inner = '') {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const dash = Math.max(0, Math.min(1, pct / 100)) * c;
  const h = size / 2;
  return `<svg class="ring" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" role="img" aria-label="${Math.round(pct)}%">
    <circle cx="${h}" cy="${h}" r="${r}" fill="none" stroke="var(--track)" stroke-width="${stroke}"/>
    ${pct > 0 ? `<circle cx="${h}" cy="${h}" r="${r}" fill="none" stroke="var(--accent)" stroke-width="${stroke}"
      stroke-dasharray="${dash} ${c}" transform="rotate(-90 ${h} ${h})"/>` : ''}
    ${inner}
  </svg>`;
}

const pctText = (r) => (r == null ? '—' : `${Math.round(r * 100)}%`);

/* ---------- Écran 1 : Jour ---------- */
function renderToday() {
  const day = ui.day;
  const today = todayKey();
  const future = day > today;
  const st = dayStats(day);
  const pct = st.total ? Math.round((st.score / st.total) * 100) : 0;
  const info = dayInfo(day);

  const groups = sortedMoments().map((m) => ({ moment: m, goals: liveGoalsOf(m.id) }));
  const orphans = state.goals.filter((g) => !g.archived_at && !findMoment(g.moment_id));
  if (orphans.length) groups.push({ moment: null, goals: orphans.sort(byOrder) });

  const back = `<button class="link" data-action="go-today">${t('backToToday')}</button>`;
  let eyebrow;
  if (day === today) eyebrow = t('today');
  else if (day === addDays(today, -1)) eyebrow = `${t('yesterday')} · ${back}`;
  else if (day === addDays(today, 1)) eyebrow = `${t('tomorrow')} · ${back}`;
  else eyebrow = back;

  let summary;
  if (st.excused) {
    summary = `<div class="summary excused">
        <div class="summary-top"><span class="label">${t('excusedDay')}</span><span class="summary-val muted">—</span></div>
        <div class="bar hatched"></div>
        <div class="summary-sub">${esc(info.raison || '')}${info.raison ? ' · ' : ''}${t('excusedHint')}</div>
      </div>`;
  } else if (future) {
    summary = `<div class="summary future">
        <div class="summary-top"><span class="label">${t('plannedDay')}</span><span class="summary-val muted">—</span></div>
        <div class="bar"></div>
        <div class="summary-sub">${st.total ? t('plannedGoals', st.total) : t('noGoalsToday')} · ${t('futureLocked')}</div>
      </div>`;
  } else {
    const complete = st.total && st.score >= st.total - EPS;
    summary = `<div class="summary ${complete ? 'complete' : ''}">
        <div class="summary-top"><span class="label">${complete ? `${ICON.check}${t('dayComplete')}` : t('dailyCompletion')}</span><span class="summary-val">${st.total ? pct : '—'}${st.total ? '<small>%</small>' : ''}</span></div>
        ${segmentBar(day, pct)}
        <div class="summary-sub">${st.total ? `${t('dayCount', st.full, st.total)} · ${pct} %` : t('noGoalsToday')}</div>
      </div>`;
  }

  let html = `
    <div class="day-nav">
      <button class="icon-btn" data-action="prev-day" aria-label="${t('prevDay')}">${ICON.left}</button>
      <div class="day-title">
        <div class="eyebrow">${eyebrow}</div>
        <h1>${esc(formatLongDate(day))}</h1>
      </div>
      <button class="icon-btn" data-action="next-day" aria-label="${t('nextDay')}">${ICON.right}</button>
    </div>
    ${renderWeekStrip(day)}
    <div class="day-layout">
    <div class="day-main">
    ${summary}
    <div class="toolbar">
      <button class="btn btn-sm" data-action="${st.excused ? 'unexcuse' : 'excuse'}">${ICON.pause}${st.excused ? t('removeExcuse') : t('excuseDay')}</button>
      <button class="btn btn-sm ${ui.edit ? 'active' : ''}" data-action="toggle-edit">${ui.edit ? `${ICON.check}${t('done')}` : `${ICON.pencil}${t('edit')}`}</button>
    </div>`;

  let hasWeekly = false;
  for (const { moment, goals } of groups) {
    const mid = moment ? moment.id : '';
    const shown = ui.edit ? goals : goals.filter((g) => goalVisibleOn(g, day));
    if (shown.some(isWeekly)) hasWeekly = true;
    const items = shown.map((g) => renderGoalRow(g, day)).join('');
    const counted = shown.filter((g) => goalActiveOn(g, day));
    const doneHere = counted.filter((g) => fracOf(g, day) >= 1 - EPS).length;

    html += `<section class="moment" ${moment ? `data-moment="${mid}"` : ''}>
      <header class="moment-head">
        ${ui.edit && moment ? `
          <input class="input moment-name" data-rename-moment="${mid}" value="${esc(moment.nom)}" aria-label="${t('momentName')}" enterkeyhint="done">
          <div class="mini-actions">
            <button class="icon-btn sm" data-action="moment-up" data-id="${mid}" aria-label="${t('moveUp')}">${ICON.up}</button>
            <button class="icon-btn sm" data-action="moment-down" data-id="${mid}" aria-label="${t('moveDown')}">${ICON.down}</button>
            <button class="icon-btn sm danger" data-action="moment-delete" data-id="${mid}" aria-label="${t('deleteMoment')}">${ICON.trash}</button>
          </div>`
        : `<h2>${esc(moment ? moment.nom : t('noMoment'))}</h2>
           ${counted.length && !future ? `<span class="moment-count">${doneHere}/${counted.length}</span>` : ''}`}
      </header>
      <ul class="goals">${items || (ui.edit ? '' : `<li class="empty">${t('nothingPlanned')}</li>`)}</ul>
      ${moment ? renderAddGoal(mid) : ''}
    </section>`;
  }

  if (ui.edit) {
    html += ui.addingMoment
      ? `<form class="add-form add-moment" data-form="add-moment">
          <input id="add-moment-input" class="input" placeholder="${t('momentPlaceholder')}" enterkeyhint="done" autocomplete="off">
          <button class="btn btn-primary">${t('addBtn')}</button>
          <button type="button" class="icon-btn" data-action="cancel-add-moment" aria-label="${t('cancel')}">${ICON.close}</button>
        </form>`
      : `<button class="btn btn-dashed full" data-action="add-moment">${ICON.plus}${t('addMoment')}</button>`;
    html += `<p class="hint">${t('hint')}</p>`;
  } else if (hasWeekly) {
    html += `<p class="hint">${t('weeklyNotCounted')}</p>`;
  }

  if (!state.moments.length && !state.goals.length && !ui.edit) {
    const canSignIn = syncConfigured() && !session;
    html += `<section class="card empty-state">
      <h2>${t('emptyTitle')}</h2>
      <p class="muted small">${canSignIn ? t('emptyDesc') : t('emptyDescLocal')}</p>
      <div class="row">
        ${canSignIn ? `<button class="btn btn-primary" data-action="open-settings">${t('signIn')}</button>` : ''}
        <button class="btn" data-action="seed-defaults">${t('createDefaults')}</button>
      </div>
    </section>`;
  }

  // Colonne de droite (sur PC) : tâches + note du jour
  html += `</div><aside class="day-side">`;
  html += renderTasksBlock(day);
  html += renderAgenda(day);
  html += `<section class="block">
    <div class="block-head"><label class="label" for="note-input">${t('note')}</label></div>
    <textarea id="note-input" class="input note" data-note-day="${day}" maxlength="2000" rows="8" placeholder="${t('notePlaceholder')}">${esc(info?.note || '')}</textarea>
  </section>`;
  html += `</aside></div>`;

  $('#view-today').innerHTML = html;
  focusAgenda();

  if (ui.focusAdd) {
    ui.focusAdd = false;
    if (ui.adding) $(`#add-input-${CSS.escape(ui.adding)}`)?.focus();
    if (ui.addingMoment) $('#add-moment-input')?.focus();
  }
}

function renderGoalRow(g, day) {
  const visible = goalVisibleOn(g, day);
  const future = day > todayKey();
  const f = fracOf(g, day);
  const done = f >= 1 - EPS;
  const freq = freqLabel(g);

  if (ui.edit) {
    const meta = [freq, isNumber(g) ? `${t('target')} ${fmt(g.cible)}${g.unite ? ` ${g.unite}` : ''}` : '',
      visible ? '' : t('inactiveDay')].filter(Boolean).join(' · ');
    return `<li class="goal editing ${visible ? '' : 'inactive'}" data-goal="${g.id}">
      <button class="drag-handle" data-drag="${g.id}" aria-label="${t('dragGoal')}" title="${t('dragGoal')}">${ICON.grip}</button>
      <input class="input" data-rename-goal="${g.id}" value="${esc(g.nom)}" aria-label="${t('goalName')}" enterkeyhint="done">
      <div class="mini-actions">
        <button class="icon-btn sm" data-action="goal-up" data-id="${g.id}" aria-label="${t('moveUp')}">${ICON.up}</button>
        <button class="icon-btn sm" data-action="goal-down" data-id="${g.id}" aria-label="${t('moveDown')}">${ICON.down}</button>
        <button class="icon-btn sm" data-action="goal-menu" data-id="${g.id}" aria-label="${t('options')}">${ICON.more}</button>
      </div>
      ${meta ? `<div class="goal-meta">${esc(meta)}</div>` : ''}
    </li>`;
  }

  const rest = isRest(g, day);
  const canRest = g.repos && !isWeekly(g) && visible;
  const metas = [];
  if (rest) metas.push(t('restDayLong'));
  else if (isNumber(g)) metas.push(future ? `${t('target')} ${fmt(g.cible)}${g.unite ? ` ${g.unite}` : ''}` : t('valueOf', fmt(valueOf(g, day)), fmt(g.cible), g.unite || ''));
  if (isWeekly(g)) {
    const wp = weekProgress(g, day);
    metas.push(t('thisWeek', fmt(wp.done), wp.target));
  } else if (freq) metas.push(freq);

  // Case : carré pour « à cocher », petit anneau de progression pour « chiffré ».
  const box = isNumber(g)
    ? `<span class="box ring-box ${done ? 'full' : ''}">${done ? ICON.check : ring(f * 100, 24, 3)}</span>`
    : `<span class="box">${ICON.check}</span>`;

  return `<li class="goal ${done ? 'done' : ''} ${isNumber(g) ? 'numeric' : ''} ${future ? 'future' : ''} ${rest ? 'rest' : ''}">
    <button class="goal-check" data-action="toggle" data-id="${g.id}" role="checkbox" aria-checked="${done}" ${future || rest ? 'disabled' : ''}>
      ${rest ? `<span class="box rest-box">${ICON.moon}</span>` : box}
      <span class="goal-text">
        <span class="goal-name">${esc(g.nom)}</span>
        ${metas.length ? `<span class="goal-meta">${esc(metas.join(' · '))}</span>` : ''}
      </span>
    </button>
    ${canRest ? `<button class="rest-btn ${rest ? 'on' : ''}" data-action="toggle-rest" data-id="${g.id}" aria-pressed="${rest}" title="${rest ? t('cancelRest') : t('markRest')}">${ICON.moon}<span>${rest ? t('cancelRestShort') : t('restDay')}</span></button>` : ''}
    ${timerButton(g, day, rest)}
    ${isNumber(g) && !future && !rest ? `<label class="value-field">
      <input class="input value" type="number" inputmode="decimal" min="0" step="any" data-value-goal="${g.id}" value="${valueOf(g, day) || ''}" placeholder="0" aria-label="${t('value')} ${esc(g.nom)}">
      ${g.unite ? `<span>${esc(g.unite)}</span>` : ''}
    </label>` : ''}
  </li>`;
}

/* ---------- Minuteur (objectifs chiffrés en minutes) ----------
   ▶ lance un chrono pour aujourd'hui ; ■ l'arrête et ajoute les minutes à la
   valeur du jour. Le chrono survit à la fermeture de l'app (enregistré
   localement sur l'appareil). */
const MIN_RE = /^(min|mins|minute|minutes)$/i;
const isTimerGoal = (g) => isNumber(g) && MIN_RE.test((g.unite || '').trim());
const fmtClock = (ms) => { const s = Math.max(0, Math.floor(ms / 1000)); const h = Math.floor(s / 3600); const m = Math.floor((s % 3600) / 60); return `${h ? `${h}:${pad(m)}` : m}:${pad(s % 60)}`; };

function timerButton(g, day, rest) {
  if (!isTimerGoal(g) || day !== todayKey() || rest) return '';
  const tm = state.meta.timer;
  const running = tm && tm.goalId === g.id;
  return running
    ? `<button class="timer-btn on" data-action="timer-stop" data-id="${g.id}" title="${t('timerStop')}">${ICON.stop}<span class="timer-elapsed tnum" data-start="${tm.start}">${fmtClock(Date.now() - tm.start)}</span></button>`
    : `<button class="timer-btn" data-action="timer-start" data-id="${g.id}" title="${t('timerStart')}" aria-label="${t('timerStart')}">${ICON.play}</button>`;
}

function startTimer(goalId) {
  if (state.meta.timer) stopTimer(); // un seul chrono à la fois
  state.meta.timer = { goalId, day: todayKey(), start: Date.now() };
  saveState();
  render();
}

/** Chrono d'une tâche de l'agenda (toucher l'événement → Démarrer le minuteur). */
function startTaskTimer(taskId, day) {
  if (state.meta.timer) stopTimer();
  state.meta.timer = { taskId, day, start: Date.now() };
  saveState();
  render();
}

/** Durée lisible : « 45 min », « 1 h 05 ». */
const fmtDuration = (ms) => { const m = Math.max(0, Math.round(ms / 60000)); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${pad(m % 60)}`; };

/**
 * Arrête le chrono. Objectif chiffré : les minutes s'ajoutent à la valeur du jour.
 * Tâche : elle est marquée comme faite et la durée s'affiche.
 */
function stopTimer() {
  const tm = state.meta.timer;
  if (!tm) return;
  state.meta.timer = null;
  const elapsed = Date.now() - tm.start;
  if (tm.taskId) {
    const x = state.tasks.find((k) => k.id === tm.taskId);
    if (x) {
      const done = x.repetition ? (x.dates_faites || []).includes(tm.day) : x.done;
      if (!done) toggleTask(x.id, tm.day); else { saveState(); render(); }
      toast(t('taskTimerDone', x.titre, fmtDuration(elapsed)));
    } else { saveState(); render(); }
    return;
  }
  const g = findGoal(tm.goalId);
  const minutes = Math.round(elapsed / 60000);
  if (g && minutes > 0) {
    setValue(g.id, tm.day, valueOf(g, tm.day) + minutes);
    toast(t('timerAdded', minutes, g.nom));
  } else { saveState(); render(); }
}

/** Barre du chrono en cours (visible sur tous les onglets). */
function renderTimerBar() {
  let bar = $('#timer-bar');
  const tm = state.meta.timer;
  const goal = tm && !tm.taskId ? findGoal(tm.goalId) : null;
  const name = tm ? (tm.taskId ? state.tasks.find((k) => k.id === tm.taskId)?.titre : goal && !goal.archived_at ? goal.nom : null) : null;
  if (tm && !name) { state.meta.timer = null; saveState(); }
  document.body.classList.toggle('has-timer', !!(tm && name));
  if (!tm || !name) { if (bar) bar.remove(); return; }
  if (!bar) { bar = document.createElement('div'); bar.id = 'timer-bar'; document.body.appendChild(bar); }
  bar.innerHTML = `<span class="tb-dot"></span><span class="tb-name">${esc(name)}</span>
    <span class="timer-elapsed tnum" data-start="${tm.start}">${fmtClock(Date.now() - tm.start)}</span>
    <button class="btn btn-sm" data-action="timer-stop">${ICON.stop}${t('timerStopShort')}</button>`;
}

/* ---------- Panneau d'une tâche (toucher un événement de l'agenda) ---------- */
function openTaskSheet(id, day) {
  const x = state.tasks.find((k) => k.id === id);
  if (!x) return;
  let dlg = $('#dlg-task');
  if (!dlg) {
    dlg = document.createElement('dialog');
    dlg.id = 'dlg-task'; dlg.className = 'sheet sheet-small';
    document.body.appendChild(dlg);
    dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
  }
  const done = x.repetition ? (x.dates_faites || []).includes(day) : x.done;
  const tm = state.meta.timer;
  const running = tm && tm.taskId === id;
  const range = x.heure ? `${x.heure}${x.heure_fin ? `–${x.heure_fin}` : ''}` : '';
  dlg.innerHTML = `<div class="sheet-inner task-sheet">
    <div class="sheet-head"><h2>${esc(x.titre)}</h2>
      <button class="icon-btn" data-action="close-task-sheet" aria-label="${t('close')}">${ICON.close}</button></div>
    <p class="muted small tnum">${esc(formatLongDate(day))}${range ? ` · ${esc(range)}` : ''}${x.repetition ? ` · ${t('repeat_' + x.repetition)}` : ''}</p>
    <div class="choice-list">
      ${running
        ? `<button class="btn btn-primary" data-action="sheet-timer-stop">${ICON.stop}${t('timerStopShort')} · <span class="timer-elapsed tnum" data-start="${tm.start}">${fmtClock(Date.now() - tm.start)}</span></button>`
        : `<button class="btn btn-primary" data-action="sheet-timer-start" data-id="${id}" data-day="${day}">${ICON.play}${t('startTimer')}</button>`}
      <button class="btn" data-action="sheet-task-toggle" data-id="${id}" data-day="${day}">${ICON.check}${done ? t('markNotDone') : t('markDone')}</button>
      <button class="btn btn-danger" data-action="sheet-task-delete" data-id="${id}" data-day="${day}">${ICON.trash}${t('delete')}</button>
    </div>
  </div>`;
  if (!dlg.open) dlg.showModal();
}

// Met à jour l'affichage du chrono chaque seconde (sans tout ré-afficher).
setInterval(() => {
  document.querySelectorAll('.timer-elapsed').forEach((el) => { el.textContent = fmtClock(Date.now() - Number(el.dataset.start)); });
}, 1000);

function renderAddGoal(mid) {
  if (ui.adding === mid) {
    return `<form class="add-form" data-form="add-goal" data-moment="${mid}">
      <input id="add-input-${mid}" class="input" placeholder="${t('goalName')}" enterkeyhint="done" autocomplete="off">
      <button class="btn btn-primary">${t('ok')}</button>
      <button type="button" class="icon-btn" data-action="cancel-add" aria-label="${t('close')}">${ICON.close}</button>
    </form>`;
  }
  return `<button class="add-btn" data-action="add-goal" data-moment="${mid}">${ICON.plus}${t('add')}</button>`;
}

/**
 * Barre de progression segmentée : un segment par objectif du jour,
 * rempli selon son avancement (prorata pour les objectifs chiffrés).
 * Au-delà de 16 objectifs, barre continue classique.
 */
function segmentBar(day, pct) {
  const goals = state.goals.filter((g) => goalActiveOn(g, day))
    .sort((a, b) => (findMoment(a.moment_id)?.ordre ?? 99) - (findMoment(b.moment_id)?.ordre ?? 99) || a.ordre - b.ordre);
  const aria = `role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100"`;
  if (!goals.length || goals.length > 16) return `<div class="bar" ${aria}><span style="width:${pct}%"></span></div>`;
  return `<div class="segbar" ${aria}>${goals.map((g) => {
    const f = fracOf(g, day);
    return `<span class="seg ${f >= 1 - EPS ? 'full' : ''}" title="${esc(g.nom)}"><i style="width:${Math.round(f * 100)}%"></i></span>`;
  }).join('')}</div>`;
}

/** Bande de la semaine (vue Jour) : 7 pastilles colorées selon le %, toucher = changer de jour. */
function renderWeekStrip(day) {
  const start = weekStart(day);
  const today = todayKey();
  const letters = t('dayLetters');
  return `<nav class="week-strip" aria-label="${t('weekStrip')}">${Array.from({ length: 7 }, (_, i) => {
    const d = addDays(start, i);
    const lvl = dayLevel(d);
    const s = lvl === 'future' || lvl === 'none' || lvl === 'excused' ? null : dayStats(d);
    const label = `${formatLongDate(d)}${s ? ` — ${Math.round((s.score / s.total) * 100)}%` : ''}`;
    return `<button class="ws-day ${d === day ? 'selected' : ''} ${d === today ? 'today' : ''}" data-action="open-day" data-day="${d}" aria-label="${esc(label)}" ${d === day ? 'aria-current="date"' : ''}>
      <span class="ws-letter">${letters[i]}</span>
      <span class="ws-num tnum">${parseDk(d).getDate()}</span>
      <span class="ws-dot lvl-${lvl}"></span>
    </button>`;
  }).join('')}</nav>`;
}

/* ---------- Écran 2 : Calendrier (heatmap) ---------- */
function renderCalendar() {
  const { y, m } = ui.month;
  const offset = (new Date(y, m, 1).getDay() + 6) % 7; // lundi en premier
  const days = new Date(y, m + 1, 0).getDate();
  const today = todayKey();
  const now = new Date();
  const isCurrentMonth = y === now.getFullYear() && m === now.getMonth();

  let cells = t('dayLetters').map((l) => `<div class="cal-head">${l}</div>`).join('');
  for (let i = 0; i < offset; i++) cells += '<div class="cal-empty"></div>';
  for (let d = 1; d <= days; d++) {
    const day = dk(new Date(y, m, d));
    const lvl = dayLevel(day);
    const note = dayInfo(day)?.note;
    const planned = hasPlans(day);
    let label = String(d);
    if (lvl === 'excused') label += ` — ${t('excused')}`;
    else if (lvl !== 'future' && lvl !== 'none') { const s = dayStats(day); label += ` — ${Math.round((s.score / s.total) * 100)}%`; }
    cells += `<button class="cal-day lvl-${lvl} ${day === today ? 'today' : ''} ${day === ui.day ? 'selected' : ''} ${note ? 'has-note' : ''} ${planned ? 'has-plan' : ''}"
      data-action="open-day" data-day="${day}" aria-label="${esc(label)}">${d}</button>`;
  }

  $('#view-calendar').innerHTML = `
    <div class="view-head">
      <button class="icon-btn" data-action="prev-month" aria-label="‹">${ICON.left}</button>
      <div class="view-title">
        <div class="eyebrow">${y}${isCurrentMonth ? '' : ` · <button class="link" data-action="this-month">${t('thisMonth')}</button>`}</div>
        <h2>${monthName(m)}</h2>
      </div>
      <button class="icon-btn" data-action="next-month" aria-label="›">${ICON.right}</button>
    </div>
    <div class="card">
      <div class="cal-grid">${cells}</div>
      <div class="legend">
        <span><i class="lvl-l5"></i>100 %</span>
        <span><i class="lvl-l0"></i>${t('under100')}</span>
        <span><i class="lvl-excused"></i>${t('excused')}</span>
        <span><i class="lvl-plan"></i>${t('tasks')}</span>
      </div>
    </div>
    ${renderDayDetail(ui.day)}`;
}

/** Le jour a-t-il des tâches prévues ? */
const hasPlans = (day) => state.tasks.some((x) => occursOn(x, day));

/** Détail du jour sélectionné dans le calendrier (taux, tâches, séance, note). */
function renderDayDetail(day) {
  const st = dayStats(day);
  const info = dayInfo(day);
  let status;
  if (st.excused) status = `${t('excusedDay')}${info.raison ? ` · ${esc(info.raison)}` : ''}`;
  else if (day > todayKey()) status = st.total ? t('plannedGoals', st.total) : t('noGoals');
  else if (!st.total) status = t('noGoals');
  else status = `${Math.round((st.score / st.total) * 100)}% · ${t('dayCount', st.full, st.total)}`;
  const tasks = tasksOf(day);
  return `<div class="card day-detail">
    <div class="day-detail-head">
      <div>
        <div class="day-detail-date">${esc(formatLongDate(day))}</div>
        <div class="muted small tnum">${status}</div>
      </div>
    </div>
    ${tasks.length ? `<ul class="tasks compact detail-section">${tasks.map((x) => taskRow(x, true)).join('')}</ul>` : ''}
    <div class="day-detail-note ${info?.note ? '' : 'muted'}">${info?.note ? esc(info.note) : t('noNote')}</div>
  </div>`;
}

/* ---------- Écran 3 : Statistiques ---------- */
function renderStats() {
  const { y, m } = ui.month;
  const st = monthStats(y, m);
  const prevDate = new Date(y, m - 1, 1);
  const prev = monthStats(prevDate.getFullYear(), prevDate.getMonth());
  const s = streaks();
  const label = `${monthName(m)} ${y}`;
  const rateLabel = t('rateLabel', monthName(m).toLowerCase());

  // Taux du mois + comparaison au mois précédent
  let delta = `<span class="muted">${t('noPrev')}</span>`;
  if (st.rate != null && prev.rate != null) {
    const dlt = Math.round((st.rate - prev.rate) * 100);
    const sign = dlt > 0 ? '+' : dlt < 0 ? '−' : '±';
    delta = `<span class="delta ${dlt > 0 ? 'up' : dlt < 0 ? 'down' : ''}">${t('vsPrev', `${sign}${Math.abs(dlt)}`, monthName(prevDate.getMonth()).toLowerCase())}</span>`;
  }

  const main = st.rate == null
    ? `<div class="metric-empty muted">${st.elapsed || st.excused ? t('noData') : t('notStarted')}</div>`
    : `<div class="metric">
        <div class="metric-text">
          <div class="label">${esc(rateLabel)}</div>
          <div class="metric-val tnum">${Math.round(st.rate * 100)}<small>%</small></div>
          <div class="small">${delta}</div>
        </div>
        ${ring(st.rate * 100, 96, 6)}
      </div>
      <div class="kpis">
        <div><div class="label">${t('completedOf')}</div><div class="kpi tnum">${fmt(st.score, 0)} / ${fmt(st.possible, 0)}</div></div>
        <div><div class="label">${t('activeDays')}</div><div class="kpi tnum">${st.elapsed}</div></div>
        <div><div class="label">${t('excusedDays')}</div><div class="kpi tnum">${st.excused}</div></div>
      </div>`;

  // Taux par jour de la semaine (barres horizontales)
  const wd = t('dayShort').map((name, i) => {
    const w = st.weekday[i];
    const r = w.possible ? w.score / w.possible : null;
    return `<div class="wd-row">
      <span class="wd-name">${name}</span>
      <span class="wd-bar"><span style="width:${r == null ? 0 : Math.round(r * 100)}%"></span></span>
      <span class="wd-val tnum">${pctText(r)}</span>
    </div>`;
  }).join('');

  // Par objectif
  const goals = state.goals.filter((g) => st.perGoal.has(g.id)).sort((a, b) => {
    const ma = findMoment(a.moment_id)?.ordre ?? 99, mb = findMoment(b.moment_id)?.ordre ?? 99;
    return (a.archived_at ? 1 : 0) - (b.archived_at ? 1 : 0) || ma - mb || a.ordre - b.ordre;
  });
  const rows = goals.map((g) => {
    const p = st.perGoal.get(g.id);
    const r = p.possible > EPS ? p.score / p.possible : 0;
    const detail = isWeekly(g) ? t('sessionsOf', fmt(p.count), fmt(p.possible, 0)) : t('daysOf', p.full, p.days);
    return `<div class="goal-row ${g.archived_at ? 'archived' : ''}">
      ${ring(r * 100, 32, 3.5)}
      <div class="goal-row-text">
        <div class="goal-row-name">${esc(g.nom)}${g.archived_at ? ` <span class="badge">${t('archived')}</span>` : ''}</div>
        <div class="muted small tnum">${detail}</div>
      </div>
      <div class="goal-row-val tnum">${Math.round(r * 100)}%</div>
    </div>`;
  }).join('');

  // Totaux cumulés des objectifs chiffrés
  const numeric = state.goals.filter((g) => isNumber(g) && !g.archived_at);
  const totals = numeric.map((g) => `<div class="total-row">
      <div class="goal-row-name">${esc(g.nom)}</div>
      <div class="total-vals tnum">
        <span><span class="label">${t('thisMonthShort')}</span>${fmtAmount(st.monthTotals.get(g.id) || 0, g.unite)}</span>
        <span><span class="label">${t('total')}</span><strong>${fmtAmount(allTimeTotal(g), g.unite)}</strong></span>
      </div>
    </div>`).join('');

  $('#view-stats').innerHTML = `
    <!-- Le mois se change depuis le calendrier (mêmes flèches pour les deux). -->
    <div class="view-head">
      <span></span>
      <div class="view-title">
        <div class="eyebrow">${t('statsTitle')}</div>
        <h2>${label}</h2>
      </div>
      <span></span>
    </div>
    <div class="card">${main}</div>
    <div class="kpis two">
      <div class="card"><div class="label">${t('currentStreak')}</div><div class="kpi big tnum">${t('days', s.current)}</div></div>
      <div class="card"><div class="label">${t('bestStreak')}</div><div class="kpi big tnum">${t('days', s.best)}</div></div>
    </div>
    <p class="hint">${t('streakNote')}</p>
    <h3 class="section-title">${t('byWeekday')}</h3>
    <div class="card wd">${wd}</div>
    <h3 class="section-title">${t('perGoal')}</h3>
    <div class="card list">${rows || `<p class="muted small">${t('noData')}</p>`}</div>
    ${totals ? `<h3 class="section-title">${t('totals')}</h3><div class="card list">${totals}</div>` : ''}`;
}

/* ---------- Fenêtre : options d'un objectif ---------- */
function openGoalSheet(id) {
  ui.goalSheet = id;
  renderGoalSheet();
  $('#dlg-goal').showModal();
}

function freqOf(g) { return isWeekly(g) ? 'weekly' : g.jours_actifs ? 'days' : 'daily'; }

function renderGoalSheet() {
  const g = findGoal(ui.goalSheet);
  if (!g) { $('#dlg-goal').close(); return; }
  const freq = freqOf(g);
  const seg = (action, value, cur, labelKey) => `<button class="${value === cur ? 'on' : ''}" data-action="${action}" data-id="${g.id}" data-value="${value}">${t(labelKey)}</button>`;
  const options = sortedMoments().map((m) => `<option value="${m.id}" ${m.id === g.moment_id ? 'selected' : ''}>${esc(m.nom)}</option>`).join('');

  $('#goal-body').innerHTML = `
    <div class="sheet-head">
      <h2>${t('goal')}</h2>
      <button class="icon-btn" data-action="close-dialog" aria-label="${t('close')}">${ICON.close}</button>
    </div>
    <label class="field"><span class="label">${t('name')}</span>
      <input class="input" data-rename-goal="${g.id}" value="${esc(g.nom)}" enterkeyhint="done">
    </label>
    <label class="field"><span class="label">${t('moment')}</span>
      <select class="input" data-goal-moment="${g.id}">${options}</select>
    </label>

    <div class="field"><span class="label">${t('type')}</span>
      <div class="segmented">${seg('set-type', 'check', g.type, 'typeCheck')}${seg('set-type', 'number', g.type, 'typeNumber')}</div>
      ${g.type === 'number' ? `<div class="field-row">
        <label><span class="label">${t('target')}</span><input class="input tnum" type="number" inputmode="decimal" min="0" step="any" data-goal-cible="${g.id}" value="${g.cible ?? ''}" placeholder="60"></label>
        <label><span class="label">${t('unit')}</span><input class="input" data-goal-unite="${g.id}" value="${esc(g.unite || '')}" placeholder="${t('unitPlaceholder')}" maxlength="16"></label>
      </div>` : ''}
    </div>

    <div class="field"><span class="label">${t('frequency')}</span>
      <div class="segmented">${seg('set-freq', 'daily', freq, 'freqDaily')}${seg('set-freq', 'days', freq, 'freqDays')}${seg('set-freq', 'weekly', freq, 'freqWeekly')}</div>
      ${freq === 'days' ? `<div class="chips">${t('dayShort').map((d, i) => `<button class="chip ${g.jours_actifs.includes(i + 1) ? 'on' : ''}" data-action="days-toggle" data-id="${g.id}" data-day="${i + 1}">${d}</button>`).join('')}</div>` : ''}
      ${freq === 'weekly' ? `<div class="chips">${[1, 2, 3, 4, 5, 6, 7].map((n) => `<button class="chip tnum ${g.fois_semaine === n ? 'on' : ''}" data-action="set-times" data-id="${g.id}" data-value="${n}">${n}×</button>`).join('')}</div>` : ''}
    </div>

    ${freq !== 'weekly' ? `<div class="field"><span class="label">${t('allowRest')}</span>
      <div class="segmented">${seg('set-repos', 'no', g.repos ? 'yes' : 'no', 'no')}${seg('set-repos', 'yes', g.repos ? 'yes' : 'no', 'yes')}</div>
      <p class="muted small">${t('allowRestDesc')}</p>
    </div>` : ''}


    <div class="field"><span class="label">${t('startDate')}</span>
      <input class="input tnum start-date" type="date" data-goal-start="${g.id}" value="${tsToDk(g.created_at)}" max="${todayKey()}">
      <p class="muted small">${t('startDateDesc')}</p>
    </div>
    <div class="row-end">
      <button class="btn btn-danger" data-action="goal-delete" data-id="${g.id}">${ICON.trash}${t('delete')}</button>
      <button class="btn btn-primary" data-action="close-dialog">${t('ok')}</button>
    </div>`;
}

/** Active / désactive un jour de la semaine (aucun ou 7 jours = quotidien). */
function toggleGoalDay(id, d) {
  const g = findGoal(id);
  let days = g.jours_actifs ? [...g.jours_actifs] : [];
  days = days.includes(d) ? days.filter((x) => x !== d) : [...days, d].sort();
  updateGoal(id, { jours_actifs: days.length && days.length < 7 ? days : null, fois_semaine: null });
}

function setFrequency(id, freq) {
  const g = findGoal(id);
  if (freq === 'daily') updateGoal(id, { jours_actifs: null, fois_semaine: null });
  else if (freq === 'days') updateGoal(id, { jours_actifs: g.jours_actifs || [1, 2, 3, 4, 5], fois_semaine: null });
  else updateGoal(id, { jours_actifs: null, fois_semaine: g.fois_semaine || 3 });
}

function setType(id, type) {
  const g = findGoal(id);
  if (type === 'number') updateGoal(id, { type, cible: g.cible || 1 });
  else updateGoal(id, { type: 'check' });
}

/* ---------- Bouton « Excuser le jour » ----------
   Pas d'excuse possible : le bouton affiche seulement « No excuse. Get back to work. ».
   Un toucher n'importe où (ou Échap) ferme le message. Les jours déjà excusés
   auparavant peuvent toujours être « désexcusés » (bouton Annuler l'excuse). */
function openExcuse() {
  const dlg = $('#dlg-day');
  $('#day-body').innerHTML = '<p class="npng" data-action="close-dialog">No excuse.<br>Get back to work.</p>';
  dlg.classList.add('npng-dialog');
  dlg.showModal();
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
    account = SUPABASE_URL.includes('COLLE_ICI')
      ? `<p class="small">${t('syncNotConfigured')}</p>`
      : `<p class="muted small"><span class="sync-dot inline offline"></span> ${t('stNoClient')}</p>`;
  } else if (session) {
    account = `<p class="small">${t('signedInAs')} <strong>${esc(session.user.email)}</strong></p>
      <p class="muted small"><span class="sync-dot inline ${syncStatus.kind}"></span> ${esc(syncLabel())}
      ${state.meta.lastSync ? `<br>${t('lastSync')} : ${new Date(state.meta.lastSync).toLocaleString(t('locale'))}` : ''}
      ${pending ? `<br>${t('pending', pending)}` : ''}</p>
      <div class="row">
        <button class="btn" data-action="sync-now">${t('syncNow')}</button>
        <button class="btn btn-ghost" data-action="logout">${t('logout')}</button>
      </div>`;
  } else {
    account = renderLogin();
  }
  if (session) account += renderPasswordSetting();

  const welcome = !state.meta.welcomeDone && !session && syncEnabled();
  $('#settings-body').innerHTML = `
    <div class="sheet-head">
      <h2>${welcome ? t('welcome') : t('settings')}</h2>
      <button class="icon-btn" data-action="close-dialog" aria-label="${t('close')}">${ICON.close}</button>
    </div>
    <h3 class="section-title">${t('accountSync')}</h3>
    ${account}
    <h3 class="section-title">${t('theme')}</h3>
    <div class="segmented" role="group" aria-label="${t('theme')}">
      ${['light', 'dark', 'system'].map((v) => `<button data-action="theme" data-value="${v}" class="${THEME === v ? 'on' : ''}">${t('theme' + capitalize(v))}</button>`).join('')}
    </div>
    <h3 class="section-title">${t('accentColor')}</h3>
    <div class="accent-picker" role="group" aria-label="${t('accentColor')}">
      ${ACCENTS.map((v) => `<button data-action="accent" data-value="${v}" class="accent-opt ${ACCENT === v ? 'on' : ''}" aria-pressed="${ACCENT === v}">
        <span class="swatch sw-${v}"></span>${t('accent_' + v)}</button>`).join('')}
    </div>
    <h3 class="section-title">${t('language')}</h3>
    <div class="segmented" role="group" aria-label="${t('language')}">
      <button data-action="lang" data-lang="en" class="${LANG === 'en' ? 'on' : ''}">English</button>
      <button data-action="lang" data-lang="fr" class="${LANG === 'fr' ? 'on' : ''}">Français</button>
    </div>
    ${welcome ? `<button class="btn btn-ghost full" data-action="continue-local">${t('continueWithout')}</button>` : `
    <h3 class="section-title">${t('backup')}</h3>
    <p class="muted small">${t('backupDesc')}</p>
    <button class="btn" data-action="export">${t('export')}</button>
    <p class="muted small about tnum">${t('appName')} · ${t('version')} ${APP_VERSION}</p>`}`;
}

/* ---------- Connexion : lien par email ou mot de passe ----------
   Les messages (attente, erreurs) s'affichent DANS la fenêtre de connexion. */
const loginMsg = (key, kind = 'error', extra = '') => { loginStep.msg = { key, kind, extra }; renderSettings(); };

function renderLogin() {
  const mode = loginStep.mode || 'link';
  const msg = loginStep.msg
    ? `<p class="login-msg ${loginStep.msg.kind}" role="status">${t(loginStep.msg.key)}${loginStep.msg.extra ? ` <span class="muted">(${esc(loginStep.msg.extra)})</span>` : ''}</p>` : '';
  const tabs = `<div class="segmented login-tabs" role="group">
      <button data-action="login-mode" data-value="link" class="${mode === 'link' ? 'on' : ''}">${t('loginWithLink')}</button>
      <button data-action="login-mode" data-value="password" class="${mode === 'password' ? 'on' : ''}">${t('loginWithPassword')}</button>
    </div>`;
  const busy = loginStep.busy ? 'disabled' : '';
  if (mode === 'password') {
    return `${tabs}<p class="small muted">${t('passwordIntro')}</p>
      <form data-form="login-password" class="login-form">
        <input class="input" name="email" type="email" autocomplete="username" placeholder="you@example.com" value="${esc(loginStep.email || '')}" required>
        <input class="input" name="password" type="password" autocomplete="current-password" placeholder="${t('password')}" required minlength="6">
        <button class="btn btn-primary" ${busy}>${loginStep.busy ? t('verifying') : t('signIn')}</button>
      </form>${msg}`;
  }
  if (loginStep.stage === 'sent') {
    return `${tabs}<p class="small">${t('emailSent')} <strong>${esc(loginStep.email)}</strong>.</p>
      <p class="small muted">${t('loginAndroid')}</p>
      <p class="small muted">${t('loginIphone')}</p>
      <form data-form="otp" class="row">
        <input class="input" name="code" autocomplete="one-time-code" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="${t('pastePlaceholder')}" required>
        <button class="btn btn-primary" ${busy}>${loginStep.busy ? t('verifying') : t('validate')}</button>
      </form>${msg}
      <button class="link" data-action="login-restart">${t('changeEmail')}</button>`;
  }
  return `${tabs}<p class="small muted">${t('loginIntro')}</p>
    <form data-form="login" class="row">
      <input class="input" name="email" type="email" autocomplete="email" placeholder="you@example.com" value="${esc(loginStep.email || '')}" required>
      <button class="btn btn-primary" ${busy}>${loginStep.busy ? t('verifying') : t('sendLink')}</button>
    </form>${msg}`;
}

/** Réglages (connecté) : définir un mot de passe pour se connecter sans email sur un autre appareil. */
function renderPasswordSetting() {
  const m = loginStep.pwMsg;
  return `<h3 class="section-title">${t('password')}</h3>
    <p class="small muted">${t('setPasswordDesc')}</p>
    <form data-form="set-password" class="row">
      <input class="input" name="password" type="password" autocomplete="new-password" placeholder="${t('newPassword')}" required>
      <button class="btn">${t('savePassword')}</button>
    </form>
    ${m ? `<p class="login-msg ${m.kind}" role="status">${t(m.key)}${m.extra ? ` <span class="muted">(${esc(m.extra)})</span>` : ''}</p>` : ''}`;
}

async function sendMagicLink(email) {
  loginStep = { ...loginStep, email, busy: true, msg: null };
  renderSettings();
  const redirect = location.origin + location.pathname;
  const { error } = await sb.auth.signInWithOtp({ email, options: { emailRedirectTo: redirect } });
  loginStep.busy = false;
  if (error) { loginMsg('loginError', 'error', error.message); return; }
  loginStep = { stage: 'sent', email, mode: 'link' };
  renderSettings();
}

async function signInWithPassword(email, password) {
  loginStep = { ...loginStep, email, busy: true, msg: null };
  renderSettings();
  const { error } = await sb.auth.signInWithPassword({ email, password });
  loginStep.busy = false;
  if (error) { loginMsg(/invalid/i.test(error.message) ? 'wrongPassword' : 'loginError', 'error', /invalid/i.test(error.message) ? '' : error.message); return; }
  loginStep = { stage: 'idle' };
  $('#dlg-settings').close();
}

async function setPassword(password) {
  if (password.length < 6) { loginStep.pwMsg = { key: 'passwordTooShort', kind: 'error' }; renderSettings(); return; }
  const { error } = await sb.auth.updateUser({ password });
  loginStep.pwMsg = error ? { key: 'loginError', kind: 'error', extra: error.message } : { key: 'passwordSaved', kind: 'ok' };
  renderSettings();
}

/**
 * Retrouve le jeton dans un lien collé, même transformé par la messagerie
 * (lien de redirection contenant le vrai lien dans « url », « u » ou « q »).
 */
function extractLinkToken(value) {
  let url = null;
  try { url = new URL(value); } catch (e) { return null; }
  for (let depth = 0; depth < 3 && url; depth++) {
    const p = url.searchParams;
    const token = p.get('token') || p.get('token_hash');
    if (token) return { token, type: p.get('type') };
    // Lien déjà ouvert : session directement dans l'adresse (#access_token=…)
    const h = new URLSearchParams(url.hash.replace(/^#/, ''));
    if (h.get('access_token') && h.get('refresh_token')) return { access_token: h.get('access_token'), refresh_token: h.get('refresh_token') };
    const inner = p.get('url') || p.get('u') || p.get('q') || p.get('redirect') || p.get('target');
    try { url = inner ? new URL(inner) : null; } catch (e) { url = null; }
  }
  return null;
}

/**
 * Connexion sans ouvrir le lien dans le navigateur : code à 6 chiffres, ou
 * lien de l'email collé tel quel (on en extrait le jeton). Indispensable
 * sur iPhone, où l'app installée ne partage pas la session de Safari.
 */
async function verifyCode(input) {
  const value = input.trim().replace(/\s+/g, '');
  loginStep.busy = true; loginStep.msg = { key: 'verifying', kind: 'info' };
  renderSettings();
  let error = null;
  if (/^\d{6,10}$/.test(value)) {
    ({ error } = await sb.auth.verifyOtp({ email: loginStep.email, token: value, type: 'email' }));
  } else {
    const found = extractLinkToken(value);
    if (!found) { loginStep.busy = false; loginMsg('pasteFullLink'); return; }
    if (found.access_token) {
      ({ error } = await sb.auth.setSession({ access_token: found.access_token, refresh_token: found.refresh_token }));
    } else {
      const types = [...new Set([found.type === 'signup' ? 'signup' : 'magiclink', 'email', 'signup'])];
      for (const type of types) {
        ({ error } = await sb.auth.verifyOtp({ token_hash: found.token, type }));
        if (!error) break;
      }
    }
  }
  loginStep.busy = false;
  if (error) {
    // Lien déjà utilisé (un simple toucher dans Mail suffit) ou expiré.
    loginMsg(/expired|invalid|not found|used/i.test(error.message || '') ? 'linkUsed' : 'loginError', 'error', /expired|invalid|not found|used/i.test(error.message || '') ? '' : error.message);
    return;
  }
  loginStep = { stage: 'idle' };
  $('#dlg-settings').close();
}

/* =====================================================================
   8b. PLANIFICATION (tâches ponctuelles) et BILAN DE LA SEMAINE
   Les tâches ont leur propre statut (fait / pas fait) et ne comptent
   jamais dans le taux de réalisation des objectifs.
   ===================================================================== */
/**
 * Tâches récurrentes : repetition = 'daily' (chaque jour), 'weekdays' (lun–ven)
 * ou 'weekly' (chaque semaine, même jour que la date de départ). Chaque
 * occurrence est cochée séparément (dates_faites) et peut être supprimée seule
 * (dates_sautees).
 */
const REPEATS = ['daily', 'weekdays', 'weekly'];
function occursOn(x, day) {
  if (!x.repetition) return x.date === day;
  if (day < x.date || (x.dates_sautees || []).includes(day)) return false;
  if (x.repetition === 'daily') return true;
  if (x.repetition === 'weekdays') return isoWeekday(day) <= 5;
  if (x.repetition === 'weekly') return isoWeekday(day) === isoWeekday(x.date);
  return false;
}

/** Tâches d'un jour (occurrences des tâches récurrentes comprises), triées par heure. */
const tasksOf = (day) => state.tasks.filter((x) => occursOn(x, day))
  .map((x) => (x.repetition ? { ...x, done: (x.dates_faites || []).includes(day), _day: day } : x))
  .sort((a, b) => (a.heure || '99:99').localeCompare(b.heure || '99:99') || a.ordre - b.ordre || (a.created_at || '').localeCompare(b.created_at || ''));

function addTask(day, titre, heure, fin, repetition) {
  titre = titre.trim();
  if (!titre) return;
  heure = heure || null;
  fin = heure && fin && fin > heure ? fin : null; // fin facultative, après le début
  const x = {
    id: uuid(), date: day, titre, heure, heure_fin: fin, done: false, ordre: tasksOf(day).length, created_at: new Date().toISOString(),
    repetition: REPEATS.includes(repetition) ? repetition : null, dates_faites: [], dates_sautees: [],
  };
  state.tasks.push(x);
  queue('tasks', 'upsert', x);
  commit();
}

function toggleTask(id, day) {
  const x = state.tasks.find((k) => k.id === id);
  if (!x) return;
  if (x.repetition) {
    const set = new Set(x.dates_faites || []);
    if (set.has(day)) set.delete(day); else set.add(day);
    x.dates_faites = [...set].sort();
  } else x.done = !x.done;
  queue('tasks', 'upsert', x);
  commit();
}

async function deleteTask(id, day) {
  const x = state.tasks.find((k) => k.id === id);
  if (!x) return;
  if (x.repetition) {
    // Tâche récurrente : ce jour seulement, ou toute la série ?
    const choice = await askChoice(t('deleteRecurring', x.titre), [
      { value: 'one', label: t('deleteThisDay') }, { value: 'all', label: t('deleteSeries'), danger: true }]);
    if (choice === 'one') {
      x.dates_sautees = [...new Set([...(x.dates_sautees || []), day])].sort();
      queue('tasks', 'upsert', x);
      commit();
      return;
    }
    if (choice !== 'all') return;
  }
  state.tasks = state.tasks.filter((k) => k.id !== id);
  queue('tasks', 'delete', { id });
  commit();
}

/** Fenêtre de choix multiple (ex. supprimer une occurrence ou toute la série). */
function askChoice(message, choices) {
  let dlg = $('#dlg-choice');
  if (!dlg) {
    dlg = document.createElement('dialog');
    dlg.id = 'dlg-choice'; dlg.className = 'sheet sheet-small';
    document.body.appendChild(dlg);
    dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(''); });
  }
  dlg.innerHTML = `<form method="dialog" class="sheet-inner"><p style="white-space:pre-line">${esc(message)}</p>
    <div class="choice-list">${choices.map((c) => `<button value="${c.value}" class="btn ${c.danger ? 'btn-danger' : ''}">${esc(c.label)}</button>`).join('')}
    <button value="" class="btn btn-ghost">${t('cancel')}</button></div></form>`;
  dlg.returnValue = '';
  dlg.showModal();
  return new Promise((resolve) => dlg.addEventListener('close', () => resolve(dlg.returnValue), { once: true }));
}

/** Une ligne de tâche (case + heure + titre + suppression). */
function taskRow(x, compact = false) {
  const day = x._day || x.date;
  return `<li class="task ${x.done ? 'done' : ''}">
    <button class="task-check" data-action="task-toggle" data-id="${x.id}" data-day="${day}" role="checkbox" aria-checked="${x.done}">
      <span class="box">${ICON.check}</span>
      ${x.heure ? `<span class="task-time tnum">${esc(x.heure)}${x.heure_fin ? `–${esc(x.heure_fin)}` : ''}</span>` : ''}
      <span class="task-title">${esc(x.titre)}</span>
      ${x.repetition ? `<span class="task-repeat" title="${t('repeat_' + x.repetition)}">${ICON.repeat}</span>` : ''}
    </button>
    ${compact ? '' : `<button class="icon-btn sm row-action" data-action="task-delete" data-id="${x.id}" data-day="${day}" aria-label="${t('deleteTask')}">${ICON.close}</button>`}
  </li>`;
}

function renderTasksBlock(day) {
  const list = tasksOf(day);
  const done = list.filter((x) => x.done).length;
  return `<section class="block">
    <div class="block-head"><span class="label">${t('tasks')}</span>${list.length ? `<span class="muted small tnum">${t('tasksDone', done, list.length)}</span>` : ''}</div>
    ${list.length ? `<ul class="tasks">${list.map((x) => taskRow(x)).join('')}</ul>
    <div class="block-head task-add-head"><span class="label">${t('addTaskTitle')}</span></div>` : ''}
    <form class="task-form" data-form="add-task" data-day="${day}">
      <input class="input" name="titre" placeholder="${t('taskPlaceholder')}" maxlength="120" autocomplete="off" enterkeyhint="done">
      <label class="tf-start"><span class="label">${t('startTime')}</span><input class="input time" name="heure" type="time"></label>
      <label class="tf-end"><span class="label">${t('endTime')}</span><input class="input time" name="fin" type="time"></label>
      <button class="btn tf-add">${t('addTask')}</button>
      <label class="task-repeat-field tf-rep"><span class="label">${t('repeat')}</span>
        <select class="input" name="rep">
          <option value="">${t('repeat_none')}</option>
          <option value="daily">${t('repeat_daily')}</option>
          <option value="weekdays">${t('repeat_weekdays')}</option>
          <option value="weekly">${t('repeat_weeklyOn', t('dayShort')[isoWeekday(day) - 1].toLowerCase())}</option>
        </select>
      </label>
    </form>
  </section>`;
}

/* ---------- Agenda de la journée ---------- */
const AG_HOUR = 44; // hauteur d'une heure (px) ; l'agenda défile dans son cadre
const toMin = (hhmm) => { const [h, m] = hhmm.split(':').map(Number); return h * 60 + (m || 0); };
const fromMin = (m) => `${pad(Math.floor(m / 60) % 24)}:${pad(m % 60)}`;

/**
 * Frise horaire du jour : chaque tâche avec une heure est placée à son moment
 * (hauteur = durée si une heure de fin est indiquée). Les événements qui se
 * chevauchent sont mis côte à côte. Toucher une heure prépare l'ajout.
 */
function renderAgenda(day) {
  const timed = tasksOf(day).filter((x) => x.heure).map((x) => {
    const start = toMin(x.heure);
    const end = x.heure_fin ? Math.max(toMin(x.heure_fin), start + 15) : start + 30;
    return { x, start, end, open: !x.heure_fin };
  }).sort((a, b) => a.start - b.start || b.end - a.end);

  // Plage affichée : 5 h – minuit (plus tôt seulement si un événement commence avant 5 h).
  let startH = 5, endH = 24;
  for (const e of timed) { startH = Math.min(startH, Math.floor(e.start / 60)); endH = Math.max(endH, Math.ceil(e.end / 60)); }
  endH = Math.min(24, Math.max(endH, startH + 1));
  const top = (m) => ((m - startH * 60) / 60) * AG_HOUR;

  // Placement en colonnes des événements qui se chevauchent.
  const cols = []; let cluster = []; let clusterEnd = -1;
  const flush = () => { const n = Math.max(...cluster.map((e) => e.col)) + 1; cluster.forEach((e) => { e.cols = n; }); cluster = []; };
  for (const e of timed) {
    if (cluster.length && e.start >= clusterEnd) { flush(); cols.length = 0; }
    let c = cols.findIndex((endM) => endM <= e.start);
    if (c === -1) { c = cols.length; cols.push(e.end); } else cols[c] = e.end;
    e.col = c; cluster.push(e); clusterEnd = Math.max(clusterEnd, e.end);
  }
  if (cluster.length) flush();

  let html = '';
  for (let h = startH; h < endH; h++) {
    html += `<button class="ag-hour" data-action="ag-slot" data-time="${fromMin(h * 60)}" style="top:${top(h * 60)}px;height:${AG_HOUR}px" aria-label="${t('addAt', fromMin(h * 60))}">
      <span class="ag-label tnum">${fromMin(h * 60)}</span></button>`;
  }
  // Repère de fin (minuit)
  html += `<div class="ag-line" style="top:${top(endH * 60)}px"></div><span class="ag-label ag-end tnum" style="top:${top(endH * 60) - 8}px">${fromMin(endH * 60)}</span>`;
  for (const e of timed) {
    const h = Math.max(top(e.end) - top(e.start), 22);
    const range = `${e.x.heure}${e.x.heure_fin ? `–${e.x.heure_fin}` : ''}`;
    const runningHere = state.meta.timer && state.meta.timer.taskId === e.x.id && state.meta.timer.day === day;
    html += `<button class="ag-event ${e.x.done ? 'done' : ''} ${h < 34 ? 'short' : ''} ${runningHere ? 'running' : ''}" data-action="task-open" data-id="${e.x.id}" data-day="${day}"
      style="top:${top(e.start) + 1}px;height:${h - 2}px;--col:${e.col};--cols:${e.cols}" title="${esc(range)} · ${esc(e.x.titre)}" aria-pressed="${e.x.done}">
      <span class="ag-time tnum">${esc(range)}</span><span class="ag-title">${esc(e.x.titre)}</span>${runningHere ? `<span class="ag-timer timer-elapsed tnum" data-start="${state.meta.timer.start}">${fmtClock(Date.now() - state.meta.timer.start)}</span>` : ''}</button>`;
  }
  // Ligne de l'heure actuelle
  if (day === todayKey()) {
    const now = new Date(); const m = now.getHours() * 60 + now.getMinutes();
    if (m >= startH * 60 && m <= endH * 60) html += `<div class="ag-now" style="top:${top(m)}px"></div>`;
  }
  const focusM = timed.length ? timed[0].start : (day === todayKey() ? new Date().getHours() * 60 : 8 * 60);
  return `<section class="block">
    <div class="block-head"><span class="label">${t('agenda')}</span>${timed.length ? '' : `<span class="muted small">${t('agendaHint')}</span>`}</div>
    <div class="agenda-scroll" data-focus="${Math.max(0, top(focusM) - AG_HOUR)}">
      <div class="agenda" style="height:${(endH - startH) * AG_HOUR}px">${html}</div>
    </div>
  </section>`;
}

/** Fait défiler l'agenda jusqu'au premier événement (ou l'heure actuelle). */
function focusAgenda() {
  const el = $('#view-today .agenda-scroll');
  if (el) el.scrollTop = Number(el.dataset.focus) || 0;
}

/** Numéro de semaine ISO 8601. */
function isoWeek(day) {
  const d = parseDk(day);
  d.setDate(d.getDate() + 3 - ((d.getDay() + 6) % 7));
  const w1 = new Date(d.getFullYear(), 0, 4);
  return 1 + Math.round(((d - w1) / 86400000 - 3 + ((w1.getDay() + 6) % 7)) / 7);
}

/* ---------- Vue Semaine : bilan hebdomadaire ---------- */

/** Couleur d'un taux 0–1 (comme le calendrier : accent à 100 %, neutre sinon). */
function rateLevel(r) {
  if (r == null) return 'none';
  return r >= 1 - EPS ? 'l5' : 'l0'; // couleur seulement à 100 %
}

/**
 * Statistiques d'une semaine (lundi → dimanche), jours écoulés seulement,
 * jours excusés exclus. Mêmes règles que les stats du mois :
 *  - objectifs quotidiens / jours précis : 1 possibilité par jour prévu ;
 *  - objectifs « X fois par semaine » : cible = X × jours éligibles / 7.
 */
function weekStats(start, until = todayKey()) {
  const today = until; // jours après « until » traités comme à venir
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i));
  let score = 0, possible = 0, active = 0, excused = 0, perfect = 0;
  const perDay = days.map((day) => {
    if (day > today) return { day, future: true };
    const st = dayStats(day);
    const exists = state.goals.some((g) => goalExists(g, day));
    if (st.excused) { if (exists) excused++; return { day, excused: true }; }
    if (exists) active++;
    if (st.total) {
      score += st.score; possible += st.total;
      if (st.score >= st.total - EPS) perfect++;
    }
    return { day, rate: st.total ? st.score / st.total : null, ...st };
  });

  // Objectifs présents au moins un jour de la semaine (hors objectifs supprimés).
  const goals = state.goals.filter((g) => days.some((d) => goalExists(g, d)))
    .sort((a, b) => (a.archived_at ? 1 : 0) - (b.archived_at ? 1 : 0)
      || (findMoment(a.moment_id)?.ordre ?? 99) - (findMoment(b.moment_id)?.ordre ?? 99) || a.ordre - b.ordre);
  const perGoal = goals.map((g) => {
    let gs = 0, gp = 0, eligible = 0, doneCount = 0, total = 0, plannedDays = 0;
    const cells = days.map((day) => {
      const exists = goalExists(g, day);
      const scheduled = exists && (isWeekly(g) || scheduledWeekday(g, day));
      if (scheduled && !isExcused(day)) plannedDays++;
      if (!scheduled) return 'off';
      if (isExcused(day)) return 'excused';
      if (isRest(g, day)) { plannedDays--; return 'rest'; }
      if (day > today) return 'future';
      const f = fracOf(g, day);
      if (isNumber(g)) total += valueOf(g, day);
      if (isWeekly(g)) { eligible++; doneCount += f; return f >= 1 - EPS ? 'done' : f > EPS ? 'partial' : 'open'; }
      gs += f; gp++;
      return f >= 1 - EPS ? 'done' : f > EPS ? 'partial' : 'missed';
    });
    if (isWeekly(g)) {
      const target = g.fois_semaine * (eligible / 7);
      gs = Math.min(doneCount, target); gp = target;
      score += gs; possible += target;
    }
    // Cible chiffrée de la semaine : cible × jours prévus (ou × X pour un hebdomadaire).
    const weekTarget = isNumber(g) ? g.cible * (isWeekly(g) ? g.fois_semaine : plannedDays) : null;
    // Ligne d'un hebdomadaire : avancement réel sur la semaine (1 fois sur 3 → 33 %).
    const rate = isWeekly(g) ? Math.min(1, doneCount / g.fois_semaine) : gp > EPS ? gs / gp : null;
    return { g, cells, rate, doneCount, total, weekTarget };
  });

  return { days: perDay, score, possible, rate: possible > EPS ? score / possible : null, active, excused, perfect, perGoal };
}

/** Durée lisible : « 4 h 30 » pour des minutes, sinon valeur + unité. */
const fmtWeekAmount = (v, unit) => fmtAmount(v, unit);

/** Mini graphique (SVG fait main) : taux des 8 dernières semaines, couleurs du calendrier. */
function trendChart(weeks) {
  const W = 320, H = 124, L = 36, R = 6, T = 10, B = 20;
  const slot = (W - L - R) / weeks.length;
  const bw = Math.min(22, slot * 0.58);
  const sy = (v) => T + (H - T - B) * (1 - v);
  let g = [0, 0.5, 1].map((v) => `<line class="tr-grid" x1="${L}" x2="${W - R}" y1="${sy(v)}" y2="${sy(v)}"/><text class="tr-label" x="${L - 6}" y="${sy(v) + 3}" text-anchor="end">${v * 100}%</text>`).join('');
  weeks.forEach((w, i) => {
    const x = L + slot * i + (slot - bw) / 2;
    if (w.rate != null) {
      const y = sy(w.rate);
      g += `<rect class="tr-bar lvl-${rateLevel(w.rate)} ${w.current ? 'current' : ''}" x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(1.5, sy(0) - y).toFixed(1)}" rx="2"><title>${esc(w.title)} · ${Math.round(w.rate * 100)}%</title></rect>`;
    } else {
      g += `<rect class="tr-bar empty" x="${x.toFixed(1)}" y="${sy(0) - 1.5}" width="${bw.toFixed(1)}" height="1.5"/>`;
    }
    g += `<text class="tr-label ${w.current ? 'strong' : ''}" x="${(x + bw / 2).toFixed(1)}" y="${H - 5}" text-anchor="middle">${esc(w.label)}</text>`;
  });
  return `<svg class="trend" viewBox="0 0 ${W} ${H}" role="img" aria-label="${t('trend8')}">${g}</svg>`;
}

/** Section « À venir » : tâches des jours restants de la semaine, ajout rapide. */
function renderUpcoming(start, onlyFuture) {
  const today = todayKey();
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i)).filter((d) => !onlyFuture || d >= today);
  if (!days.length) return '';
  const rows = days.map((day) => {
    const tasks = tasksOf(day);
    const dow = capitalize(parseDk(day).toLocaleDateString(t('locale'), { weekday: 'short', day: 'numeric' }));
    return `<div class="up-day ${day === today ? 'today' : ''}">
      <button class="up-date" data-action="go-day" data-day="${day}">${esc(dow)}</button>
      <div class="up-body">
        ${tasks.length ? `<ul class="tasks compact">${tasks.map((x) => taskRow(x)).join('')}</ul>` : ''}
        ${ui.addingTaskDay === day
          ? `<form class="up-form" data-form="add-task" data-day="${day}">
              <input class="input" name="titre" placeholder="${t('taskPlaceholder')}" maxlength="120" autocomplete="off" enterkeyhint="done">
              <input class="input time" name="heure" type="time" aria-label="${t('time')}">
              <button class="btn btn-sm">${t('addTask')}</button>
            </form>`
          : `<button class="add-btn sm" data-action="wk-add-task" data-day="${day}">${ICON.plus}${t('addTaskShort')}</button>`}
      </div>
    </div>`;
  }).join('');
  return `<h3 class="section-title">${onlyFuture ? t('upcomingWeek') : t('weekPlanning')}</h3>
    <div class="card list upcoming">${rows}</div>`;
}

function renderWeek() {
  const start = weekStart(ui.day);
  const end = addDays(start, 6);
  const today = todayKey();
  const curStart = weekStart(today);
  const fmtShort = (s) => parseDk(s).toLocaleDateString(t('locale'), { day: 'numeric', month: 'short' });
  const isCurrent = start === curStart;
  const futureWeek = start > today;

  const head = `
    <div class="view-head">
      <button class="icon-btn" data-action="prev-week" aria-label="‹">${ICON.left}</button>
      <div class="view-title">
        <div class="eyebrow">${t('weekNo', isoWeek(start))}${isCurrent ? '' : ` · <button class="link" data-action="this-week">${t('currentWeek')}</button>`}</div>
        <h2>${fmtShort(start)} – ${fmtShort(end)}</h2>
      </div>
      <button class="icon-btn" data-action="next-week" aria-label="›">${ICON.right}</button>
    </div>`;

  // Semaine future : seulement la planification.
  if (futureWeek) {
    $('#view-week').innerHTML = `${head}<div class="wk-report single"><div class="wk-b">${renderUpcoming(start, false)}</div></div>`;
    focusTaskForm();
    return;
  }

  const ws = weekStats(start);
  // Semaine en cours : comparaison avec les MÊMES jours de la semaine précédente.
  const partial = start === curStart;
  const prev = partial ? weekStats(addDays(start, -7), addDays(today, -7)) : weekStats(addDays(start, -7));
  const s = streaks();

  // En-tête : taux + comparaison + chiffres clés
  let delta = `<span class="muted">${t('noPrevWeek')}</span>`;
  if (ws.rate != null && prev.rate != null) {
    const dlt = Math.round((ws.rate - prev.rate) * 100);
    const sign = dlt > 0 ? '+' : dlt < 0 ? '−' : '±';
    delta = `<span class="delta ${dlt > 0 ? 'up' : dlt < 0 ? 'down' : ''}">${t(partial ? 'vsPrevWeekPartial' : 'vsPrevWeek', `${sign}${Math.abs(dlt)}`)}</span>`;
  }
  const summary = `<div class="card">
    ${ws.rate == null ? `<div class="metric-empty muted">${t('noData')}</div>` : `
    <div class="metric">
      <div class="metric-text">
        <div class="label">${t('weekRateLabel', isoWeek(start))}</div>
        <div class="metric-val tnum">${Math.round(ws.rate * 100)}<small>%</small></div>
        <div class="small">${delta}</div>
      </div>
      ${ring(ws.rate * 100, 96, 6)}
    </div>`}
    <div class="kpis four">
      <div><div class="label">${t('perfectDays')}</div><div class="kpi tnum">${ws.perfect}</div></div>
      <div><div class="label">${t('activeDays')}</div><div class="kpi tnum">${ws.active}</div></div>
      <div><div class="label">${t('excusedDays')}</div><div class="kpi tnum">${ws.excused}</div></div>
      <div><div class="label">${t('currentStreak')}</div><div class="kpi tnum">${t('days', s.current)}</div></div>
    </div>
  </div>`;

  // Les 7 jours en un coup d'œil
  const dayCols = ws.days.map((d, i) => {
    const lvl = d.future ? 'future' : d.excused ? 'excused' : d.rate == null ? 'none' : rateLevel(d.rate);
    const pct = d.future ? '' : d.excused ? t('excusedShort') : d.rate == null ? '—' : `${Math.round(d.rate * 100)}%`;
    const h = d.rate == null || d.future || d.excused ? 100 : Math.max(4, Math.round(d.rate * 100));
    const label = `${formatLongDate(d.day)} — ${pct || t('future')}`;
    return `<button class="wd-col ${d.day === today ? 'today' : ''}" data-action="go-day" data-day="${d.day}" aria-label="${esc(label)}">
      <span class="wd-col-track"><span class="wd-col-fill lvl-${lvl}" style="height:${h}%"></span></span>
      <span class="wd-col-pct tnum">${pct}</span>
      <span class="wd-col-day">${t('dayShort')[i]} <span class="tnum">${parseDk(d.day).getDate()}</span></span>
    </button>`;
  }).join('');

  // Par objectif
  const cellTitle = { rest: t('restDay'), done: t('stDone'), partial: t('stPartial'), missed: t('stMissed'), excused: t('excused'), off: t('stOff'), future: t('future'), open: t('stOpen') };
  // Objectifs archivés (supprimés) masqués de la liste ; ils comptent toujours dans le taux de la semaine.
  const goalRows = ws.perGoal.filter(({ g }) => !g.archived_at).map(({ g, cells, rate, doneCount, total, weekTarget }) => {
    const extras = [];
    if (isWeekly(g)) extras.push(`<span class="tnum">${fmt(doneCount)}/${g.fois_semaine}</span>`);
    if (isNumber(g)) extras.push(`<span class="tnum">${fmtWeekAmount(total, g.unite)} / ${fmtWeekAmount(weekTarget, g.unite)}</span>`);
    return `<div class="wg-row ${g.archived_at ? 'archived' : ''}">
      <div class="wg-name">${esc(g.nom)}${g.archived_at ? ` <span class="badge">${t('archived')}</span>` : ''}
        ${extras.length ? `<div class="muted small">${extras.join(' · ')}</div>` : ''}</div>
      <div class="wg-cells">${cells.map((c, i) => `<span class="wg-cell c-${c}" title="${t('dayShort')[i]} · ${cellTitle[c]}"></span>`).join('')}</div>
      <div class="wg-rate tnum">${rate == null ? '—' : `${Math.round(rate * 100)}%`}</div>
    </div>`;
  }).join('');

  // Tendance : 8 dernières semaines (jusqu'à la semaine affichée)
  const weeks = [];
  for (let i = 7; i >= 0; i--) {
    const st = addDays(start, -7 * i);
    weeks.push({ rate: weekStats(st).rate, label: `${t('weekShort')}${isoWeek(st)}`, title: t('weekNo', isoWeek(st)), current: i === 0 });
  }

  $('#view-week').innerHTML = `${head}
    <div class="wk-report">
      <div class="wk-a">
        ${summary}
        <h3 class="section-title">${t('weekAtGlance')}</h3>
        <div class="card"><div class="wd-cols">${dayCols}</div></div>
        <h3 class="section-title">${t('trend8')}</h3>
        <div class="card">${trendChart(weeks)}</div>
      </div>
      <div class="wk-b">
        <h3 class="section-title first">${t('perGoal')}</h3>
        <div class="card list">
          ${goalRows ? `<div class="wg-row head"><span></span><div class="wg-cells">${t('dayLetters').map((l) => `<span class="wg-head">${l}</span>`).join('')}</div><span class="wg-rate label">${t('weekShortRate')}</span></div>${goalRows}` : `<p class="muted small">${t('noData')}</p>`}
        </div>
        <div class="wg-legend">
          <span><i class="wg-cell c-done"></i>${t('stDone')}</span>
          <span><i class="wg-cell c-missed"></i>${t('stNotDone')}</span>
          <span><i class="wg-cell c-rest"></i>${t('restDay')}</span>
          <span><i class="wg-cell c-excused"></i>${t('excused')}</span>
          <span><i class="wg-cell c-off"></i>${t('stOff')}</span>
        </div>
        ${end >= today ? renderUpcoming(start, true) : ''}
      </div>
    </div>`;
  focusTaskForm();
}

/** Donne le focus au champ « tâche » qui vient d'être ouvert dans la vue Semaine. */
function focusTaskForm() {
  if (ui.addingTaskDay) $('#view-week .up-form input[name=titre]')?.focus();
}

/* =====================================================================
   8d. BILAN DE L'ANNÉE (onglet Année)
   Tous les objectifs, ou un seul : grille des jours de l'année, chiffres
   clés et graphique mois par mois. Couleur uniquement pour « réussi ».
   ===================================================================== */

/** Statut d'un objectif un jour donné, pour le bilan de l'année. */
function goalDayStatus(g, day) {
  if (day > todayKey()) return 'future';
  if (!goalExists(g, day)) return 'off';
  if (isExcused(day)) return 'excused';
  if (isRest(g, day)) return 'rest';
  const f = fracOf(g, day);
  if (isWeekly(g)) return f > EPS ? 'done' : 'open'; // hebdomadaire : pas de « raté » jour par jour
  if (!scheduledWeekday(g, day)) return 'off';
  return f >= 1 - EPS ? 'done' : 'missed';
}

/** Options du menu « Objectif » du bilan annuel : une simple liste, dans l'ordre de l'écran Jour. */
function yearGoalOptions(goals, sel) {
  return goals.map((x) => `<option value="${x.id}" ${sel && sel.id === x.id ? 'selected' : ''}>${esc(x.nom)}</option>`).join('');
}

/** Objectifs ayant existé au moins un jour dans l'année. */
function goalsOfYear(y) {
  const first = `${y}-01-01`, last = `${y}-12-31`;
  return state.goals.filter((g) => !g.archived_at && tsToDk(g.created_at) <= last)
    .sort((a, b) => (a.archived_at ? 1 : 0) - (b.archived_at ? 1 : 0)
      || (findMoment(a.moment_id)?.ordre ?? 99) - (findMoment(b.moment_id)?.ordre ?? 99) || a.ordre - b.ordre);
}

/** Calcule le bilan d'une année, pour tous les objectifs ou pour un seul. */
function yearStats(y, g) {
  const today = todayKey();
  const first = `${y}-01-01`, last = `${y}-12-31`;
  const cells = [];
  const months = Array.from({ length: 12 }, () => ({ done: 0, score: 0, possible: 0 }));
  let done = 0, total = 0, perfect = 0, active = 0, excused = 0, best = 0, run = 0;

  for (let d = weekStart(first); d <= addDays(weekStart(last), 6); d = addDays(d, 1)) {
    if (d < first || d > last) { cells.push({ d, s: 'out' }); continue; }
    const m = Number(d.slice(5, 7)) - 1;
    if (g) {
      const s = goalDayStatus(g, d);
      cells.push({ d, s });
      if (s === 'done') { done++; months[m].done++; }
      if (isNumber(g) && d <= today && goalExists(g, d)) total += valueOf(g, d);
      // Série de l'objectif : jours prévus réussis d'affilée (repos / excusé / non prévu = neutres)
      if (!isWeekly(g)) {
        if (s === 'done') { run++; best = Math.max(best, run); } else if (s === 'missed' && d !== today) run = 0;
      }
    } else {
      const lvl = dayLevel(d);
      cells.push({ d, s: lvl === 'l5' ? 'done' : lvl === 'l0' ? 'missed' : lvl });
      if (d > today) continue;
      if (lvl === 'excused') { if (state.goals.some((x) => goalExists(x, d))) excused++; continue; }
      if (state.goals.some((x) => goalExists(x, d))) active++;
      if (lvl === 'l5') { perfect++; months[m].done++; run++; best = Math.max(best, run); } else if (lvl === 'l0' && d !== today) run = 0;
    }
  }
  // Taux : mêmes règles que les statistiques du mois
  let score = 0, possible = 0;
  for (let m = 0; m < 12; m++) {
    if (dk(new Date(y, m, 1)) > today) break;
    const ms = monthStats(y, m);
    if (g) {
      const p = ms.perGoal.get(g.id);
      if (p) { months[m].score = p.score; months[m].possible = p.possible; score += p.score; possible += p.possible; }
    } else { months[m].score = ms.score; months[m].possible = ms.possible; score += ms.score; possible += ms.possible; }
  }
  // Semaines écoulées dans l'année (pour la moyenne des objectifs hebdomadaires)
  const startCount = g ? [first, tsToDk(g.created_at)].sort()[1] : first;
  const endCount = [last, today].sort()[0];
  const weeks = endCount >= startCount ? Math.max(1, (parseDk(endCount) - parseDk(startCount)) / (7 * 86400000)) : 0;
  return { cells, months, done, total, perfect, active, excused, best, rate: possible > EPS ? score / possible : null, weeks };
}

function renderYear() {
  const el = $('#view-year');
  if (!el) return;
  const y = ui.year;
  const goals = goalsOfYear(y);
  if (ui.yearGoal !== 'all' && !goals.some((g) => g.id === ui.yearGoal)) ui.yearGoal = 'all';
  const g = ui.yearGoal === 'all' ? null : findGoal(ui.yearGoal);
  const st = yearStats(y, g);
  const now = new Date().getFullYear();
  const monthsShort = Array.from({ length: 12 }, (_, m) => capitalize(new Date(2000, m, 1).toLocaleDateString(t('locale'), { month: 'short' })).replace('.', ''));

  // Grille de l'année : une colonne par semaine, lundi en haut ; libellés des mois au-dessus.
  const nWeeks = st.cells.length / 7;
  const monthLabels = [];
  for (let w = 0; w < nWeeks; w++) {
    const firstOfMonth = st.cells.slice(w * 7, w * 7 + 7).find((c) => c.s !== 'out' && c.d.endsWith('-01'));
    if (firstOfMonth) monthLabels.push(`<span style="grid-column:${w + 1}">${monthsShort[Number(firstOfMonth.d.slice(5, 7)) - 1]}</span>`);
  }
  const statusLabel = { done: t('stDone'), missed: t('stNotDone'), rest: t('restDay'), excused: t('excused'), off: t('stOff'), open: t('stOpen'), future: t('future'), none: t('noGoals') };
  const grid = st.cells.map((c) => (c.s === 'out' ? '<i class="yc out"></i>'
    : `<i class="yc s-${c.s} ${c.d === todayKey() ? 'today' : ''}" title="${esc(formatLongDate(c.d))} · ${statusLabel[c.s] || ''}"></i>`)).join('');

  // Chiffres clés
  let kpis;
  if (g) {
    const kp = [
      [isWeekly(g) ? t('ySessions') : t('yTimesDone'), `${st.done}`],
      [t('yRate'), st.rate == null ? '—' : `${Math.round(st.rate * 100)}%`],
    ];
    if (isWeekly(g)) kp.push([t('yPerWeek'), st.weeks ? fmt(st.done / st.weeks) : '—']);
    else kp.push([t('bestStreak'), t('days', st.best)]);
    if (isNumber(g)) kp.push([t('total'), fmtAmount(st.total, g.unite)]);
    kpis = kp;
  } else {
    kpis = [
      [t('yRate'), st.rate == null ? '—' : `${Math.round(st.rate * 100)}%`],
      [t('perfectDays'), `${st.perfect}`],
      [t('activeDays'), `${st.active}`],
      [t('bestStreak'), t('days', st.best)],
    ];
  }
  const summary = g
    ? t(isWeekly(g) ? 'ySummarySessions' : 'ySummaryGoal', g.nom, st.done, y)
    : t('ySummaryAll', st.perfect, y);

  // Mois par mois : nombre de fois (un objectif) ou taux (tous)
  const vals = st.months.map((mo) => (g ? mo.done : mo.possible > EPS ? mo.score / mo.possible : null));
  const maxV = g ? Math.max(1, ...vals) : 1;
  const cols = vals.map((v, m) => {
    const future = dk(new Date(y, m, 1)) > todayKey();
    const h = v == null || future || v <= EPS ? 0 : Math.max(3, Math.round((v / maxV) * 100));
    const full = g ? false : v != null && v >= 1 - EPS;
    const label = future || v == null ? '' : g ? `${v}` : `${Math.round(v * 100)}%`;
    return `<div class="ym-col"><span class="ym-val tnum">${label}</span>
      <span class="ym-track"><span class="ym-fill ${full ? 'full' : ''} ${g ? 'count' : ''}" style="height:${h}%"></span></span>
      <span class="ym-name">${monthsShort[m]}</span></div>`;
  }).join('');

  el.innerHTML = `
    <div class="view-head">
      <button class="icon-btn" data-action="prev-year" aria-label="‹">${ICON.left}</button>
      <div class="view-title">
        <div class="eyebrow">${t('yearReview')}${y === now ? '' : ` · <button class="link" data-action="this-year">${t('thisYear')}</button>`}</div>
        <h2 class="tnum">${y}</h2>
      </div>
      <button class="icon-btn" data-action="next-year" aria-label="›">${ICON.right}</button>
    </div>
    <div class="year-wrap">
      <label class="year-select"><span class="label">${t('yGoal')}</span>
        <select class="input" data-year-goal>
          <option value="all" ${!g ? 'selected' : ''}>${t('yAllGoals')}</option>
          ${yearGoalOptions(goals, g)}
        </select>
      </label>
      <p class="year-summary">${esc(summary)}</p>
      <div class="kpis-grid">${kpis.map(([l, v]) => `<div class="card"><div class="label">${l}</div><div class="kpi big tnum">${v}</div></div>`).join('')}</div>
      <h3 class="section-title">${t('yDays')}</h3>
      <div class="card year-card">
        <div class="year-scroll">
          <div class="year-months" style="grid-template-columns:repeat(${nWeeks}, var(--yc))">${monthLabels.join('')}</div>
          <div class="year-grid" style="grid-template-columns:repeat(${nWeeks}, var(--yc))">${grid}</div>
        </div>
        <div class="legend">
          <span><i class="yc s-done"></i>${g ? t('stDone') : '100 %'}</span>
          <span><i class="yc s-missed"></i>${g ? t('stNotDone') : t('under100')}</span>
          ${g && g.repos ? `<span><i class="yc s-rest"></i>${t('restDay')}</span>` : ''}
          <span><i class="yc s-excused"></i>${t('excused')}</span>
        </div>
      </div>
      <h3 class="section-title">${g ? t('yPerMonthCount') : t('yPerMonthRate')}</h3>
      <div class="card"><div class="ym-cols">${cols}</div></div>
    </div>`;
  positionYearScroll();
}

/** Place la grille de l'année sur le mois en cours (à refaire quand l'onglet devient visible). */
function positionYearScroll() {
  const sc = $('#view-year .year-scroll');
  if (!sc || !sc.clientWidth) return;
  const todayCell = sc.querySelector('.yc.today');
  sc.scrollLeft = todayCell ? Math.max(0, todayCell.offsetLeft - sc.clientWidth / 2) : 0;
}

/* =====================================================================
   9. ÉVÉNEMENTS + DÉMARRAGE
   ===================================================================== */
/**
 * Trois onglets : « day » (Jour), « week » (Semaine), « month » (Mois :
 * calendrier + statistiques). L'onglet courant n'est gardé qu'en mémoire :
 * l'app s'ouvre toujours sur Jour, à la date du jour.
 */
const TABS = ['day', 'week', 'month', 'year'];
function setTab(tab) {
  if (!TABS.includes(tab)) tab = 'day';
  ui.tab = tab;
  document.body.dataset.tab = tab;
  renderNav();
  document.querySelectorAll('[data-action="tab"]').forEach((b) => {
    const on = b.dataset.tab === tab;
    b.classList.toggle('active', on);
    b.classList.toggle('on', on);
    b.setAttribute('aria-current', on ? 'page' : 'false');
  });
  window.scrollTo(0, 0);
  if (tab === 'year') positionYearScroll();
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
  const { action, id, value } = btn.dataset;

  switch (action) {
    case 'toggle': toggleCheck(id, ui.day); break;
    case 'prev-day': setDay(addDays(ui.day, -1)); break;
    case 'next-day': setDay(addDays(ui.day, 1)); break;
    case 'go-today': setDay(todayKey()); break;
    case 'toggle-edit': ui.edit = !ui.edit; ui.addingMoment = false; render(); break;
    case 'excuse': openExcuse(ui.day); break;
    case 'unexcuse': updateDay(ui.day, { excuse: false, raison: null }); break;
    case 'pick-reason': {
      const input = btn.closest('form').raison;
      input.value = value;
      btn.parentElement.querySelectorAll('.chip').forEach((c) => c.classList.toggle('on', c === btn));
      break;
    }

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
    case 'set-type': setType(id, value); break;
    case 'timer-start': startTimer(id); break;
    case 'prev-year': ui.year--; renderYear(); break;
    case 'next-year': ui.year++; renderYear(); break;
    case 'this-year': ui.year = new Date().getFullYear(); renderYear(); break;
    case 'timer-stop': stopTimer(); break;
    case 'task-open': openTaskSheet(id, btn.dataset.day || ui.day); break;
    case 'close-task-sheet': $('#dlg-task').close(); break;
    case 'sheet-timer-start': $('#dlg-task').close(); startTaskTimer(id, btn.dataset.day); break;
    case 'sheet-timer-stop': $('#dlg-task').close(); stopTimer(); break;
    case 'sheet-task-toggle': $('#dlg-task').close(); toggleTask(id, btn.dataset.day); break;
    case 'sheet-task-delete': $('#dlg-task').close(); deleteTask(id, btn.dataset.day); break;
    case 'set-repos': updateGoal(id, { repos: value === 'yes' }); break;
    case 'toggle-rest': toggleRest(id, ui.day); break;
    case 'set-freq': setFrequency(id, value); break;
    case 'set-times': updateGoal(id, { fois_semaine: Number(value), jours_actifs: null }); break;
    case 'days-toggle': toggleGoalDay(id, Number(btn.dataset.day)); break;

    case 'moment-up': moveMoment(id, -1); break;
    case 'moment-down': moveMoment(id, 1); break;
    case 'moment-delete': deleteMoment(id); break;

    case 'open-day': ui.addingTaskDay = null; setDay(btn.dataset.day); setTab('day'); break;
    case 'go-day': ui.addingTaskDay = null; setDay(btn.dataset.day); setTab('day'); break;
    case 'prev-month': shiftMonth(-1); break;
    case 'next-month': shiftMonth(1); break;
    case 'this-month': { const n = new Date(); ui.month = { y: n.getFullYear(), m: n.getMonth() }; render(); break; }

    case 'tab': setTab(btn.dataset.tab); break;
    case 'ag-slot': {
      // Prépare l'ajout d'un événement à cette heure (durée proposée : 1 h).
      const form = $('#view-today .task-form');
      if (form) {
        form.heure.value = btn.dataset.time;
        if (form.fin) form.fin.value = fromMin(Math.min(toMin(btn.dataset.time) + 60, 23 * 60 + 59));
        form.titre.focus();
        form.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      }
      break;
    }

    // Planification
    case 'task-toggle': toggleTask(id, btn.dataset.day || ui.day); break;
    case 'task-delete': deleteTask(id, btn.dataset.day || ui.day); break;
    case 'wk-add-task': ui.addingTaskDay = btn.dataset.day; render(); break;
    case 'prev-week': setDay(addDays(ui.day, -7)); break;
    case 'next-week': setDay(addDays(ui.day, 7)); break;
    case 'this-week': setDay(todayKey()); break;

    case 'lang': setLang(btn.dataset.lang); break;
    case 'theme': setTheme(value); break;
    case 'accent': setAccent(value); break;
    case 'seed-defaults': if (seedIfEmpty()) commit(); break;
    case 'continue-local': $('#dlg-settings').close(); if (seedIfEmpty()) commit(); break;
    case 'open-settings': openSettings(); break;
    case 'close-dialog': btn.closest('dialog').close(); break;
    case 'export': exportData(); break;
    case 'sync-now': syncNow(); break;
    case 'login-restart': loginStep = { stage: 'idle', mode: 'link', email: loginStep.email }; renderSettings(); break;
    case 'login-mode': loginStep = { ...loginStep, mode: value, msg: null }; renderSettings(); break;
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

/** Envoi des formulaires. */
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
  } else if (kind === 'add-task') {
    const titre = form.titre.value;
    if (!titre.trim()) { ui.addingTaskDay = null; render(); return; }
    ui.addingTaskDay = null;
    addTask(form.dataset.day, titre, form.heure.value, form.fin?.value, form.rep?.value);
    if (form.closest('#view-today')) $('#view-today .task-form input[name=titre]')?.focus();
  } else if (kind === 'excuse') {
    const raison = form.raison.value.trim();
    $('#dlg-day').close();
    updateDay(form.dataset.day, { excuse: true, raison: raison || null });
  } else if (kind === 'login') {
    sendMagicLink(form.email.value.trim());
  } else if (kind === 'login-password') {
    signInWithPassword(form.email.value.trim(), form.password.value);
  } else if (kind === 'set-password') {
    setPassword(form.password.value);
  } else if (kind === 'otp') {
    verifyCode(form.code.value);
  }
});

/** Champs validés quand on les quitte (ou Entrée). */
document.addEventListener('change', (e) => {
  const el = e.target;
  const d = el.dataset;
  if (d.renameGoal) renameGoal(d.renameGoal, el.value);
  else if (d.renameMoment) renameMoment(d.renameMoment, el.value);
  else if (d.goalMoment) placeGoal(d.goalMoment, el.value, Infinity);
  else if (d.valueGoal) setValue(d.valueGoal, ui.day, el.value);
  else if (el.matches('[data-year-goal]')) { ui.yearGoal = el.value; renderYear(); }
  else if (d.goalStart) {
    // Date de début : un jour passé (ou aujourd'hui) pour rattraper des jours oubliés.
    const v = el.value;
    if (/^\d{4}-\d{2}-\d{2}$/.test(v) && v <= todayKey()) updateGoal(d.goalStart, { created_at: parseDk(v).toISOString() });
    else render();
  }
  else if (d.goalCible) { const v = Number(String(el.value).replace(',', '.')); if (v > 0) updateGoal(d.goalCible, { cible: v }); else render(); }
  else if (d.goalUnite) updateGoal(d.goalUnite, { unite: el.value.trim() || null });
  else if (d.noteDay) {
    const note = el.value.trim();
    if ((dayInfo(d.noteDay)?.note || '') !== note) updateDay(d.noteDay, { note: note || null });
  }
});

document.addEventListener('keydown', (e) => {
  const el = e.target;
  if (el.tagName !== 'INPUT') return;
  const d = el.dataset;
  if (e.key === 'Enter' && (d.renameGoal || d.renameMoment || d.valueGoal || d.goalCible || d.goalUnite)) { e.preventDefault(); el.blur(); }
  if (e.key === 'Escape') {
    if (ui.adding) { ui.adding = null; render(); }
    if (ui.addingMoment) { ui.addingMoment = false; render(); }
  }
});

// Raccourcis clavier sur PC : ← / → pour changer de jour.
document.addEventListener('keydown', (e) => {
  if (e.target.closest('input, select, textarea, dialog')) return;
  if (e.key === 'ArrowLeft') setDay(addDays(ui.day, -1));
  if (e.key === 'ArrowRight') setDay(addDays(ui.day, 1));
});

// Un rendu reporté (pendant une saisie) est effectué dès qu'on quitte le champ.
document.addEventListener('focusout', () => { setTimeout(() => { if (renderPending) render({ background: true }); }, 50); });

$('#dlg-goal').addEventListener('close', () => { ui.goalSheet = null; });
$('#dlg-settings').addEventListener('close', () => {
  if (!state.meta.welcomeDone) { state.meta.welcomeDone = true; saveState(); }
});
// Clic sur le fond = fermer.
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

/* ---------- Glisser-déposer des objectifs (mode Modifier) ----------
   Événements « pointer » : fonctionne à la souris comme au doigt. On attrape la
   poignée ⋮⋮, on déplace l'objectif dans le même moment ou vers un autre. */
let drag = null;
document.addEventListener('pointerdown', (e) => {
  const h = e.target.closest('[data-drag]');
  if (!h || !ui.edit) return;
  e.preventDefault();
  const li = h.closest('li.goal');
  const r = li.getBoundingClientRect();
  const ghost = li.cloneNode(true);
  ghost.classList.add('drag-ghost');
  Object.assign(ghost.style, { width: `${r.width}px`, left: `${r.left}px`, top: `${r.top}px` });
  document.body.appendChild(ghost);
  li.classList.add('drag-source');
  const marker = document.createElement('li');
  marker.className = 'drop-marker';
  drag = { id: h.dataset.drag, li, ghost, marker, dy: e.clientY - r.top, target: null };
});
document.addEventListener('pointermove', (e) => {
  if (!drag) return;
  e.preventDefault();
  drag.ghost.style.top = `${e.clientY - drag.dy}px`;
  // Défilement automatique près des bords de l'écran
  if (e.clientY < 90) window.scrollBy(0, -14); else if (e.clientY > window.innerHeight - 90) window.scrollBy(0, 14);
  const sections = [...document.querySelectorAll('#view-today section.moment[data-moment]')];
  let best = null;
  for (const sec of sections) {
    const rr = sec.getBoundingClientRect();
    const d = e.clientY < rr.top ? rr.top - e.clientY : e.clientY > rr.bottom ? e.clientY - rr.bottom : 0;
    if (!best || d < best.d) best = { sec, d };
  }
  if (!best) return;
  const ul = best.sec.querySelector('ul.goals');
  const items = [...ul.querySelectorAll('li.goal.editing')].filter((x) => x !== drag.li);
  let index = items.findIndex((it) => { const rr = it.getBoundingClientRect(); return e.clientY < rr.top + rr.height / 2; });
  if (index === -1) index = items.length;
  if (index < items.length) ul.insertBefore(drag.marker, items[index]); else ul.appendChild(drag.marker);
  drag.target = { momentId: best.sec.dataset.moment, index };
}, { passive: false });
const endDrag = () => {
  if (!drag) return;
  const d = drag;
  drag = null;
  d.ghost.remove(); d.marker.remove(); d.li.classList.remove('drag-source');
  if (d.target) placeGoal(d.id, d.target.momentId, d.target.index);
};
document.addEventListener('pointerup', endDrag);
document.addEventListener('pointercancel', endDrag);

/* ---------- Démarrage ---------- */
autoEnableRest();
// Page HTML ancienne (cache) : on ajoute les conteneurs qui manqueraient.
for (const id of ['view-today', 'view-week', 'view-calendar', 'view-stats', 'view-year']) {
  if (!document.getElementById(id)) {
    const sec = document.createElement('section');
    sec.id = id; sec.className = 'view';
    $('#app').appendChild(sec);
  }
}
if (!$('.desk-nav')) { const n = document.createElement('nav'); n.className = 'desk-nav segmented'; $('.topbar .brand').after(n); }
applyTheme();
window.matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', () => { if (THEME === 'system') applyTheme(); });
saveState();
setTab('day');
render();
initSupabase().catch((e) => { console.error(e); setSyncStatus('error', 'stError', e.message); });

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(console.warn));
}
