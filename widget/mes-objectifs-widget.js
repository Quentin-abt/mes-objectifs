// =====================================================================
// Mes Objectifs — widget iPhone (app « Scriptable », gratuite sur l'App Store)
// ---------------------------------------------------------------------
// Affiche le taux du jour, une barre de progression et les objectifs restants.
// Installation : voir README (section « Widget iPhone »).
//
// 1. Renseignez votre email et votre mot de passe de l'app ci-dessous
//    (le mot de passe défini dans Réglages → Mot de passe).
// 2. Le script se connecte à votre base Supabase (en lecture seule).
// =====================================================================

const EMAIL = 'votre@email.com';        // ← votre email
const PASSWORD = 'votre-mot-de-passe';  // ← votre mot de passe de l'app

const SUPABASE_URL = 'https://ypphvddlswynoaugexlu.supabase.co';
const SUPABASE_KEY = 'sb_publishable_FQWXmHmVMDis6zjrnm7ZPg_aHzxvdVa'; // clé publique
const APP_URL = 'https://quentin-abt.github.io/mes-objectifs/';

// ---------------------------------------------------------------------
// Calcul du jour (mêmes règles que l'app)
// ---------------------------------------------------------------------
const pad = (n) => String(n).padStart(2, '0');
const dk = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const isoWeekday = (s) => { const [y, m, d] = s.split('-').map(Number); return ((new Date(y, m - 1, d).getDay() + 6) % 7) + 1; };

/**
 * goals, checks (du jour), days (du jour) → { score, total, full, remaining, excused }
 * Un objectif compte aujourd'hui s'il existe, n'est pas hebdomadaire, est prévu
 * ce jour de la semaine et n'est pas marqué « repos ».
 */
function computeToday(goals, checks, days, today) {
  const byGoal = new Map(checks.filter((c) => c.date === today && c.checked).map((c) => [c.goal_id, c]));
  const excused = days.some((d) => d.date === today && d.excuse);
  let score = 0, total = 0, full = 0;
  const remaining = [];
  const sorted = [...goals].sort((a, b) => (a.ordre ?? 0) - (b.ordre ?? 0));
  for (const g of sorted) {
    if (dk(new Date(g.created_at)) > today) continue;
    if (g.archived_at && dk(new Date(g.archived_at)) <= today) continue;
    if (g.fois_semaine) continue;
    if (Array.isArray(g.jours_actifs) && g.jours_actifs.length && !g.jours_actifs.map(Number).includes(isoWeekday(today))) continue;
    const c = byGoal.get(g.id);
    if (c && Number(c.valeur) === -1) continue; // jour de repos
    const num = g.type === 'number' && Number(g.cible) > 0;
    let f = 0;
    if (c) f = num ? (c.valeur == null ? 1 : Math.min(1, Number(c.valeur) / Number(g.cible))) : 1;
    total++; score += f;
    if (f >= 1 - 1e-9) full++;
    else remaining.push(num ? `${g.nom} · ${c && c.valeur != null ? Number(c.valeur) : 0}/${Number(g.cible)}${g.unite ? ` ${g.unite}` : ''}` : g.nom);
  }
  return { score, total, full, remaining, excused, pct: total ? Math.round((score / total) * 100) : 0 };
}

// ---------------------------------------------------------------------
// Accès à Supabase (session gardée dans le trousseau de l'iPhone)
// ---------------------------------------------------------------------
async function signIn() {
  const kc = 'mes-objectifs-session';
  if (Keychain.contains(kc)) {
    const s = JSON.parse(Keychain.get(kc));
    if (s.expires_at && s.expires_at * 1000 > Date.now() + 60000) return s;
    if (s.refresh_token) {
      const r = new Request(`${SUPABASE_URL}/auth/v1/token?grant_type=refresh_token`);
      r.method = 'POST'; r.headers = { apikey: SUPABASE_KEY, 'Content-Type': 'application/json' };
      r.body = JSON.stringify({ refresh_token: s.refresh_token });
      try { const j = await r.loadJSON(); if (j.access_token) { Keychain.set(kc, JSON.stringify(j)); return j; } } catch (e) { /* on retente avec le mot de passe */ }
    }
  }
  const r = new Request(`${SUPABASE_URL}/auth/v1/token?grant_type=password`);
  r.method = 'POST'; r.headers = { apikey: SUPABASE_KEY, 'Content-Type': 'application/json' };
  r.body = JSON.stringify({ email: EMAIL, password: PASSWORD });
  const j = await r.loadJSON();
  if (!j.access_token) throw new Error(j.error_description || j.msg || 'Connexion impossible');
  Keychain.set(kc, JSON.stringify(j));
  return j;
}

