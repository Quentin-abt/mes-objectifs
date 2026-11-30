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

const APP_VERSION = '3.1.0';
const STORE_KEY = 'mes-objectifs:v1';
const LANG_KEY = 'mes-objectifs:lang';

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
    tabToday: 'Day', tabCalendar: 'Month', tabStats: 'Stats',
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
    goalDeleted: 'Goal deleted. History is kept.',
    confirmDeleteGoal: (n) => `Delete “${n}”?\nIt is removed from today onward. Past history and statistics are kept.`,
    confirmDeleteMoment: (n, c) => (c ? `Delete the moment “${n}”?\nIts ${c} goal(s) will be archived. History is kept.` : `Delete the moment “${n}”?`),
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
    tabWeek: 'Week', tabGym: 'Training', navOverview: 'Overview',
    // Planning
    tomorrow: 'Tomorrow', plannedDay: 'Planned',
    plannedGoals: (n) => `${n} goal${n === 1 ? '' : 's'} scheduled`,
    futureLocked: 'Future days can be planned but not checked.',
    tasks: 'Tasks', addTask: 'Add', taskPlaceholder: 'Task (e.g. Appointment)', time: 'Time',
    noTasks: 'No tasks', deleteTask: 'Delete task', tasksDone: (d, n) => `${d}/${n} done`,
    week: 'Week', weekNo: (n) => `Week ${n}`, currentWeek: 'Current week', addTaskShort: 'Task',
    // Training (day view)
    training: 'Training', logSession: 'Log session', planSession: 'Plan session',
    plannedSession: 'Planned', startSession: 'Start', openLog: 'Open workout log',
    // Training module
    gymTitle: 'Workout log', newSession: 'New session', recentSessions: 'Recent sessions',
    upcomingSessions: 'Planned sessions', noSessions: 'No sessions yet.',
    session: 'Session', sessionPlannedTitle: 'Planned session', date: 'Date', sessionType: 'Type',
    duration: 'Duration (min)', exercises: 'Exercises', chooseExercise: 'Add an exercise…',
    addSet: 'Add set', set: 'Set', reps: 'Reps', kg: 'kg', removeExercise: 'Remove exercise', removeSet: 'Remove set',
    repeatLast: (x) => `Repeat last ${x} session`, noPrevious: 'No previous session of this type.',
    save: 'Save', deleteSession: 'Delete', confirmDeleteSession: 'Delete this session and its sets?',
    sessionSaved: 'Session saved. Training goal checked.', sessionPlanned: 'Session planned.',
    volume: 'Volume', setsN: (n) => `${n} set${n === 1 ? '' : 's'}`, exN: (n) => `${n} exercise${n === 1 ? '' : 's'}`,
    noType: 'No type', notePlaceholderSession: 'Note (optional)',
    library: 'Exercise library', exerciseName: 'Exercise name', muscleGroup: 'Muscle group',
    confirmDeleteExercise: (n) => `Remove “${n}” from the library?\nPast sessions keep their data.`,
    loadDefaults: 'Load default library', emptyLibrary: 'The library is empty.',
    types: 'Session types', typeName: 'Type name',
    confirmDeleteType: (n) => `Delete the type “${n}”?\nSessions keep their data.`,
    progress: 'Progress by exercise', maxLoad: 'Max load (kg)', volumeKg: 'Volume per session (kg)',
    records: 'Personal records', maxKg: 'Max load', e1rm: 'Best est. 1RM', recent: 'recent',
    sessionsPerWeek: 'Sessions per week · last 12 weeks', groupVolume: (m) => `Volume by muscle group · ${m}`,
    noChartData: 'Not enough data yet.', exerciseLabel: 'Exercise',
    groups: { chest: 'Chest', back: 'Back', shoulders: 'Shoulders', arms: 'Arms', legs: 'Legs', core: 'Core', other: 'Other' },
    defaultTypes: ['Push', 'Pull', 'Legs', 'Full body'],
    defaultExercises: [['Bench press', 'chest'], ['Incline dumbbell press', 'chest'], ['Overhead press', 'shoulders'], ['Lateral raise', 'shoulders'],
      ['Triceps pushdown', 'arms'], ['Biceps curl', 'arms'], ['Pull-up', 'back'], ['Barbell row', 'back'], ['Lat pulldown', 'back'], ['Deadlift', 'back'],
      ['Squat', 'legs'], ['Romanian deadlift', 'legs'], ['Leg press', 'legs'], ['Plank', 'core']],
    linkModule: 'Linked module', moduleNone: 'None', moduleGym: 'Workout log',
    theme: 'Theme', themeLight: 'Light', themeDark: 'Dark', themeSystem: 'System',
    alreadyExists: (n) => `“${n}” already exists.`,
    emptyTitle: 'No goals yet',
    emptyDesc: 'Sign in to load your goals, or start with the default goals.',
    emptyDescLocal: 'Start with the default goals, or add your own moments with Edit.',
    createDefaults: 'Create default goals', signIn: 'Sign in',
  },

  fr: {
    locale: 'fr-FR',
    appName: 'Mes Objectifs',
    dayLetters: ['L', 'M', 'M', 'J', 'V', 'S', 'D'],
    dayShort: ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'],
    defaults: [['Matin', ['Petit-déjeuner équilibré']], ['Midi', ['Repas équilibré']], ['Soir', ['Salle de sport', "1h d'allemand"]]],
    tabToday: 'Jour', tabCalendar: 'Mois', tabStats: 'Stats',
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
    goalDeleted: 'Objectif supprimé. L’historique est conservé.',
    confirmDeleteGoal: (n) => `Supprimer « ${n} » ?\nIl disparaît à partir d’aujourd’hui. L’historique et les statistiques passés sont conservés.`,
    confirmDeleteMoment: (n, c) => (c ? `Supprimer le moment « ${n} » ?\nSes ${c} objectif(s) seront archivés. L’historique est conservé.` : `Supprimer le moment « ${n} » ?`),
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
    tabWeek: 'Semaine', tabGym: 'Sport', navOverview: 'Vue d’ensemble',
    tomorrow: 'Demain', plannedDay: 'Prévu',
    plannedGoals: (n) => `${n} objectif${n > 1 ? 's' : ''} prévu${n > 1 ? 's' : ''}`,
    futureLocked: 'Les jours à venir se planifient mais ne se cochent pas.',
    tasks: 'Tâches', addTask: 'Ajouter', taskPlaceholder: 'Tâche (ex : Rendez-vous)', time: 'Heure',
    noTasks: 'Aucune tâche', deleteTask: 'Supprimer la tâche', tasksDone: (d, n) => `${d}/${n} faites`,
    week: 'Semaine', weekNo: (n) => `Semaine ${n}`, currentWeek: 'Semaine en cours', addTaskShort: 'Tâche',
    training: 'Entraînement', logSession: 'Saisir une séance', planSession: 'Planifier une séance',
    plannedSession: 'Prévue', startSession: 'Commencer', openLog: 'Ouvrir le journal',
    gymTitle: 'Journal d’entraînement', newSession: 'Nouvelle séance', recentSessions: 'Séances récentes',
    upcomingSessions: 'Séances planifiées', noSessions: 'Aucune séance pour l’instant.',
    session: 'Séance', sessionPlannedTitle: 'Séance planifiée', date: 'Date', sessionType: 'Type',
    duration: 'Durée (min)', exercises: 'Exercices', chooseExercise: 'Ajouter un exercice…',
    addSet: 'Ajouter une série', set: 'Série', reps: 'Rép.', kg: 'kg', removeExercise: 'Retirer l’exercice', removeSet: 'Retirer la série',
    repeatLast: (x) => `Répéter la dernière séance ${x}`, noPrevious: 'Aucune séance précédente de ce type.',
    save: 'Enregistrer', deleteSession: 'Supprimer', confirmDeleteSession: 'Supprimer cette séance et ses séries ?',
    sessionSaved: 'Séance enregistrée. Objectif sport coché.', sessionPlanned: 'Séance planifiée.',
    volume: 'Volume', setsN: (n) => `${n} série${n > 1 ? 's' : ''}`, exN: (n) => `${n} exercice${n > 1 ? 's' : ''}`,
    noType: 'Sans type', notePlaceholderSession: 'Note (facultatif)',
    library: 'Bibliothèque d’exercices', exerciseName: 'Nom de l’exercice', muscleGroup: 'Groupe musculaire',
    confirmDeleteExercise: (n) => `Retirer « ${n} » de la bibliothèque ?\nLes séances passées conservent leurs données.`,
    loadDefaults: 'Charger la bibliothèque par défaut', emptyLibrary: 'La bibliothèque est vide.',
    types: 'Types de séance', typeName: 'Nom du type',
    confirmDeleteType: (n) => `Supprimer le type « ${n} » ?\nLes séances conservent leurs données.`,
    progress: 'Progression par exercice', maxLoad: 'Charge max (kg)', volumeKg: 'Volume par séance (kg)',
    records: 'Records personnels', maxKg: 'Charge max', e1rm: 'Meilleur 1RM estimé', recent: 'récent',
    sessionsPerWeek: 'Séances par semaine · 12 dernières semaines', groupVolume: (m) => `Volume par groupe musculaire · ${m}`,
    noChartData: 'Pas encore assez de données.', exerciseLabel: 'Exercice',
    groups: { chest: 'Pectoraux', back: 'Dos', shoulders: 'Épaules', arms: 'Bras', legs: 'Jambes', core: 'Gainage', other: 'Autre' },
    defaultTypes: ['Push', 'Pull', 'Jambes', 'Full body'],
    defaultExercises: [['Développé couché', 'chest'], ['Développé incliné haltères', 'chest'], ['Développé militaire', 'shoulders'], ['Élévations latérales', 'shoulders'],
      ['Extension triceps poulie', 'arms'], ['Curl biceps', 'arms'], ['Tractions', 'back'], ['Rowing barre', 'back'], ['Tirage vertical', 'back'], ['Soulevé de terre', 'back'],
      ['Squat', 'legs'], ['Soulevé de terre jambes tendues', 'legs'], ['Presse à cuisses', 'legs'], ['Gainage', 'core']],
    linkModule: 'Module relié', moduleNone: 'Aucun', moduleGym: 'Journal d’entraînement',
    theme: 'Thème', themeLight: 'Clair', themeDark: 'Sombre', themeSystem: 'Système',
    alreadyExists: (n) => `« ${n} » existe déjà.`,
    emptyTitle: 'Aucun objectif pour l’instant',
    emptyDesc: 'Connectez-vous pour récupérer vos objectifs, ou commencez avec les objectifs par défaut.',
    emptyDescLocal: 'Commencez avec les objectifs par défaut, ou ajoutez vos propres moments avec Modifier.',
    createDefaults: 'Créer les objectifs par défaut', signIn: 'Se connecter',
  },
};