async function get(path, token) {
  const r = new Request(`${SUPABASE_URL}/rest/v1/${path}`);
  r.headers = { apikey: SUPABASE_KEY, Authorization: `Bearer ${token}` };
  return r.loadJSON();
}

// ---------------------------------------------------------------------
// Affichage
// ---------------------------------------------------------------------
const C = {
  bg: Color.dynamic(new Color('#ffffff'), new Color('#2a2d33')),
  text: Color.dynamic(new Color('#16181c'), new Color('#eceef1')),
  muted: Color.dynamic(new Color('#5b616a'), new Color('#aeb3bb')),
  track: Color.dynamic(new Color('#e3e6ea'), new Color('#40444c')),
  accent: Color.dynamic(new Color('#22704f'), new Color('#4fb88d')),
};

function bar(width, ratio) {
  const ctx = new DrawContext();
  ctx.size = new Size(width, 8); ctx.opaque = false; ctx.respectScreenScale = true;
  const p = new Path(); p.addRoundedRect(new Rect(0, 0, width, 8), 4, 4); ctx.addPath(p); ctx.setFillColor(C.track); ctx.fillPath();
  if (ratio > 0) { const q = new Path(); q.addRoundedRect(new Rect(0, 0, Math.max(8, width * ratio), 8), 4, 4); ctx.addPath(q); ctx.setFillColor(C.accent); ctx.fillPath(); }
  return ctx.getImage();
}

async function buildWidget() {
  const w = new ListWidget();
  w.backgroundColor = C.bg;
  w.setPadding(14, 16, 14, 16);
  w.url = APP_URL;
  w.refreshAfterDate = new Date(Date.now() + 15 * 60000);
  const small = config.widgetFamily === 'small';
  try {
    const session = await signIn();
    const today = dk(new Date());
    const [goals, checks, days] = await Promise.all([
      get('goals?select=*', session.access_token),
      get(`checks?select=*&date=eq.${today}`, session.access_token),
      get(`days?select=*&date=eq.${today}`, session.access_token),
    ]);
    const st = computeToday(goals, checks, days, today);

    const head = w.addText(small ? 'Aujourd’hui' : 'Mes Objectifs · Aujourd’hui');
    head.font = Font.semiboldSystemFont(11); head.textColor = C.muted;
    w.addSpacer(4);
    const pctRow = w.addStack(); pctRow.bottomAlignContent();
    const pct = pctRow.addText(st.excused ? '—' : `${st.pct}`); pct.font = Font.boldSystemFont(small ? 34 : 30);
    pct.textColor = st.pct === 100 ? C.accent : C.text;
    if (!st.excused) { const u = pctRow.addText(' %'); u.font = Font.mediumSystemFont(14); u.textColor = C.muted; }
    w.addSpacer(6);
    w.addImage(bar(small ? 120 : 280, st.total ? st.score / st.total : 0));
    w.addSpacer(6);
    const sub = w.addText(st.excused ? 'Jour excusé' : st.total ? (st.pct === 100 ? 'Journée complète' : `${st.full} / ${st.total} objectifs`) : 'Aucun objectif');
    sub.font = Font.mediumSystemFont(12); sub.textColor = st.pct === 100 ? C.accent : C.muted;
    if (!small && st.remaining.length && st.pct < 100) {
      w.addSpacer(6);
      for (const r of st.remaining.slice(0, 3)) {
        const t = w.addText(`○  ${r}`); t.font = Font.systemFont(12); t.textColor = C.text; t.lineLimit = 1;
      }
      if (st.remaining.length > 3) { const m = w.addText(`+ ${st.remaining.length - 3} autre(s)`); m.font = Font.systemFont(11); m.textColor = C.muted; }
    }
  } catch (e) {
    const t = w.addText('Mes Objectifs'); t.font = Font.semiboldSystemFont(13); t.textColor = C.text;
    const m = w.addText(`Erreur : ${e.message}`); m.font = Font.systemFont(11); m.textColor = C.muted;
  }
  w.addSpacer();
  return w;
}

// Dans Scriptable : affiche le widget (ou un aperçu si on lance le script dans l'app).
if (typeof ListWidget !== 'undefined') {
  const widget = await buildWidget();
  if (config.runsInWidget) Script.setWidget(widget); else await widget.presentMedium();
  Script.complete();
}

// Pour les tests hors iPhone
if (typeof module !== 'undefined') module.exports = { computeToday };