/** Langue choisie sur cet appareil (français par défaut). */
let LANG = (() => {
  try { const l = localStorage.getItem(LANG_KEY); if (l && I18N[l]) return l; } catch (e) { /* stockage indisponible */ }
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
function applyTheme() {
  document.documentElement.dataset.theme = THEME;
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

/** Total avec unité ; les minutes au-delà d'une heure sont affichées en heures. */
function fmtAmount(v, unit) {
  const u = (unit || '').trim();
  if (/^(min|mins|minute|minutes)$/i.test(u) && v >= 60) return `${fmt(v / 60)} h`;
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
     workout_types, exercises, workouts, workout_sets, tasks : listes (id)
     outbox:  { clé: { table, kind, row, t } }      (modifs pas encore envoyées)
     meta:    { ownerId, pristine, lastSync, welcomeDone }
   }
   ===================================================================== */
function emptyState() {
  return {
    moments: [], goals: [], checks: {}, days: {}, outbox: {},
    workout_types: [], exercises: [], workouts: [], workout_sets: [], tasks: [],
    meta: { ownerId: null, pristine: true, lastSync: null, welcomeDone: false, gymLinked: false },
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
      for (const k of ['workout_types', 'exercises', 'workouts', 'workout_sets', 'tasks']) st[k] ||= [];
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

/** Crée les objectifs par défaut si (et seulement si) il n'y a encore ni moment ni objectif. */
function seedIfEmpty() {
  if (state.moments.length || state.goals.length) return false;
  seedDefaults(state);
  state.moments.forEach((m) => queue('moments', 'upsert', m));
  state.goals.forEach((g) => queue('goals', 'upsert', g));
  autoLinkGym();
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
  const v = valeur != null && Number(valeur) > 0 ? Number(valeur) : (checked ? true : null);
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

/** L'objectif existe-t-il ce jour-là (créé, pas encore archivé) ? */
function goalExists(g, day) {
  if (tsToDk(g.created_at) > day) return false;
  if (g.archived_at && tsToDk(g.archived_at) <= day) return false;
  return true;
}

/** Jour prévu par les « jours précis » (ou tous les jours). */
const scheduledWeekday = (g, day) => !g.jours_actifs || g.jours_actifs.includes(isoWeekday(day));

/** Compte dans le % du jour : existe, pas hebdomadaire, jour prévu. */
const goalActiveOn = (g, day) => goalExists(g, day) && !isWeekly(g) && scheduledWeekday(g, day);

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
  if (v == null) return 0;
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
  const r = score / total;
  if (r <= EPS) return 'l0';
  if (r < 0.25) return 'l1';
  if (r < 0.5) return 'l2';
  if (r < 0.75) return 'l3';
  if (r < 1 - EPS) return 'l4';
  return 'l5';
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
      if (!scheduledWeekday(g, day)) continue;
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
function queueCheck(day, g) {
  const v = entryOf(day, g.id);
  queue('checks', 'upsert', {
    date: day, goal_id: g.id, checked: v != null,
    valeur: typeof v === 'number' ? v : null,
  });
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
  const g = normGoal({
    id: uuid(), moment_id: momentId, nom,
    ordre: list.length ? list[list.length - 1].ordre + 1 : 0,
    created_at: new Date().toISOString(),
  });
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
    for (const [goal_id, v] of Object.entries(map)) checks.push({ date, goal_id, checked: true, valeur: typeof v === 'number' ? v : null });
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
  { name: 'goals', cols: ['id', 'moment_id', 'nom', 'ordre', 'type', 'cible', 'unite', 'jours_actifs', 'fois_semaine', 'module', 'created_at', 'archived_at'], nullableFk: 'moment_id' },
  { name: 'checks', cols: ['date', 'goal_id', 'checked', 'valeur'], conflict: 'user_id,date,goal_id' },
  { name: 'days', cols: ['date', 'excuse', 'raison', 'note'], conflict: 'user_id,date' },
  { name: 'workout_types', cols: ['id', 'nom', 'ordre'] },
  { name: 'exercises', cols: ['id', 'nom', 'groupe', 'archived_at'] },
  { name: 'workouts', cols: ['id', 'date', 'type_id', 'duree_min', 'note', 'statut', 'created_at'], nullableFk: 'type_id' },
  { name: 'workout_sets', cols: ['id', 'workout_id', 'exercise_id', 'ex_ordre', 'set_ordre', 'reps', 'kg'] },
  { name: 'tasks', cols: ['id', 'date', 'titre', 'heure', 'done', 'ordre', 'created_at'] },
];
const TABLE = Object.fromEntries(SYNC_TABLES.map((x) => [x.name, x]));
/** Tables simples (listes d'objets avec id) gérées génériquement. */
const LIST_TABLES = ['workout_types', 'exercises', 'workouts', 'workout_sets', 'tasks'];
/** Ordre des suppressions (enfants avant parents). */
const DELETE_ORDER = ['workout_sets', 'workouts', 'tasks', 'workout_types', 'moments'];

async function pullRemote() {
  const order = { checks: ['date', 'goal_id'], days: ['date'] };
  const entries = await Promise.all(SYNC_TABLES.map(async ({ name }) => {
    const rows = await fetchAll(name, (q) => {
      let x = name === 'checks' ? q.eq('checked', true) : q;
      for (const col of order[name] || ['id']) x = x.order(col);
      return x;
    });
    return [name, rows];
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
  for (const name of LIST_TABLES) state[name] = (r[name] || []).map(stripUser).map((x) => normRow(name, x));
  Object.values(state.outbox).forEach(applyOp);
}

/** Normalise les types numériques renvoyés par l'API. */
function normRow(table, x) {
  if (table === 'workout_sets') return { ...x, reps: x.reps == null ? null : Number(x.reps), kg: x.kg == null ? null : Number(x.kg) };
  if (table === 'workouts') return { ...x, duree_min: x.duree_min == null ? null : Number(x.duree_min) };
  return x;
}

/** Opération → ligne à envoyer (colonnes connues + user_id). */
function toRow(op, uid) {
  const row = { user_id: uid };
  for (const col of TABLE[op.table].cols) row[col] = op.row[col] ?? null;
  if (op.table === 'goals') row.type ||= 'check';
  if (op.table === 'checks') row.checked = !!op.row.checked;
  if (op.table === 'days') row.excuse = !!op.row.excuse;
  if (op.table === 'tasks') row.done = !!op.row.done;
  if (op.table === 'workouts') row.statut ||= 'done';
  return row;
}

/**
 * Envoie un lot. Si la base refuse une ligne (ex. clé étrangère après une
 * suppression faite sur un autre appareil), on réessaie ligne par ligne et
 * on corrige / ignore les lignes impossibles pour ne jamais bloquer la file.
 */
async function sendBatch(table, rows) {
  if (!rows.length) return;
  const { conflict, nullableFk } = TABLE[table];
  const opts = conflict ? { onConflict: conflict } : undefined;
  const { error } = await sb.from(table).upsert(rows, opts);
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

  for (const { name } of SYNC_TABLES) await sendBatch(name, pick(name, 'upsert').map(([, op]) => toRow(op, uid)));
  for (const name of DELETE_ORDER) {
    const ids = pick(name, 'delete').map(([, op]) => op.row.id);
    if (!ids.length) continue;
    const { error } = await sb.from(name).delete().in('id', ids);
    if (error && (!isDbError(error) || isSchemaError(error))) throw error;
  }
  // On retire de la file uniquement ce qui a été envoyé (et pas modifié entre-temps).
  for (const [key, op] of entries) {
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
    state.meta.lastSync = Date.now();
    saveState();
    render({ background: true });
    const pending = Object.keys(state.outbox).length;
    setSyncStatus(pending ? 'busy' : 'ok', pending ? 'stPending' : 'stSynced');
  } catch (e) {
    failed = true;
    reportSyncError(e);
  } finally {
    syncing = false;
    if (syncAgain || Object.keys(state.outbox).length) { syncAgain = false; scheduleSync(failed ? 30000 : 1500); }
  }
}

/** Ajoute TOUTES les données locales à la file (première connexion d'un appareil). */
function queueSnapshot() {
  state.moments.forEach((m) => queue('moments', 'upsert', m));
  state.goals.forEach((g) => queue('goals', 'upsert', g));
  for (const [date, map] of Object.entries(state.checks)) {
    for (const [goal_id, v] of Object.entries(map)) queue('checks', 'upsert', { date, goal_id, checked: true, valeur: typeof v === 'number' ? v : null });
  }
  for (const [date, d] of Object.entries(state.days)) queue('days', 'upsert', { date, ...d });
  for (const name of LIST_TABLES) state[name].forEach((x) => queue(name, 'upsert', x));
}

/**
 * Fusionne les données locales dans celles du serveur SANS créer de doublon :
 * un moment, un objectif, un type de séance ou un exercice qui existe déjà
 * côté serveur sous le même nom est rattaché à celui-ci (ses coches, séances
 * et séries suivent). Seuls les éléments vraiment nouveaux sont envoyés.
 */
function mergeLocalIntoRemote(remote) {
  const idMap = new Map();
  const re = (id) => idMap.get(id) ?? id;
  const match = (list, pick) => { const used = new Set(); return (x) => { const r = list.find((y) => !used.has(y.id) && pick(x, y)); if (r) used.add(r.id); return r; }; };

  const findM = match(remote.moments, (x, y) => normName(x.nom) === normName(y.nom));
  for (const m of state.moments) { const r = findM(m); if (r) idMap.set(m.id, r.id); }
  const findG = match(remote.goals, (x, y) => normName(x.nom) === normName(y.nom) && re(x.moment_id) === y.moment_id && !x.archived_at === !y.archived_at);
  for (const g of state.goals) { const r = findG(g); if (r) idMap.set(g.id, r.id); }
  const findT = match(remote.workout_types || [], (x, y) => normName(x.nom) === normName(y.nom));
  for (const x of state.workout_types) { const r = findT(x); if (r) idMap.set(x.id, r.id); }
  const findE = match(remote.exercises || [], (x, y) => normName(x.nom) === normName(y.nom) && !x.archived_at === !y.archived_at);
  for (const x of state.exercises) { const r = findE(x); if (r) idMap.set(x.id, r.id); }

  // Éléments nouveaux uniquement (les autres existent déjà côté serveur).
  state.moments.filter((m) => !idMap.has(m.id)).forEach((m) => queue('moments', 'upsert', m));
  state.goals.filter((g) => !idMap.has(g.id)).forEach((g) => queue('goals', 'upsert', { ...g, moment_id: re(g.moment_id) }));
  state.workout_types.filter((x) => !idMap.has(x.id)).forEach((x) => queue('workout_types', 'upsert', x));
  state.exercises.filter((x) => !idMap.has(x.id)).forEach((x) => queue('exercises', 'upsert', x));
  // Données saisies : rattachées aux éléments conservés.
  for (const [date, map] of Object.entries(state.checks)) {
    for (const [gid, v] of Object.entries(map)) queue('checks', 'upsert', { date, goal_id: re(gid), checked: true, valeur: typeof v === 'number' ? v : null });
  }
  const remoteDays = new Set((remote.days || []).map((d) => d.date));
  for (const [date, d] of Object.entries(state.days)) if (!remoteDays.has(date)) queue('days', 'upsert', { date, ...d });
  state.tasks.forEach((x) => queue('tasks', 'upsert', x));
  state.workouts.forEach((w) => queue('workouts', 'upsert', { ...w, type_id: w.type_id ? re(w.type_id) : null }));
  state.workout_sets.forEach((x) => queue('workout_sets', 'upsert', { ...x, exercise_id: re(x.exercise_id) }));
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
    autoLinkGym();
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
  tab: 'today',
  goalSheet: null,
  focusAdd: false,
  addingTaskDay: null,   // jour dont le champ « tâche » est ouvert (vue Semaine)
  gymExercise: null,     // exercice affiché dans la progression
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
  renderGym();
  if (ui.goalSheet && $('#dlg-goal').open) renderGoalSheet();
  if (!opts.background && $('#dlg-settings').open) renderSettings();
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
  dumbbell: svg('<path d="M14.4 14.4 9.6 9.6"/><path d="M18.66 21.49a2 2 0 1 1-2.83-2.83l-1.77 1.77a2 2 0 1 1-2.83-2.83l6.37-6.36a2 2 0 1 1 2.83 2.83l-1.77 1.77a2 2 0 1 1 2.83 2.83z"/><path d="m21.5 21.5-1.4-1.4M3.9 3.9 2.5 2.5"/><path d="M6.4 12.77a2 2 0 1 1-2.83-2.83l1.77-1.77a2 2 0 1 1-2.83-2.83l2.83-2.83a2 2 0 1 1 2.83 2.83l1.77-1.77a2 2 0 1 1 2.83 2.83z"/>', 1.6),
  repeat: svg('<path d="m17 2 4 4-4 4"/><path d="M3 11v-1a4 4 0 0 1 4-4h14"/><path d="m7 22-4-4 4-4"/><path d="M21 13v1a4 4 0 0 1-4 4H3"/>', 1.75),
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
    summary = `<div class="summary">
        <div class="summary-top"><span class="label">${t('dailyCompletion')}</span><span class="summary-val">${st.total ? pct : '—'}${st.total ? '<small>%</small>' : ''}</span></div>
        <div class="bar" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100"><span style="width:${pct}%"></span></div>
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

    html += `<section class="moment">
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

  html += renderTrainingBlock(day);
  html += renderTasksBlock(day);

  // Note du jour
  html += `<section class="block">
    <div class="block-head"><label class="label" for="note-input">${t('note')}</label></div>
    <textarea id="note-input" class="input note" data-note-day="${day}" maxlength="280" rows="2" placeholder="${t('notePlaceholder')}">${esc(info?.note || '')}</textarea>
  </section>`;

  $('#view-today').innerHTML = html;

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
      g.module === 'gym' ? t('moduleGym') : '', visible ? '' : t('inactiveDay')].filter(Boolean).join(' · ');
    return `<li class="goal editing ${visible ? '' : 'inactive'}">
      <input class="input" data-rename-goal="${g.id}" value="${esc(g.nom)}" aria-label="${t('goalName')}" enterkeyhint="done">
      <div class="mini-actions">
        <button class="icon-btn sm" data-action="goal-up" data-id="${g.id}" aria-label="${t('moveUp')}">${ICON.up}</button>
        <button class="icon-btn sm" data-action="goal-down" data-id="${g.id}" aria-label="${t('moveDown')}">${ICON.down}</button>
        <button class="icon-btn sm" data-action="goal-menu" data-id="${g.id}" aria-label="${t('options')}">${ICON.more}</button>
      </div>
      ${meta ? `<div class="goal-meta">${esc(meta)}</div>` : ''}
    </li>`;
  }

  const metas = [];
  if (isNumber(g)) metas.push(future ? `${t('target')} ${fmt(g.cible)}${g.unite ? ` ${g.unite}` : ''}` : t('valueOf', fmt(valueOf(g, day)), fmt(g.cible), g.unite || ''));
  if (isWeekly(g)) {
    const wp = weekProgress(g, day);
    metas.push(t('thisWeek', fmt(wp.done), wp.target));
  } else if (freq) metas.push(freq);

  // Case : carré pour « à cocher », petit anneau de progression pour « chiffré ».
  const box = isNumber(g)
    ? `<span class="box ring-box ${done ? 'full' : ''}">${done ? ICON.check : ring(f * 100, 24, 3)}</span>`
    : `<span class="box">${ICON.check}</span>`;

  return `<li class="goal ${done ? 'done' : ''} ${isNumber(g) ? 'numeric' : ''} ${future ? 'future' : ''}">
    <button class="goal-check" data-action="toggle" data-id="${g.id}" role="checkbox" aria-checked="${done}" ${future ? 'disabled' : ''}>
      ${box}
      <span class="goal-text">
        <span class="goal-name">${esc(g.nom)}</span>
        ${metas.length ? `<span class="goal-meta">${esc(metas.join(' · '))}</span>` : ''}
      </span>
    </button>
    ${isNumber(g) && !future ? `<label class="value-field">
      <input class="input value" type="number" inputmode="decimal" min="0" step="any" data-value-goal="${g.id}" value="${valueOf(g, day) || ''}" placeholder="0" aria-label="${t('value')} ${esc(g.nom)}">
      ${g.unite ? `<span>${esc(g.unite)}</span>` : ''}
    </label>` : ''}
    ${g.module === 'gym' ? `<button class="icon-btn row-action" data-action="gym-day" data-day="${day}" aria-label="${t('openLog')}" title="${t('openLog')}">${ICON.dumbbell}</button>` : ''}
  </li>`;
}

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
        <span class="legend-scale">${t('less')}
          <i class="lvl-l0"></i><i class="lvl-l1"></i><i class="lvl-l2"></i><i class="lvl-l3"></i><i class="lvl-l4"></i><i class="lvl-l5"></i>
        ${t('more')}</span>
        <span><i class="lvl-excused"></i>${t('excused')}</span>
        <span><i class="lvl-plan"></i>${t('tasks')}</span>
      </div>
    </div>
    ${renderDayDetail(ui.day)}`;
}

/** Le jour a-t-il des tâches ou une séance planifiée ? */
const hasPlans = (day) => state.tasks.some((x) => x.date === day) || state.workouts.some((w) => w.date === day && w.statut === 'planned');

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
  const wos = workoutsOn(day);
  return `<div class="card day-detail">
    <div class="day-detail-head">
      <div>
        <div class="day-detail-date">${esc(formatLongDate(day))}</div>
        <div class="muted small tnum">${status}</div>
      </div>
      <button class="btn btn-sm mobile-only" data-action="go-day" data-day="${day}">${t('openDay')}${ICON.right}</button>
    </div>
    ${wos.length ? `<div class="detail-section">${wos.map(workoutLine).join('')}</div>` : ''}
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
  const numeric = state.goals.filter((g) => isNumber(g) && (allTimeTotal(g) > 0 || !g.archived_at));
  const totals = numeric.map((g) => `<div class="total-row">
      <div class="goal-row-name">${esc(g.nom)}</div>
      <div class="total-vals tnum">
        <span><span class="label">${t('thisMonthShort')}</span>${fmtAmount(st.monthTotals.get(g.id) || 0, g.unite)}</span>
        <span><span class="label">${t('total')}</span><strong>${fmtAmount(allTimeTotal(g), g.unite)}</strong></span>
      </div>
    </div>`).join('');

  $('#view-stats').innerHTML = `
    <div class="view-head">
      <button class="icon-btn" data-action="prev-month" aria-label="‹">${ICON.left}</button>
      <div class="view-title">
        <div class="eyebrow">${t('statsTitle')}</div>
        <h2>${label}</h2>
      </div>
      <button class="icon-btn" data-action="next-month" aria-label="›">${ICON.right}</button>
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

    <div class="field"><span class="label">${t('linkModule')}</span>
      <div class="segmented">${seg('set-module', 'none', g.module || 'none', 'moduleNone')}${seg('set-module', 'gym', g.module || 'none', 'moduleGym')}</div>
    </div>

    <p class="muted small">${t('createdOn', esc(parseDk(tsToDk(g.created_at)).toLocaleDateString(t('locale'))))}</p>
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

/* ---------- Fenêtre : excuser un jour ---------- */
function openExcuse(day) {
  const reasons = ['reasonSick', 'reasonTravel', 'reasonRest', 'reasonOther'];
  $('#day-body').innerHTML = `
    <div class="sheet-head">
      <h2>${t('excuseTitle')}</h2>
      <button class="icon-btn" data-action="close-dialog" aria-label="${t('close')}">${ICON.close}</button>
    </div>
    <p class="muted small">${esc(formatLongDate(day))}. ${t('excuseDesc')}</p>
    <form data-form="excuse" data-day="${day}">
      <div class="chips">${reasons.map((r) => `<button type="button" class="chip" data-action="pick-reason" data-value="${esc(t(r))}">${t(r)}</button>`).join('')}</div>
      <input class="input" name="raison" maxlength="80" placeholder="${t('reasonPlaceholder')}" autocomplete="off">
      <div class="row-end">
        <button type="button" class="btn" data-action="close-dialog">${t('cancel')}</button>
        <button class="btn btn-primary">${t('confirm')}</button>
      </div>
    </form>`;
  $('#dlg-day').showModal();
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
  } else if (loginStep.stage === 'sent') {
    account = `<p class="small">${t('emailSent')} <strong>${esc(loginStep.email)}</strong>.</p>
      <p class="small muted">${t('loginAndroid')}</p>
      <p class="small muted">${t('loginIphone')}</p>
      <form data-form="otp" class="row">
        <input class="input" name="code" autocomplete="one-time-code" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="${t('pastePlaceholder')}" required>
        <button class="btn btn-primary">${t('validate')}</button>
      </form>
      <button class="link" data-action="login-restart">${t('changeEmail')}</button>`;
  } else {
    account = `<p class="small muted">${t('loginIntro')}</p>
      <form data-form="login" class="row">
        <input class="input" name="email" type="email" autocomplete="email" placeholder="you@example.com" required>
        <button class="btn btn-primary">${t('sendLink')}</button>
      </form>`;
  }

  const welcome = !state.meta.welcomeDone && !session && syncEnabled();
  $('#settings-body').innerHTML = `
    <div class="sheet-head">
      <h2>${welcome ? t('welcome') : t('settings')}</h2>
      <button class="icon-btn" data-action="close-dialog" aria-label="${t('close')}">${ICON.close}</button>
    </div>
    <h3 class="section-title">${t('theme')}</h3>
    <div class="segmented" role="group" aria-label="${t('theme')}">
      ${['light', 'dark', 'system'].map((v) => `<button data-action="theme" data-value="${v}" class="${THEME === v ? 'on' : ''}">${t('theme' + capitalize(v))}</button>`).join('')}
    </div>
    <h3 class="section-title">${t('language')}</h3>
    <div class="segmented" role="group" aria-label="${t('language')}">
      <button data-action="lang" data-lang="en" class="${LANG === 'en' ? 'on' : ''}">English</button>
      <button data-action="lang" data-lang="fr" class="${LANG === 'fr' ? 'on' : ''}">Français</button>
    </div>
    <h3 class="section-title">${t('accountSync')}</h3>
    ${account}
    ${welcome ? `<button class="btn btn-ghost full" data-action="continue-local">${t('continueWithout')}</button>` : `
    <h3 class="section-title">${t('backup')}</h3>
    <p class="muted small">${t('backupDesc')}</p>
    <button class="btn" data-action="export">${t('export')}</button>
    <p class="muted small about tnum">${t('appName')} · ${t('version')} ${APP_VERSION}</p>`}`;
}

async function sendMagicLink(email) {
  const redirect = location.origin + location.pathname;
  const { error } = await sb.auth.signInWithOtp({ email, options: { emailRedirectTo: redirect } });
  if (error) { toast(`${t('error')} : ${error.message}`); return; }
  loginStep = { stage: 'sent', email };
  renderSettings();
}

/**
 * Connexion sans ouvrir le lien dans le navigateur : code à 6 chiffres, ou
 * lien de l'email collé tel quel (on en extrait le jeton). Indispensable
 * sur iPhone, où l'app installée ne partage pas la session de Safari.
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
   8b. PLANIFICATION : tâches ponctuelles et vue Semaine
   Les tâches ont leur propre statut (fait / pas fait) et ne comptent
   jamais dans le taux de réalisation des objectifs.
   ===================================================================== */
const tasksOf = (day) => state.tasks.filter((x) => x.date === day).sort((a, b) =>
  (a.heure || '99:99').localeCompare(b.heure || '99:99') || a.ordre - b.ordre || (a.created_at || '').localeCompare(b.created_at || ''));

function addTask(day, titre, heure) {
  titre = titre.trim();
  if (!titre) return;
  const x = { id: uuid(), date: day, titre, heure: heure || null, done: false, ordre: tasksOf(day).length, created_at: new Date().toISOString() };
  state.tasks.push(x);
  queue('tasks', 'upsert', x);
  commit();
}

function toggleTask(id) {
  const x = state.tasks.find((k) => k.id === id);
  if (!x) return;
  x.done = !x.done;
  queue('tasks', 'upsert', x);
  commit();
}

function deleteTask(id) {
  state.tasks = state.tasks.filter((k) => k.id !== id);
  queue('tasks', 'delete', { id });
  commit();
}

/** Une ligne de tâche (case + heure + titre + suppression). */
function taskRow(x, compact = false) {
  return `<li class="task ${x.done ? 'done' : ''}">
    <button class="task-check" data-action="task-toggle" data-id="${x.id}" role="checkbox" aria-checked="${x.done}">
      <span class="box">${ICON.check}</span>
      ${x.heure ? `<span class="task-time tnum">${esc(x.heure)}</span>` : ''}
      <span class="task-title">${esc(x.titre)}</span>
    </button>
    ${compact ? '' : `<button class="icon-btn sm row-action" data-action="task-delete" data-id="${x.id}" aria-label="${t('deleteTask')}">${ICON.close}</button>`}
  </li>`;
}

function renderTasksBlock(day) {
  const list = tasksOf(day);
  const done = list.filter((x) => x.done).length;
  return `<section class="block">
    <div class="block-head"><span class="label">${t('tasks')}</span>${list.length ? `<span class="muted small tnum">${t('tasksDone', done, list.length)}</span>` : ''}</div>
    ${list.length ? `<ul class="tasks">${list.map((x) => taskRow(x)).join('')}</ul>` : ''}
    <form class="add-form task-form" data-form="add-task" data-day="${day}">
      <input class="input" name="titre" placeholder="${t('taskPlaceholder')}" maxlength="120" autocomplete="off" enterkeyhint="done">
      <input class="input time" name="heure" type="time" aria-label="${t('time')}">
      <button class="btn">${t('addTask')}</button>
    </form>
  </section>`;
}

/** Numéro de semaine ISO 8601. */
function isoWeek(day) {
  const d = parseDk(day);
  d.setDate(d.getDate() + 3 - ((d.getDay() + 6) % 7));
  const w1 = new Date(d.getFullYear(), 0, 4);
  return 1 + Math.round(((d - w1) / 86400000 - 3 + ((w1.getDay() + 6) % 7)) / 7);
}

/* ---------- Vue Semaine ---------- */
function renderWeek() {
  const start = weekStart(ui.day);
  const end = addDays(start, 6);
  const today = todayKey();
  const fmtShort = (s) => parseDk(s).toLocaleDateString(t('locale'), { day: 'numeric', month: 'short' });
  const isCurrent = start === weekStart(today);

  const cols = [];
  for (let i = 0; i < 7; i++) {
    const day = addDays(start, i);
    const future = day > today;
    const st = dayStats(day);
    const rate = st.excused ? t('excused') : future ? (st.total ? t('plannedDay') : '') : st.total ? `${Math.round((st.score / st.total) * 100)}%` : '';
    const goals = state.goals.filter((g) => !g.archived_at && goalVisibleOn(g, day))
      .sort((a, b) => (findMoment(a.moment_id)?.ordre ?? 99) - (findMoment(b.moment_id)?.ordre ?? 99) || a.ordre - b.ordre);
    const goalRows = goals.map((g) => {
      const done = fracOf(g, day) >= 1 - EPS;
      const extra = isNumber(g) && !future ? ` <span class="faint tnum">${fmt(valueOf(g, day))}/${fmt(g.cible)}</span>` : '';
      return `<li class="wk-goal ${done ? 'done' : ''}">
        <button data-action="toggle-day" data-id="${g.id}" data-day="${day}" ${future ? 'disabled' : ''} role="checkbox" aria-checked="${done}">
          <span class="box">${ICON.check}</span><span class="wk-name">${esc(g.nom)}${extra}</span>
        </button></li>`;
    }).join('');
    const tasks = tasksOf(day);
    const note = dayInfo(day)?.note;
    cols.push(`<div class="wk-day ${day === today ? 'today' : ''} ${future ? 'future' : ''} ${st.excused ? 'excused' : ''}">
      <button class="wk-head" data-action="go-day" data-day="${day}">
        <span class="wk-dow">${t('dayShort')[i]}</span>
        <span class="wk-date tnum">${parseDk(day).getDate()}</span>
        <span class="wk-rate tnum">${rate}</span>
      </button>
      ${workoutsOn(day).map(workoutLine).join('')}
      ${tasks.length ? `<ul class="tasks compact">${tasks.map((x) => taskRow(x, true)).join('')}</ul>` : ''}
      ${ui.addingTaskDay === day
        ? `<form class="wk-task-form" data-form="add-task" data-day="${day}">
            <input class="input" name="titre" placeholder="${t('taskPlaceholder')}" maxlength="120" autocomplete="off" enterkeyhint="done">
            <div class="wk-task-row"><input class="input time" name="heure" type="time" aria-label="${t('time')}"><button class="btn btn-sm">${t('addTask')}</button></div>
          </form>`
        : `<button class="add-btn sm" data-action="wk-add-task" data-day="${day}">${ICON.plus}${t('addTaskShort')}</button>`}
      ${goalRows ? `<ul class="wk-goals">${goalRows}</ul>` : ''}
      ${note ? `<div class="wk-note">${esc(note)}</div>` : ''}
    </div>`);
  }

  $('#view-week').innerHTML = `
    <div class="view-head">
      <button class="icon-btn" data-action="prev-week" aria-label="‹">${ICON.left}</button>
      <div class="view-title">
        <div class="eyebrow">${t('weekNo', isoWeek(start))}${isCurrent ? '' : ` · <button class="link" data-action="this-week">${t('currentWeek')}</button>`}</div>
        <h2>${fmtShort(start)} – ${fmtShort(end)}</h2>
      </div>
      <button class="icon-btn" data-action="next-week" aria-label="›">${ICON.right}</button>
    </div>
    <div class="wk-grid">${cols.join('')}</div>`;

  if (ui.addingTaskDay) $('.wk-task-form input')?.focus();
}

/* =====================================================================
   8c. MODULE SALLE DE SPORT
   Séance = date, type, durée, note ; séries = répétitions × charge (kg)
   pour un exercice de la bibliothèque. Enregistrer une séance réalisée
   coche l'objectif relié au module (« Salle de sport »).
   ===================================================================== */
const GROUPS = ['chest', 'back', 'shoulders', 'arms', 'legs', 'core', 'other'];
const groupName = (g) => t('groups')[g] || g;
const findExercise = (id) => state.exercises.find((e) => e.id === id);
const liveExercises = () => state.exercises.filter((e) => !e.archived_at)
  .sort((a, b) => GROUPS.indexOf(a.groupe) - GROUPS.indexOf(b.groupe) || a.nom.localeCompare(b.nom));
const sortedTypes = () => [...state.workout_types].sort(byOrder);
const typeName = (id) => state.workout_types.find((x) => x.id === id)?.nom || t('noType');
const gymGoals = () => state.goals.filter((g) => g.module === 'gym' && !g.archived_at);
const setsOf = (wid) => state.workout_sets.filter((s) => s.workout_id === wid).sort((a, b) => a.ex_ordre - b.ex_ordre || a.set_ordre - b.set_ordre);
const workoutsOn = (day) => state.workouts.filter((w) => w.date === day).sort((a, b) => (a.created_at || '').localeCompare(b.created_at || ''));
const doneWorkouts = () => state.workouts.filter((w) => w.statut === 'done' && w.date <= todayKey())
  .sort((a, b) => a.date.localeCompare(b.date) || (a.created_at || '').localeCompare(b.created_at || ''));
const setVolume = (s) => (Number(s.reps) || 0) * (Number(s.kg) || 0);
const workoutVolume = (wid) => setsOf(wid).reduce((sum, s) => sum + setVolume(s), 0);
/** 1RM estimé (formule d'Epley). */
const e1rm = (kg, reps) => (!kg || !reps ? 0 : reps <= 1 ? kg : kg * (1 + reps / 30));

/** Regroupe les séries d'une séance par exercice, dans l'ordre. */
function itemsOf(wid) {
  const items = [];
  for (const s of setsOf(wid)) {
    let it = items[items.length - 1];
    if (!it || it.exercise_id !== s.exercise_id || it.ex_ordre !== s.ex_ordre) {
      it = { exercise_id: s.exercise_id, ex_ordre: s.ex_ordre, sets: [] };
      items.push(it);
    }
    it.sets.push({ id: s.id, reps: s.reps, kg: s.kg });
  }
  return items;
}

/** Dernière séance réalisée d'un type donné (avant ou le jour donné). */
function lastWorkoutOfType(typeId, beforeDay, excludeId) {
  const list = doneWorkouts().filter((w) => w.id !== excludeId && w.type_id === typeId && w.date <= beforeDay && setsOf(w.id).length);
  return list[list.length - 1] || null;
}

/** Résumé d'une séance sur une ligne (vue jour, semaine, calendrier). */
function workoutLine(w) {
  const planned = w.statut === 'planned';
  const items = itemsOf(w.id);
  const bits = [typeName(w.type_id)];
  if (!planned) {
    if (w.duree_min) bits.push(`${w.duree_min} min`);
    if (items.length) bits.push(t('exN', items.length));
    const v = workoutVolume(w.id);
    if (v) bits.push(`${fmt(v, 0)} kg`);
  }
  return `<button class="wo-line ${planned ? 'planned' : ''}" data-action="gym-open" data-id="${w.id}">
    ${ICON.dumbbell}<span>${planned ? `<span class="faint">${t('plannedSession')} · </span>` : ''}${esc(bits.join(' · '))}</span>
    ${planned && w.date <= todayKey() ? `<span class="wo-start">${t('startSession')}</span>` : ''}
  </button>`;
}

/** Bloc « Entraînement » de la vue Jour. */
function renderTrainingBlock(day) {
  const wos = workoutsOn(day);
  if (!gymGoals().length && !wos.length) return '';
  const future = day > todayKey();
  return `<section class="block">
    <div class="block-head"><span class="label">${t('training')}</span>
      <button class="btn btn-sm" data-action="gym-new" data-day="${day}">${ICON.plus}${future ? t('planSession') : t('logSession')}</button>
    </div>
    ${wos.map(workoutLine).join('')}
  </section>`;
}

/** Relie automatiquement (une fois) l'objectif « Salle de sport » au journal. */
function autoLinkGym() {
  if (state.meta.gymLinked || !state.goals.length) return;
  state.meta.gymLinked = true;
  if (state.goals.some((g) => g.module === 'gym')) return;
  const g = state.goals.find((x) => !x.archived_at && /(salle de sport|gym|musculation|workout|fitness|sport)/i.test(x.nom));
  if (g) { g.module = 'gym'; queue('goals', 'upsert', g); }
  saveState();
}

/** Ajoute la bibliothèque et les types par défaut (dans la langue courante). */
function loadDefaultLibrary() {
  const typeNames = new Set(state.workout_types.map((x) => x.nom.toLowerCase()));
  t('defaultTypes').forEach((nom, i) => {
    if (typeNames.has(nom.toLowerCase())) return;
    const x = { id: uuid(), nom, ordre: state.workout_types.length + i };
    state.workout_types.push(x); queue('workout_types', 'upsert', x);
  });
  const exNames = new Set(liveExercises().map((x) => x.nom.toLowerCase()));
  for (const [nom, groupe] of t('defaultExercises')) {
    if (exNames.has(nom.toLowerCase())) continue;
    const x = { id: uuid(), nom, groupe, archived_at: null };
    state.exercises.push(x); queue('exercises', 'upsert', x);
  }
  commit();
}

/* ---------- Éditeur de séance (brouillon non enregistré tant qu'on ne valide pas) ---------- */
let draft = null;

/** Ouvre une séance existante, ou en crée une nouvelle pour un jour. */
function openWorkout({ id, day, typeId } = {}) {
  const today = todayKey();
  if (id) {
    const w = state.workouts.find((x) => x.id === id);
    if (!w) return;
    draft = {
      id: w.id, date: w.date, type_id: w.type_id, duree_min: w.duree_min, note: w.note || '',
      created_at: w.created_at, exists: true, wasPlanned: w.statut === 'planned',
      items: itemsOf(w.id).map((it) => ({ exercise_id: it.exercise_id, sets: it.sets.map((s) => ({ ...s })) })),
    };
    // Séance planifiée arrivée à échéance : pré-remplie avec la dernière séance du même type.
    if (draft.wasPlanned && draft.date <= today && !draft.items.length) fillFromLast(false);
  } else {
    const date = day || today;
    const last = doneWorkouts().pop();
    draft = {
      id: uuid(), date, type_id: typeId || last?.type_id || sortedTypes()[0]?.id || null,
      duree_min: null, note: '', created_at: new Date().toISOString(), exists: false, items: [],
    };
  }
  renderWorkoutEditor();
  if (!$('#dlg-workout').open) $('#dlg-workout').showModal();
}

/** Copie exercices et séries de la dernière séance du même type. */
function fillFromLast(notify = true) {
  const w = lastWorkoutOfType(draft.type_id, draft.date, draft.id);
  if (!w) { if (notify) toast(t('noPrevious')); return false; }
  draft.items = itemsOf(w.id).map((it) => ({ exercise_id: it.exercise_id, sets: it.sets.map((s) => ({ id: uuid(), reps: s.reps, kg: s.kg })) }));
  if (!draft.duree_min) draft.duree_min = w.duree_min;
  return true;
}

function renderWorkoutEditor() {
  if (!draft) return;
  const future = draft.date > todayKey();
  const types = sortedTypes();
  const exOptions = GROUPS.map((gr) => {
    const list = liveExercises().filter((e) => e.groupe === gr);
    return list.length ? `<optgroup label="${esc(groupName(gr))}">${list.map((e) => `<option value="${e.id}">${esc(e.nom)}</option>`).join('')}</optgroup>` : '';
  }).join('');
  const hasLast = !!lastWorkoutOfType(draft.type_id, draft.date, draft.id);

  const blocks = draft.items.map((it, i) => {
    const ex = findExercise(it.exercise_id);
    const rows = it.sets.map((s, j) => `<div class="set-row">
        <span class="set-n tnum">${j + 1}</span>
        <input class="input tnum" type="number" inputmode="numeric" min="0" step="1" data-set="${i}:${j}:reps" value="${s.reps ?? ''}" placeholder="0" aria-label="${t('reps')}">
        <span class="faint">×</span>
        <input class="input tnum" type="number" inputmode="decimal" min="0" step="any" data-set="${i}:${j}:kg" value="${s.kg ?? ''}" placeholder="0" aria-label="${t('kg')}">
        <span class="faint">${t('kg')}</span>
        <button type="button" class="icon-btn sm" data-action="wo-del-set" data-i="${i}" data-j="${j}" aria-label="${t('removeSet')}">${ICON.close}</button>
      </div>`).join('');
    return `<div class="ex-block">
      <div class="ex-head">
        <div><div class="ex-name">${esc(ex?.nom || '—')}</div><div class="faint small">${esc(groupName(ex?.groupe || 'other'))}</div></div>
        <div class="mini-actions">
          <button type="button" class="icon-btn sm" data-action="wo-move-ex" data-i="${i}" data-dir="-1" aria-label="${t('moveUp')}">${ICON.up}</button>
          <button type="button" class="icon-btn sm" data-action="wo-move-ex" data-i="${i}" data-dir="1" aria-label="${t('moveDown')}">${ICON.down}</button>
          <button type="button" class="icon-btn sm danger" data-action="wo-del-ex" data-i="${i}" aria-label="${t('removeExercise')}">${ICON.trash}</button>
        </div>
      </div>
      <div class="set-labels"><span>${t('set')}</span><span>${t('reps')}</span><span></span><span>${t('kg')}</span></div>
      ${rows}
      <button type="button" class="add-btn sm" data-action="wo-add-set" data-i="${i}">${ICON.plus}${t('addSet')}</button>
    </div>`;
  }).join('');

  $('#workout-body').innerHTML = `
    <div class="sheet-head">
      <h2>${future ? t('sessionPlannedTitle') : t('session')}</h2>
      <button class="icon-btn" data-action="close-dialog" aria-label="${t('close')}">${ICON.close}</button>
    </div>
    <div class="field-row three">
      <label><span class="label">${t('date')}</span><input class="input tnum" type="date" data-wd="date" value="${draft.date}"></label>
      <label><span class="label">${t('sessionType')}</span>
        <select class="input" data-wd="type_id">
          <option value="">${t('noType')}</option>
          ${types.map((x) => `<option value="${x.id}" ${x.id === draft.type_id ? 'selected' : ''}>${esc(x.nom)}</option>`).join('')}
        </select></label>
      <label><span class="label">${t('duration')}</span><input class="input tnum" type="number" inputmode="numeric" min="0" data-wd="duree_min" value="${draft.duree_min ?? ''}" placeholder="60"></label>
    </div>
    <button type="button" class="btn btn-sm full repeat" data-action="wo-repeat" ${hasLast ? '' : 'disabled'}>${ICON.repeat}${t('repeatLast', typeName(draft.type_id))}</button>
    <div class="ex-list">${blocks}</div>
    ${liveExercises().length
      ? `<select class="input add-ex" data-add-exercise aria-label="${t('chooseExercise')}"><option value="">${t('chooseExercise')}</option>${exOptions}</select>`
      : `<button type="button" class="btn full" data-action="gym-defaults">${t('loadDefaults')}</button>`}
    <textarea class="input note" data-wd="note" rows="2" maxlength="280" placeholder="${t('notePlaceholderSession')}">${esc(draft.note)}</textarea>
    <div class="row-end">
      ${draft.exists ? `<button type="button" class="btn btn-danger" data-action="wo-delete">${ICON.trash}${t('deleteSession')}</button><span class="spacer"></span>` : ''}
      <button type="button" class="btn" data-action="close-dialog">${t('cancel')}</button>
      <button type="button" class="btn btn-primary" data-action="wo-save">${t('save')}</button>
    </div>`;
}

/** Coche (ou décoche) les objectifs reliés au journal pour une date. */
function syncGymGoals(day) {
  const hasDone = state.workouts.some((w) => w.date === day && w.statut === 'done');
  if (day > todayKey()) return;
  for (const g of gymGoals()) {
    if (!goalExists(g, day)) continue;
    if (hasDone) {
      if (fracOf(g, day) >= 1 - EPS) continue;
      if (isNumber(g)) {
        const w = workoutsOn(day).find((x) => x.statut === 'done' && x.duree_min);
        const useDuration = w && /^min/i.test(g.unite || '');
        setCheckLocal(day, g.id, false, useDuration ? Math.max(valueOf(g, day), w.duree_min) : g.cible);
      } else setCheckLocal(day, g.id, true);
    } else {
      if (entryOf(day, g.id) == null) continue;
      setCheckLocal(day, g.id, false, 0);
    }
    queueCheck(day, g);
  }
}

/** Enregistre le brouillon : séance + remplacement de ses séries. */
function saveWorkout() {
  const d = draft;
  if (!d || !d.date) return;
  const statut = d.date > todayKey() ? 'planned' : 'done';
  const old = state.workouts.find((w) => w.id === d.id);
  const oldDate = old?.date;
  const w = { id: d.id, date: d.date, type_id: d.type_id || null, duree_min: d.duree_min ? Number(d.duree_min) : null, note: d.note.trim() || null, statut, created_at: d.created_at };
  if (old) Object.assign(old, w); else state.workouts.push(w);
  queue('workouts', 'upsert', w);

  // Nouvelles séries (on ignore les séries vides).
  const fresh = [];
  d.items.forEach((it, i) => {
    let j = 0;
    for (const s of it.sets) {
      const reps = s.reps === '' || s.reps == null ? null : Number(s.reps);
      const kg = s.kg === '' || s.kg == null ? null : Number(s.kg);
      if (!reps && !kg) continue;
      fresh.push({ id: s.id || uuid(), workout_id: d.id, exercise_id: it.exercise_id, ex_ordre: i, set_ordre: j++, reps, kg });
    }
  });
  const keep = new Set(fresh.map((s) => s.id));
  for (const s of setsOf(d.id)) if (!keep.has(s.id)) queue('workout_sets', 'delete', { id: s.id });
  state.workout_sets = state.workout_sets.filter((s) => s.workout_id !== d.id).concat(fresh);
  fresh.forEach((s) => queue('workout_sets', 'upsert', s));

  syncGymGoals(d.date);
  if (oldDate && oldDate !== d.date) syncGymGoals(oldDate);
  draft = null;
  $('#dlg-workout').close();
  toast(statut === 'done' ? t('sessionSaved') : t('sessionPlanned'));
  commit();
}

async function deleteWorkout() {
  const d = draft;
  if (!d) return;
  $('#dlg-workout').close();
  if (!(await ask(t('confirmDeleteSession')))) { draft = d; renderWorkoutEditor(); $('#dlg-workout').showModal(); return; }
  for (const s of setsOf(d.id)) queue('workout_sets', 'delete', { id: s.id });
  state.workout_sets = state.workout_sets.filter((s) => s.workout_id !== d.id);
  const old = state.workouts.find((w) => w.id === d.id);
  state.workouts = state.workouts.filter((w) => w.id !== d.id);
  queue('workouts', 'delete', { id: d.id });
  if (old) syncGymGoals(old.date);
  draft = null;
  commit();
}

/** Bouton « séance du jour » : ouvre la séance existante, ou en crée une. */
function openGymDay(day) {
  const list = workoutsOn(day);
  const w = list.find((x) => x.statut === 'done') || list[0];
  if (w) openWorkout({ id: w.id }); else openWorkout({ day });
}

/* ---------- Bibliothèque & types ---------- */
function addExercise(nom, groupe) {
  nom = nom.trim();
  if (!nom) return;
  if (liveExercises().some((e) => normName(e.nom) === normName(nom))) { toast(t('alreadyExists', nom)); return; }
  const x = { id: uuid(), nom, groupe: GROUPS.includes(groupe) ? groupe : 'other', archived_at: null };
  state.exercises.push(x);
  queue('exercises', 'upsert', x);
  commit();
}

function updateExercise(id, patch) {
  const x = findExercise(id);
  if (!x) return;
  Object.assign(x, patch);
  queue('exercises', 'upsert', x);
  commit();
}

async function deleteExercise(id) {
  const x = findExercise(id);
  if (!x || !(await ask(t('confirmDeleteExercise', x.nom)))) return;
  updateExercise(id, { archived_at: new Date().toISOString() });
}

function addType(nom) {
  nom = nom.trim();
  if (!nom) return;
  const list = sortedTypes();
  if (list.some((x) => normName(x.nom) === normName(nom))) { toast(t('alreadyExists', nom)); return; }
  const x = { id: uuid(), nom, ordre: list.length ? list[list.length - 1].ordre + 1 : 0 };
  state.workout_types.push(x);
  queue('workout_types', 'upsert', x);
  commit();
}

function renameType(id, nom) {
  const x = state.workout_types.find((k) => k.id === id);
  nom = nom.trim();
  if (!x || !nom || x.nom === nom) { render(); return; }
  x.nom = nom;
  queue('workout_types', 'upsert', x);
  commit();
}

async function deleteType(id) {
  const x = state.workout_types.find((k) => k.id === id);
  if (!x || !(await ask(t('confirmDeleteType', x.nom)))) return;
  state.workout_types = state.workout_types.filter((k) => k.id !== id);
  state.workouts.forEach((w) => { if (w.type_id === id) w.type_id = null; });
  queue('workout_types', 'delete', { id });
  commit();
}

/* ---------- Graphiques SVG faits main ---------- */
const CH = { w: 420, h: 160, l: 40, r: 10, t: 10, b: 22 };

/** Graduations « rondes » pour un axe de 0 (ou min) à max. */
function niceTicks(min, max, n = 3) {
  if (max <= min) max = min + 1;
  const raw = (max - min) / n;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((k) => k * mag).find((k) => k >= raw);
  const lo = Math.floor(min / step) * step;
  const ticks = [];
  for (let v = lo; v <= max + step * 0.001; v += step) ticks.push(+v.toFixed(6));
  if (ticks[ticks.length - 1] < max) ticks.push(ticks[ticks.length - 1] + step);
  return ticks;
}

/** Axes + grille horizontale ; renvoie les fonctions d'échelle. */
function chartFrame(yTicks, xLabels) {
  const { w, h, l, r, t: top, b } = CH;
  const y0 = yTicks[0], y1 = yTicks[yTicks.length - 1];
  const sy = (v) => top + (h - top - b) * (1 - (v - y0) / (y1 - y0 || 1));
  let g = yTicks.map((v) => `<line class="ch-grid" x1="${l}" x2="${w - r}" y1="${sy(v)}" y2="${sy(v)}"/>
    <text class="ch-label" x="${l - 6}" y="${sy(v) + 3}" text-anchor="end">${fmt(v, 0)}</text>`).join('');
  g += xLabels.map(([x, txt, anchor = 'middle']) => `<text class="ch-label" x="${x}" y="${h - 5}" text-anchor="${anchor}">${esc(txt)}</text>`).join('');
  return { sy, g };
}

/** Courbe dans le temps (points datés) ; le record est entouré. */
function lineChart(points, { highlightMax = true } = {}) {
  if (points.length < 2) return `<p class="muted small chart-empty">${t('noChartData')}</p>`;
  const { w, l, r } = CH;
  const xs = points.map((p) => parseDk(p.date).getTime());
  const x0 = Math.min(...xs), x1 = Math.max(...xs);
  const sx = (x) => l + (w - l - r) * ((x - x0) / (x1 - x0 || 1));
  const vals = points.map((p) => p.v);
  const lo = Math.min(...vals), hi = Math.max(...vals);
  const ticks = niceTicks(Math.max(0, lo - (hi - lo) * 0.15), hi);
  const short = (d) => parseDk(d).toLocaleDateString(t('locale'), { day: 'numeric', month: 'short' });
  const { sy, g } = chartFrame(ticks, [[l, short(points[0].date), 'start'], [w - r, short(points[points.length - 1].date), 'end']]);
  const path = points.map((p, i) => `${i ? 'L' : 'M'}${sx(xs[i]).toFixed(1)},${sy(p.v).toFixed(1)}`).join('');
  const maxI = vals.lastIndexOf(hi);
  const dots = points.map((p, i) => `<circle class="ch-dot" cx="${sx(xs[i])}" cy="${sy(p.v)}" r="2.2"><title>${short(p.date)} · ${fmt(p.v)}</title></circle>`).join('');
  const pr = highlightMax ? `<circle class="ch-pr" cx="${sx(xs[maxI])}" cy="${sy(hi)}" r="5"/>` : '';
  return `<svg class="chart" viewBox="0 0 ${CH.w} ${CH.h}" role="img">${g}<path class="ch-line" d="${path}"/>${dots}${pr}</svg>`;
}

/** Barres datées (volume par séance) ou par catégorie (séances / semaine). */
function barChart(bars, { target = null } = {}) {
  if (!bars.length || bars.every((b) => !b.v)) return `<p class="muted small chart-empty">${t('noChartData')}</p>`;
  const { w, l, r } = CH;
  const hi = Math.max(...bars.map((b) => b.v), target || 0);
  const ticks = niceTicks(0, hi);
  const slot = (w - l - r) / bars.length;
  const bw = Math.max(2, Math.min(18, slot * 0.6));
  const labels = bars.map((b, i) => (b.label ? [l + slot * (i + 0.5), b.label] : null)).filter(Boolean);
  const { sy, g } = chartFrame(ticks, labels);
  const rects = bars.map((b, i) => {
    const x = l + slot * (i + 0.5) - bw / 2;
    const y = sy(b.v);
    return `<rect class="ch-bar ${b.muted ? 'muted' : ''}" x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(0, sy(0) - y).toFixed(1)}"><title>${esc(b.title || '')} · ${fmt(b.v)}</title></rect>`;
  }).join('');
  const tl = target ? `<line class="ch-target" x1="${l}" x2="${w - r}" y1="${sy(target)}" y2="${sy(target)}"/>` : '';
  return `<svg class="chart" viewBox="0 0 ${CH.w} ${CH.h}" role="img">${g}${rects}${tl}</svg>`;
}

/** Données par exercice : par séance, charge max et volume ; records. */
function exerciseHistory(exId) {
  const rows = [];
  let best = { kg: 0, reps: 0, date: null }, best1 = { v: 0, date: null };
  for (const w of doneWorkouts()) {
    const sets = setsOf(w.id).filter((s) => s.exercise_id === exId);
    if (!sets.length) continue;
    const maxKg = Math.max(...sets.map((s) => Number(s.kg) || 0));
    const vol = sets.reduce((a, s) => a + setVolume(s), 0);
    rows.push({ date: w.date, maxKg, vol });
    for (const s of sets) {
      const kg = Number(s.kg) || 0;
      if (kg > best.kg || (kg === best.kg && (s.reps || 0) > best.reps)) best = { kg, reps: s.reps || 0, date: w.date };
      const e = e1rm(kg, Number(s.reps) || 0);
      if (e > best1.v) best1 = { v: e, date: w.date };
    }
  }
  return { rows, best, best1 };
}

/** « 80 kg × 8 », ou « 14 rép. » pour un exercice au poids du corps. */
const loadText = (b) => (b.kg ? `${fmt(b.kg)} kg${b.reps ? ` <span class="faint">× ${b.reps}</span>` : ''}` : b.reps ? `${b.reps} ${t('reps').toLowerCase()}` : '—');

/* ---------- Vue Sport ---------- */
function renderGym() {
  const today = todayKey();
  const done = doneWorkouts();
  const planned = state.workouts.filter((w) => w.statut === 'planned' && w.date >= addDays(today, -7)).sort((a, b) => a.date.localeCompare(b.date));
  const recent = done.slice(-8).reverse();
  const shortDate = (d) => capitalize(parseDk(d).toLocaleDateString(t('locale'), { weekday: 'short', day: 'numeric', month: 'short' }));
  const sessionRow = (w) => {
    const items = itemsOf(w.id);
    const vol = workoutVolume(w.id);
    return `<button class="list-row" data-action="gym-open" data-id="${w.id}">
      <span class="list-main"><span class="list-title">${esc(typeName(w.type_id))}</span><span class="muted small tnum">${shortDate(w.date)}${w.duree_min ? ` · ${w.duree_min} min` : ''}</span></span>
      <span class="list-side tnum">${w.statut === 'planned' ? `<span class="faint">${t('plannedSession')}</span>` : `${t('exN', items.length)}<br><span class="faint">${fmt(vol, 0)} kg</span>`}</span>
    </button>`;
  };

  // Exercice sélectionné pour la progression : par défaut le plus fréquent.
  const usage = new Map();
  for (const s of state.workout_sets) usage.set(s.exercise_id, (usage.get(s.exercise_id) || 0) + 1);
  const withData = state.exercises.filter((e) => usage.has(e.id)).sort((a, b) => usage.get(b.id) - usage.get(a.id));
  if (!ui.gymExercise || !usage.has(ui.gymExercise)) ui.gymExercise = withData[0]?.id || null;
  const hist = ui.gymExercise ? exerciseHistory(ui.gymExercise) : null;
  const short = (d) => parseDk(d).toLocaleDateString(t('locale'), { day: 'numeric', month: 'short' });

  // Records personnels (récents = 30 derniers jours, signalés discrètement).
  const recordRows = withData.slice().sort((a, b) => GROUPS.indexOf(a.groupe) - GROUPS.indexOf(b.groupe) || a.nom.localeCompare(b.nom)).map((e) => {
    const { best, best1 } = exerciseHistory(e.id);
    const fresh = best.date && best.date >= addDays(today, -30);
    return `<div class="rec-row ${e.id === ui.gymExercise ? 'sel' : ''}">
      <button class="rec-name" data-action="gym-select-ex" data-id="${e.id}"><span>${esc(e.nom)}${fresh ? ` <span class="badge accent">${t('recent')}</span>` : ''}</span><span class="faint small">${esc(groupName(e.groupe))}</span></button>
      <span class="tnum">${loadText(best)}</span>
      <span class="tnum">${best1.v ? `${fmt(best1.v, 0)} kg` : '—'}</span>
    </div>`;
  }).join('');

  // Séances par semaine (12 dernières semaines).
  const ws = weekStart(today);
  const weeks = [];
  for (let i = 11; i >= 0; i--) {
    const s = addDays(ws, -7 * i), e = addDays(s, 6);
    const n = done.filter((w) => w.date >= s && w.date <= e).length;
    weeks.push({ v: n, label: i % 3 === 0 ? `${t('week').charAt(0)}${isoWeek(s)}` : '', title: `${t('weekNo', isoWeek(s))}`, muted: i === 0 });
  }
  const weeklyTarget = gymGoals().find(isWeekly)?.fois_semaine || null;

  // Volume par groupe musculaire sur le mois sélectionné.
  const { y, m } = ui.month;
  const mStart = dk(new Date(y, m, 1)), mEnd = dk(new Date(y, m + 1, 0));
  const groupVol = Object.fromEntries(GROUPS.map((g) => [g, 0]));
  for (const w of done) {
    if (w.date < mStart || w.date > mEnd) continue;
    for (const s of setsOf(w.id)) groupVol[findExercise(s.exercise_id)?.groupe || 'other'] += setVolume(s);
  }
  const gMax = Math.max(...Object.values(groupVol));
  const groupBars = GROUPS.filter((g) => groupVol[g] > 0).sort((a, b) => groupVol[b] - groupVol[a]).map((g) => `<div class="wd-row wide">
      <span class="wd-name">${esc(groupName(g))}</span>
      <span class="wd-bar"><span style="width:${Math.round((groupVol[g] / gMax) * 100)}%"></span></span>
      <span class="wd-val tnum">${fmt(groupVol[g], 0)} kg</span>
    </div>`).join('');

  const exSelect = withData.length ? `<select class="input" data-gym-exercise aria-label="${t('exerciseLabel')}">${withData.map((e) => `<option value="${e.id}" ${e.id === ui.gymExercise ? 'selected' : ''}>${esc(e.nom)}</option>`).join('')}</select>` : '';

  const library = liveExercises();
  const libRows = library.map((e) => `<div class="lib-row">
      <input class="input" data-ex-rename="${e.id}" value="${esc(e.nom)}" aria-label="${t('exerciseName')}" enterkeyhint="done">
      <select class="input" data-ex-group="${e.id}" aria-label="${t('muscleGroup')}">${GROUPS.map((g) => `<option value="${g}" ${g === e.groupe ? 'selected' : ''}>${esc(groupName(g))}</option>`).join('')}</select>
      <button class="icon-btn sm danger" data-action="ex-delete" data-id="${e.id}" aria-label="${t('delete')}">${ICON.trash}</button>
    </div>`).join('');
  const typeRows = sortedTypes().map((x) => `<div class="lib-row two">
      <input class="input" data-type-rename="${x.id}" value="${esc(x.nom)}" aria-label="${t('typeName')}" enterkeyhint="done">
      <button class="icon-btn sm danger" data-action="type-delete" data-id="${x.id}" aria-label="${t('delete')}">${ICON.trash}</button>
    </div>`).join('');

  $('#view-gym').innerHTML = `
    <div class="view-head">
      <span></span>
      <div class="view-title"><div class="eyebrow">${t('training')}</div><h2>${t('gymTitle')}</h2></div>
      <span></span>
    </div>
    <div class="gym-grid">
      <div class="gym-a">
        <div class="row gym-actions">
          <button class="btn btn-primary" data-action="gym-new" data-day="${today}">${ICON.plus}${t('newSession')}</button>
          <button class="btn" data-action="gym-plan">${t('planSession')}</button>
        </div>
        ${planned.length ? `<h3 class="section-title">${t('upcomingSessions')}</h3><div class="card list">${planned.map(sessionRow).join('')}</div>` : ''}
        <h3 class="section-title">${t('recentSessions')}</h3>
        <div class="card list">${recent.length ? recent.map(sessionRow).join('') : `<p class="muted small">${t('noSessions')}</p>`}</div>
      </div>

      <div class="gym-b">
        <h3 class="section-title">${t('library')}</h3>
        <div class="card">
          ${library.length ? `<div class="lib">${libRows}</div>` : `<p class="muted small">${t('emptyLibrary')}</p><button class="btn full" data-action="gym-defaults">${t('loadDefaults')}</button>`}
          <form class="lib-row add" data-form="add-exercise">
            <input class="input" name="nom" placeholder="${t('exerciseName')}" maxlength="60" autocomplete="off">
            <select class="input" name="groupe" aria-label="${t('muscleGroup')}">${GROUPS.map((g) => `<option value="${g}">${esc(groupName(g))}</option>`).join('')}</select>
            <button class="icon-btn sm" aria-label="${t('addBtn')}">${ICON.plus}</button>
          </form>
        </div>

        <h3 class="section-title">${t('types')}</h3>
        <div class="card">
          <div class="lib">${typeRows}</div>
          <form class="lib-row two add" data-form="add-type">
            <input class="input" name="nom" placeholder="${t('typeName')}" maxlength="40" autocomplete="off">
            <button class="icon-btn sm" aria-label="${t('addBtn')}">${ICON.plus}</button>
          </form>
        </div>
      </div>

      <div class="gym-c">
        <h3 class="section-title first">${t('progress')}</h3>
        <div class="card">
          ${exSelect}
          ${hist ? `
            <div class="pr-line">
              <div><div class="label">${t('maxKg')}</div><div class="kpi tnum">${loadText(hist.best)}</div><div class="faint small tnum">${hist.best.date ? short(hist.best.date) : ''}</div></div>
              <div><div class="label">${t('e1rm')}</div><div class="kpi tnum">${hist.best1.v ? `${fmt(hist.best1.v, 0)} kg` : '—'}</div><div class="faint small tnum">${hist.best1.date ? short(hist.best1.date) : ''}</div></div>
            </div>
            <div class="chart-title label">${t('maxLoad')}</div>
            ${lineChart(hist.rows.map((r) => ({ date: r.date, v: r.maxKg })))}
            <div class="chart-title label">${t('volumeKg')}</div>
            ${barChart(hist.rows.slice(-24).map((r) => ({ v: r.vol, title: short(r.date) })))}`
          : `<p class="muted small">${t('noChartData')}</p>`}
        </div>

        <h3 class="section-title">${t('records')}</h3>
        <div class="card list">
          ${recordRows ? `<div class="rec-row head label"><span>${t('exerciseLabel')}</span><span>${t('maxKg')}</span><span>${t('e1rm')}</span></div>${recordRows}` : `<p class="muted small">${t('noChartData')}</p>`}
        </div>

        <h3 class="section-title">${t('sessionsPerWeek')}</h3>
        <div class="card">${barChart(weeks, { target: weeklyTarget })}</div>

        <h3 class="section-title">${t('groupVolume', `${monthName(m).toLowerCase()} ${y}`)}</h3>
        <div class="card wd">${groupBars || `<p class="muted small">${t('noChartData')}</p>`}</div>
      </div>
    </div>`;
}

/* =====================================================================
   9. ÉVÉNEMENTS + DÉMARRAGE
   ===================================================================== */
function setTab(tab) {
  ui.tab = tab;
  document.body.dataset.tab = tab;
  document.querySelectorAll('.tab').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
  // Sur PC, Jour / Mois / Stats forment la « vue d'ensemble » (3 colonnes).
  const group = (x) => (['today', 'calendar', 'stats'].includes(x) ? 'overview' : x);
  document.querySelectorAll('.desk-nav button').forEach((b) => b.classList.toggle('on', group(b.dataset.tab) === group(tab)));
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
    case 'set-module': updateGoal(id, { module: value === 'gym' ? 'gym' : null }); break;
    case 'set-freq': setFrequency(id, value); break;
    case 'set-times': updateGoal(id, { fois_semaine: Number(value), jours_actifs: null }); break;
    case 'days-toggle': toggleGoalDay(id, Number(btn.dataset.day)); break;

    case 'moment-up': moveMoment(id, -1); break;
    case 'moment-down': moveMoment(id, 1); break;
    case 'moment-delete': deleteMoment(id); break;

    case 'open-day': setDay(btn.dataset.day); break;
    case 'go-day': ui.addingTaskDay = null; setDay(btn.dataset.day); setTab('today'); break;
    case 'prev-month': shiftMonth(-1); break;
    case 'next-month': shiftMonth(1); break;
    case 'this-month': { const n = new Date(); ui.month = { y: n.getFullYear(), m: n.getMonth() }; render(); break; }

    case 'tab': setTab(btn.dataset.tab); break;

    // Planification
    case 'toggle-day': toggleCheck(id, btn.dataset.day); break;
    case 'task-toggle': toggleTask(id); break;
    case 'task-delete': deleteTask(id); break;
    case 'wk-add-task': ui.addingTaskDay = btn.dataset.day; render(); break;
    case 'prev-week': setDay(addDays(ui.day, -7)); break;
    case 'next-week': setDay(addDays(ui.day, 7)); break;
    case 'this-week': setDay(todayKey()); break;

    // Sport
    case 'gym-open': openWorkout({ id }); break;
    case 'gym-new': openWorkout({ day: btn.dataset.day }); break;
    case 'gym-day': openGymDay(btn.dataset.day); break;
    case 'gym-plan': openWorkout({ day: addDays(todayKey(), 1) }); break;
    case 'gym-defaults': loadDefaultLibrary(); if (draft) renderWorkoutEditor(); break;
    case 'gym-select-ex': ui.gymExercise = id; render(); break;
    case 'ex-delete': deleteExercise(id); break;
    case 'type-delete': deleteType(id); break;
    case 'wo-repeat': if (fillFromLast()) renderWorkoutEditor(); break;
    case 'wo-add-set': {
      const it = draft.items[Number(btn.dataset.i)];
      const prev = it.sets[it.sets.length - 1];
      it.sets.push({ id: uuid(), reps: prev?.reps ?? null, kg: prev?.kg ?? null });
      renderWorkoutEditor();
      break;
    }
    case 'wo-del-set': draft.items[Number(btn.dataset.i)].sets.splice(Number(btn.dataset.j), 1); renderWorkoutEditor(); break;
    case 'wo-del-ex': draft.items.splice(Number(btn.dataset.i), 1); renderWorkoutEditor(); break;
    case 'wo-move-ex': {
      const i = Number(btn.dataset.i), j = i + Number(btn.dataset.dir);
      if (j >= 0 && j < draft.items.length) { [draft.items[i], draft.items[j]] = [draft.items[j], draft.items[i]]; renderWorkoutEditor(); }
      break;
    }
    case 'wo-save': saveWorkout(); break;
    case 'wo-delete': deleteWorkout(); break;
    case 'lang': setLang(btn.dataset.lang); break;
    case 'theme': setTheme(value); break;
    case 'seed-defaults': if (seedIfEmpty()) commit(); break;
    case 'continue-local': $('#dlg-settings').close(); if (seedIfEmpty()) commit(); break;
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
    addTask(form.dataset.day, titre, form.heure.value);
    if (form.closest('#view-today')) $('#view-today .task-form input[name=titre]')?.focus();
  } else if (kind === 'add-exercise') {
    addExercise(form.nom.value, form.groupe.value);
  } else if (kind === 'add-type') {
    addType(form.nom.value);
  } else if (kind === 'excuse') {
    const raison = form.raison.value.trim();
    $('#dlg-day').close();
    updateDay(form.dataset.day, { excuse: true, raison: raison || null });
  } else if (kind === 'login') {
    sendMagicLink(form.email.value.trim());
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
  else if (d.goalCible) { const v = Number(String(el.value).replace(',', '.')); if (v > 0) updateGoal(d.goalCible, { cible: v }); else render(); }
  else if (d.goalUnite) updateGoal(d.goalUnite, { unite: el.value.trim() || null });
  else if (d.exRename) { const v = el.value.trim(); if (v && v !== findExercise(d.exRename)?.nom) updateExercise(d.exRename, { nom: v }); else render(); }
  else if (d.exGroup) updateExercise(d.exGroup, { groupe: el.value });
  else if (d.typeRename) renameType(d.typeRename, el.value);
  else if (d.gymExercise != null && el.matches('[data-gym-exercise]')) { ui.gymExercise = el.value; render(); }
  else if (el.matches('[data-add-exercise]') && draft) {
    if (el.value) { draft.items.push({ exercise_id: el.value, sets: [{ id: uuid(), reps: null, kg: null }] }); renderWorkoutEditor(); }
  } else if (d.wd && draft) {
    draft[d.wd] = d.wd === 'type_id' ? (el.value || null) : el.value;
    if (d.wd === 'date' || d.wd === 'type_id') renderWorkoutEditor();
  }
  else if (d.noteDay) {
    const note = el.value.trim();
    if ((dayInfo(d.noteDay)?.note || '') !== note) updateDay(d.noteDay, { note: note || null });
  }
});

/** Saisie dans l'éditeur de séance : mise à jour du brouillon sans ré-afficher. */
document.addEventListener('input', (e) => {
  const el = e.target;
  if (!draft) return;
  if (el.dataset.set) {
    const [i, j, f] = el.dataset.set.split(':');
    draft.items[Number(i)].sets[Number(j)][f] = el.value === '' ? null : Number(el.value);
  } else if (el.dataset.wd === 'note' || el.dataset.wd === 'duree_min') {
    draft[el.dataset.wd] = el.value;
  }
});

document.addEventListener('keydown', (e) => {
  const el = e.target;
  if (el.tagName !== 'INPUT') return;
  const d = el.dataset;
  if (e.key === 'Enter' && (d.renameGoal || d.renameMoment || d.valueGoal || d.goalCible || d.goalUnite || d.exRename || d.typeRename)) { e.preventDefault(); el.blur(); }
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
$('#dlg-workout').addEventListener('close', () => { draft = null; });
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

/* ---------- Démarrage ---------- */
applyTheme();
window.matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', () => { if (THEME === 'system') applyTheme(); });
autoLinkGym();
saveState();
setTab('today');
render();
initSupabase().catch((e) => { console.error(e); setSyncStatus('error', 'stError', e.message); });

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(console.warn));
}
