/* Train tab: today's session, workouts, plans, interval player and training log.
   window.Training = { mount(el), mountHistory(el), summary(), activeDays() }
   Everything is saved in this browser (localStorage 'training.v1'); no server calls.
   Screens live under #/train/... so links and the back button work. */
(function () {
  'use strict';
  const D = window.TrainingData, E = window.TrainingEngine;
  const KEY = 'training.v1';
  const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const V = Array.from({ length: 16 }, (_, i) => 'V' + i);
  const YDS = ['5.6', '5.7', '5.8', '5.9', ...[10, 11, 12, 13].flatMap(n => ['a', 'b', 'c', 'd'].map(l => `5.${n}${l}`))];
  const KG_LB = 2.20462;

  // ---------------------------------------------------------------- state
  const blank = () => ({
    settings: { unit: 'kg', volume: 0.7, vibrate: true, voice: false, prep: 10, bodyweight: null, experience: null },
    overrides: {}, loads: {}, custom: [], plans: [], active: null, log: [], tests: [], run: null,
  });
  const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
  /* Accept saved or imported data only in the shapes we expect; anything else falls back to empty. */
  function clean(raw) {
    const s = blank();
    if (!isObj(raw)) return s;
    if (isObj(raw.settings)) Object.assign(s.settings, raw.settings);
    for (const k of ['overrides', 'loads']) if (isObj(raw[k])) s[k] = raw[k];
    s.custom = (Array.isArray(raw.custom) ? raw.custom : []).filter(w => isObj(w) && w.id && Array.isArray(w.blocks) && w.blocks.length);
    s.plans = (Array.isArray(raw.plans) ? raw.plans : []).filter(p => isObj(p) && p.id && Array.isArray(p.phases));
    s.log = (Array.isArray(raw.log) ? raw.log : []).filter(l => isObj(l) && l.id && /^\d{4}-\d\d-\d\d$/.test(l.date));
    s.tests = (Array.isArray(raw.tests) ? raw.tests : []).filter(t => isObj(t) && t.test && typeof t.value === 'number' && /^\d{4}-\d\d-\d\d$/.test(t.date));
    if (isObj(raw.active) && Array.isArray(raw.active.sessions)) s.active = raw.active;
    if (isObj(raw.run) && isObj(raw.run.workout)) s.run = raw.run;
    return s;
  }
  let S;
  try { S = clean(JSON.parse(localStorage.getItem(KEY) || 'null')); } catch { S = blank(); }
  let saveFailed = false;
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(S)); saveFailed = false; } catch { saveFailed = true; }
  }

  // ---------------------------------------------------------------- helpers
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const today = () => E.dateKey(new Date());
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
  const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
  const clock = s => { s = Math.max(0, Math.ceil(s)); return s < 60 ? String(s) : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
  const secsText = s => s < 60 ? `${s} s` : s % 60 ? `${Math.floor(s / 60)} min ${s % 60} s` : `${s / 60} min`;
  const niceDate = k => {
    const n = E.daysBetween(today(), k);
    if (n === 0) return 'Today'; if (n === 1) return 'Tomorrow'; if (n === -1) return 'Yesterday';
    return E.parseKey(k).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
  };
  const lb = () => S.settings.unit === 'lb';
  const toUnit = kg => Math.round((lb() ? kg * KG_LB : kg) * 2) / 2;
  const fromUnit = v => lb() ? v / KG_LB : v;
  const loadStep = () => lb() ? 5 / KG_LB : 2.5;
  const loadText = kg => { const v = toUnit(kg); return v === 0 ? 'Body weight' : `${v > 0 ? '+' : '−'}${Math.abs(v)} ${S.settings.unit}`; };

  const workoutById = id => S.custom.find(w => w.id === id) || D.workouts.find(w => w.id === id);
  /* A workout with the user's own changes applied. */
  function tuned(id) {
    const w = workoutById(id);
    return w && S.overrides[id] ? { ...w, blocks: S.overrides[id] } : w;
  }
  const allPlans = () => [...S.plans, ...D.plans];
  const minsOf = (ids, scale) => ids.reduce((t, id) => { const w = tuned(id); return t + (w ? E.minutes(E.scaled(w, scale)) : 0); }, 0);
  const sessionName = s => {
    const main = s.workouts.map(workoutById).filter(Boolean).filter(w => w.cat !== 'warmup');
    return main.slice(0, 2).map(w => w.name).join(' + ') || 'Warm-up';
  };
  const nextSession = () => S.active && S.active.sessions.find(s => s.date >= today() && !E.sessionDone(s));
  const missed = () => S.active ? S.active.sessions.filter(s => s.date < today() && !E.sessionDone(s)) : [];
  const lastTest = id => S.tests.filter(t => t.test === id).sort((a, b) => a.date < b.date ? 1 : -1)[0];
  function suggested(w) {
    if (!w.suggest) return null;
    const t = lastTest(w.suggest.test);
    return t ? E.suggestLoad(t.value, S.settings.bodyweight, w.suggest.pct) : null;
  }

  // ---------------------------------------------------------------- drawings, all made from the real data
  /* A workout as a strip: tall blocks are work, low ones are rest, widths are to scale. */
  function rhythm(w, cls = '') {
    const steps = E.buildSteps(w).slice(1), total = E.totalSecs(steps);
    let x = 0, on = '', off = '';
    for (const st of steps) {
      const len = (st.type === 'manual' ? st.est : st.secs) / total * 1000;
      if (st.type === 'rest') off += `M${x.toFixed(1)} 40v-9h${len.toFixed(1)}v9z`; else on += `M${x.toFixed(1)} 40v-40h${Math.max(2, len).toFixed(1)}v40z`;
      x += len;
    }
    return `<svg class="t-rhythm ${cls}" viewBox="0 0 1000 40" preserveAspectRatio="none" aria-hidden="true"><path class="gap" d="${off}"/><path class="on" d="${on}"/></svg>`;
  }
  /* A plan as a skyline: one block per session, height is minutes, easy weeks in teal. */
  function skyline(p, cls = '') {
    const days = p.phases.flatMap(ph => Array.from({ length: ph.weeks }, () => ({ easy: ph.scale < 1, mins: (ph.days || Object.values(ph.byWeekday).filter(d => d.length)).map(ids => minsOf(ids, ph.scale)) })));
    const max = Math.max(1, ...days.flatMap(d => d.mins)), wk = 100 / days.length;
    const col = easy => days.map((d, i) => d.easy !== easy ? '' : d.mins.map((m, k) => {
      const w = wk * 0.86 / d.mins.length, h = m / max * 40; return `M${(i * wk + k * w).toFixed(2)} 40v-${h.toFixed(1)}h${(w * 0.88).toFixed(2)}v${h.toFixed(1)}z`; }).join('')).join('');
    return `<svg class="t-rhythm ${cls}" viewBox="0 0 100 40" preserveAspectRatio="none" aria-hidden="true"><path class="on" d="${col(false)}"/><path class="easy" d="${col(true)}"/></svg>`;
  }

  // ---------------------------------------------------------------- screens
  let root = null, historyRoot = null, draft = null, filter = 'all', picked = null, chartPick = null, note = '';
  const go = path => { const h = '#/train' + (path ? '/' + path : ''); if (location.hash === h) render(); else location.hash = h; };
  /* Inside the app the log is the Progress tab; on its own page it is #/train/log. */
  const inApp = () => !!document.getElementById('training-history');
  const goLog = () => { if (inApp()) location.hash = '#/progress'; else go('log'); };
  const link = path => path === 'log' && inApp() ? '#/progress' : `#/train${path ? '/' + path : ''}`;
  const btn = (act, label, cls = '', data = '') => `<button type="button" class="btn ${cls}" data-act="${act}" ${data}>${label}</button>`;
  const back = (path, label) => `<a class="t-back" href="${link(path)}">‹ ${esc(label)}</a>`;

  function tabs(on) {
    const t = [['', 'Today'], ['workouts', 'Workouts'], ['plans', 'Plans']];
    return `<header class="t-head"><h1>Train</h1></header><nav class="t-tabs" aria-label="Training">${t.map(([p, l]) => `<a href="${link(p)}" ${on === p ? 'aria-current="page"' : ''}>${l}</a>`).join('')}</nav>`;
  }
  const row = (href, title, sub, right = '') => `<a class="t-row" href="${href}"><span><b>${esc(title)}</b><small>${esc(sub)}</small></span><span class="t-right">${right}</span></a>`;
  const workoutRow = w => { const t = tuned(w.id) || w, m = E.minutes(t); return `<a class="t-row t-work" href="${link('workout/' + encodeURIComponent(w.id))}"><span class="t-top-line"><b>${esc(w.name)}</b><span class="t-num">${m}<small>min</small></span></span><small>${esc(w.summary || D.categories[w.cat] || '')}</small>${rhythm(t)}</a>`; };

  const runCard = () => S.run && !P ? `<section class="card t-note"><b>${esc(S.run.workout.name)} is not finished.</b><div class="t-actions">${btn('resume-run', 'Carry on')}${btn('drop-run', 'Discard', 'secondary')}</div></section>` : '';
  function todayView() {
    const s = nextSession(), late = missed(), a = S.active;
    let hero;
    if (s) {
      const now = s.date === today();
      hero = `<section class="t-hero">
        <p>${esc(a.name)}, week ${s.week} of ${a.weeks}${s.scale < 1 ? ' (easy week)' : ''}</p>
        <h2>${esc(sessionName(s))}</h2>
        <p class="t-hero-num">${minsOf(s.workouts, s.scale)}<small>min, ${now ? 'today' : esc(niceDate(s.date)).replace('Tomorrow', 'tomorrow')}</small></p>
        <a class="btn" href="${link('session/' + s.id)}">${now ? 'Open session' : 'See session'}</a></section>`;
    } else if (a) {
      hero = `<section class="t-hero"><p>${esc(a.name)}</p><h2>Plan finished</h2><p>Nothing left on the calendar. Repeat a self-test to see what changed, then pick what is next.</p><a class="btn" href="${link('plans')}">Choose a plan</a></section>`;
    } else {
      hero = `<section class="t-hero"><h2>What are you training for?</h2><p>Pick a plan and your training days. It fills your calendar and starts an easy week when you need one.</p><a class="btn" href="${link('plans')}">Choose a plan</a></section>`;
    }
    const lateCard = late.length ? `<section class="card t-note"><b>Missed: ${esc(sessionName(late[0]))}, ${esc(niceDate(late[0].date))}</b>${late.length > 1 ? `<small>and ${late.length - 1} more before today</small>` : ''}
      <div class="t-actions">${btn('shift-plan', 'Move plan to today')}${btn('skip-missed', late.length > 1 ? 'Skip them' : 'Skip it', 'secondary')}</div></section>` : '';
    return tabs('') + hero + lateCard + (a ? weekStrip() : '') + `
      <h3>Timer</h3>
      <div class="t-presets">${D.timerPresets.map((p, i) => `<a class="t-preset c${i}" href="${link('timer/' + i)}"><b>${p.name}</b><span class="t-preset-num">${p.rest ? `${p.work}:${p.rest}` : p.work}${p.rest ? '' : '<small>s</small>'}</span><small>${[p.reps > 1 && `${p.reps} reps`, p.sets > 1 && `${p.sets} sets`].filter(Boolean).join(', ')}</small>${rhythm({ blocks: [p] })}</a>`).join('')}</div>
      <div class="t-links">
        ${row(link('build'), 'Make your own workout', 'Any mix of hangs, reps and rests')}
        ${row(link('entry/new'), 'Log a climbing session', 'Grades, time and how hard it felt')}
        ${row(link('log'), 'Training log', S.log.length ? plural(S.log.length, 'session') + ' saved' : 'History, charts and self-tests')}
        ${row(link('settings'), 'Training settings', 'Units, sounds, body weight, export')}
      </div>`;
  }
  function weekStrip() {
    const start = E.addDays(today(), -E.parseKey(today()).getDay());
    const cells = Array.from({ length: 7 }, (_, i) => {
      const k = E.addDays(start, i), s = S.active.sessions.find(x => x.date === k);
      const trained = S.log.some(l => l.date === k);
      const st = (s && E.sessionDone(s) && !s.skipped) || trained ? 'done' : s && s.skipped ? 'none' : s ? 'plan' : 'none';
      const word = { done: 'trained', plan: 'planned', none: 'rest' }[st];
      return `<div class="t-day ${st} ${k === today() ? 'now' : ''}" aria-label="${DAYS[i]}: ${word}"><small>${DAYS[i][0]}</small><i>${st === 'done' ? '✓' : E.parseKey(k).getDate()}</i></div>`;
    });
    return `<div class="t-week">${cells.join('')}</div>`;
  }

  function workoutsView() {
    const mine = S.custom.length ? [['mine', 'Mine']] : [];
    const cats = [['all', 'All'], ...mine, ...Object.entries(D.categories)];
    const list = filter === 'mine' ? S.custom : [...S.custom, ...D.workouts].filter(w => filter === 'all' || w.cat === filter);
    let body;
    if (filter === 'all') {
      const groups = Object.entries(D.categories).map(([c, l]) => [l, list.filter(w => w.cat === c)]).filter(g => g[1].length);
      body = groups.map(([l, ws]) => `<h3>${l}</h3><div class="t-links">${ws.map(w => workoutRow(w)).join('')}</div>`).join('');
    } else body = `<div class="t-links">${list.map(w => workoutRow(w)).join('')}</div>`;
    return tabs('workouts') + `<div class="t-chips" role="group" aria-label="Filter">${cats.map(([c, l]) => `<button type="button" data-act="filter" data-v="${c}" aria-pressed="${filter === c}">${l}</button>`).join('')}</div>${body}
      <p><a class="btn secondary" href="${link('build')}">Make your own workout</a></p>`;
  }

  const FIELDS = {   // key: [label, min, max, step, format]
    sets: ['Sets', 1, 20, 1, v => v], reps: ['Reps per set', 1, 30, 1, v => v], count: ['Target', 1, 50, 1, v => v],
    work: ['Work', 3, 3600, 0, secsText], rest: ['Rest between reps', 0, 900, 0, secsText],
    setRest: ['Rest between sets', 0, 1200, 0, secsText], after: ['Then rest', 0, 1200, 0, secsText],
  };
  const timeStep = v => v < 15 ? 1 : v < 60 ? 5 : v < 300 ? 15 : 60;
  function bump(b, k, dir) {
    const [, lo, hi, st] = FIELDS[k], v = b[k] ?? 0;
    b[k] = clamp(v + dir * (st || timeStep(dir < 0 ? v - 1 : v)), lo, hi);
  }
  function blockEditor(b, i, n, naming) {
    const keys = ['sets', b.count ? 'count' : 'work', 'reps'];
    if (b.reps > 1) keys.push('rest');
    if (b.sets > 1) keys.push('setRest');
    if (i < n - 1) keys.push('after');
    const head = naming
      ? `<label class="t-field">Exercise<input type="text" maxlength="60" data-in="block-name" data-i="${i}" value="${esc(b.name)}"></label>
         <div class="t-chips"><button type="button" data-act="block-kind" data-i="${i}" data-v="timed" aria-pressed="${!b.count}">Timed</button><button type="button" data-act="block-kind" data-i="${i}" data-v="count" aria-pressed="${!!b.count}">Count reps</button>
         <button type="button" data-act="block-flag" data-i="${i}" data-v="load" aria-pressed="${!!b.load}">Added weight</button>${b.count ? '' : `<button type="button" data-act="block-flag" data-i="${i}" data-v="sides" aria-pressed="${!!b.sides}">Left, then right</button>`}</div>`
      : `<h4>${esc(b.name)}</h4>`;
    return `<section class="card t-block">${head}${keys.filter(k => !(k === 'reps' && b.sides)).map(k => {
      const label = k === 'count' ? `Target ${b.unit || 'reps'}` : FIELDS[k][0];
      const v = k === 'after' ? (b.after ?? b.setRest ?? 0) : (b[k] ?? 0);
      return `<div class="t-step"><span>${esc(label)}</span><button type="button" data-act="bump" data-i="${i}" data-k="${k}" data-d="-1" aria-label="Less: ${esc(label)}">−</button><output>${FIELDS[k][4](v)}</output><button type="button" data-act="bump" data-i="${i}" data-k="${k}" data-d="1" aria-label="More: ${esc(label)}">+</button></div>`;
    }).join('')}${naming && n > 1 ? btn('block-del', 'Remove exercise', 'quiet', `data-i="${i}"`) : ''}</section>`;
  }

  const needsExperience = w => (w.cat === 'fingers' && w.id !== 'easy-hangs' && !w.custom) || w.id === 'feet-on-ladders';
  function experienceCard() {
    const e = S.settings.experience;
    if (!e) return `<section class="card t-note"><b>How long have you climbed regularly?</b><small>Tendons adapt slower than muscles, so heavy finger work suits experienced adults.</small><div class="t-actions">${btn('experience', 'Under 2 years', 'secondary', 'data-v="new"')}${btn('experience', '2 years or more', 'secondary', 'data-v="ok"')}</div></section>`;
    if (e === 'new') return `<section class="card t-note"><b>Better for later.</b><small>With under two years of climbing, or if you are still growing, you will gain more from climbing itself. <a href="${link('workout/easy-hangs')}">Easy feet-on hangs</a> are a gentle start. You can change this answer in settings.</small></section>`;
    return '';
  }

  function workoutView(id, sessionId) {
    const w0 = workoutById(id);
    if (!w0) return back('workouts', 'Workouts') + '<p>That workout no longer exists.</p>';
    const s = sessionId && S.active && S.active.sessions.find(x => x.id === sessionId);
    const scale = s ? s.scale : 1;
    if (!draft || draft.for !== location.hash) draft = { for: location.hash, blocks: structuredClone(E.scaled(tuned(id), scale).blocks) };
    const w = { ...w0, blocks: draft.blocks };
    const sug = suggested(w0), ask = needsExperience(w0);
    const wait = ask && !S.settings.experience;
    return (s ? back('session/' + s.id, 'Session') : back('workouts', 'Workouts')) + `
      <h2>${esc(w.name)}</h2>
      <p class="t-meta">${esc([D.categories[w.cat], `${E.minutes(w)} min`, w.place, w.effort && `effort ${w.effort} of 10`].filter(Boolean).join(', '))}</p>
      ${scale < 1 ? '<p class="t-meta">Easy week: volume is already cut for you.</p>' : ''}
      ${rhythm(w, 'big')}
      <p>${esc(w.summary)}</p>
      ${ask ? experienceCard() : ''}
      ${wait ? '' : btn('start', 'Start', S.settings.experience === 'new' && ask ? 'secondary' : '', `data-id="${esc(id)}" data-s="${esc(sessionId || '')}"`)}
      ${sug !== null ? `<p class="t-meta">From your last max hang test, start around <b>${loadText(sug)}</b>.</p>` : w.suggest ? `<p class="t-meta">Do the <a href="${link('test/max-hang')}">max hang test</a> and save your body weight to get a suggested load.</p>` : ''}
      ${w.how ? `<h3>How to do it</h3><ul>${w.how.map(h => `<li>${esc(h)}</li>`).join('')}</ul>` : ''}
      ${w.why ? `<h3>Why it helps</h3><p>${esc(w.why)}</p>` : ''}
      ${w.caution ? `<p class="t-caution">${esc(w.caution)}</p>` : ''}
      <h3>Adjust</h3>${w.blocks.map((b, i) => blockEditor(b, i, w.blocks.length)).join('')}
      <div class="t-actions">${scale < 1 ? '' : btn('save-override', 'Save as my default', 'secondary', `data-id="${esc(id)}"`)}
      ${S.overrides[id] ? btn('reset-override', 'Back to original', 'quiet', `data-id="${esc(id)}"`) : ''}
      ${w0.custom ? `<a class="btn secondary" href="${link('build/' + encodeURIComponent(id))}">Edit</a>${btn('delete-custom', 'Delete workout', 'quiet', `data-id="${esc(id)}"`)}` : ''}</div>`;
  }

  /* Quick timer and workout builder share one form. */
  function buildView(kind, id) {
    if (!draft || draft.for !== location.hash) {
      const p = D.timerPresets[id], own = kind === 'build' && id && S.custom.find(w => w.id === id);
      draft = { for: location.hash, id: own ? own.id : null, name: own ? own.name : p ? p.name : '', cat: own ? own.cat : kind === 'timer' ? 'fingers' : 'conditioning',
        blocks: own ? structuredClone(own.blocks) : [p ? { ...p, name: p.name } : { name: '', sets: 3, reps: 1, count: 10, est: 40, rest: 0, setRest: 90 }] };
    }
    const n = draft.blocks.length, total = E.minutes(draft);
    return back('', 'Today') + `<h2>${kind === 'timer' ? 'Timer' : draft.id ? 'Edit workout' : 'Your workout'}</h2>
      <p class="t-meta">About ${total} min</p>${rhythm(draft, 'big')}
      ${kind === 'timer' ? btn('start-draft', 'Start') : ''}
      ${draft.blocks.map((b, i) => blockEditor(b, i, n, true)).join('')}
      <p>${btn('block-add', 'Add exercise', 'secondary')}</p>
      <section class="card"><label class="t-field">Workout name<input type="text" maxlength="60" data-in="draft-name" value="${esc(draft.name)}" placeholder="My hang session"></label>
      <label class="t-field">Type<select data-in="draft-cat">${Object.entries(D.categories).map(([c, l]) => `<option value="${c}" ${draft.cat === c ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      ${note ? `<p role="alert" class="t-bad">${esc(note)}</p>` : ''}
      ${btn('save-custom', 'Save to my workouts', kind === 'timer' ? 'secondary' : '')}</section>`;
  }

  function plansView() {
    const a = S.active;
    return tabs('plans') + (a ? `<h3>Your plan</h3><div class="t-links">${row(link('active'), a.name, `${a.sessions.filter(E.sessionDone).length} of ${a.sessions.length} sessions done`, 'Calendar')}</div>` : '') + `
      <h3>${a ? 'Other plans' : 'Plans'}</h3><div class="t-plans">${allPlans().map(p => `<a class="t-plan" href="${link('plan/' + encodeURIComponent(p.id))}"><span class="t-top-line"><b>${esc(p.name)}</b><span class="t-num">${E.planWeeks(p)}<small>wk</small></span></span><small>${esc(p.level)}, ${plural(p.perWeek, 'day')} a week</small>${skyline(p)}</a>`).join('')}</div>
      <p><a class="btn secondary" href="${link('plan-build')}">Build your own plan</a></p>`;
  }
  function planView(id) {
    const p = allPlans().find(x => x.id === id);
    if (!p) return back('plans', 'Plans') + '<p>That plan no longer exists.</p>';
    if (!picked || picked.id !== id) picked = { id, start: today(), days: p.custom ? [...p.weekdays] : E.defaultDays(p.perWeek) };
    const ready = p.custom || picked.days.length === p.perWeek;
    const heavy = !p.custom && picked.days.some(d => picked.days.includes((d + 1) % 7));
    let w = 0;
    return back('plans', 'Plans') + `<h2>${esc(p.name)}</h2><p class="t-meta">${esc(p.level)}, ${plural(E.planWeeks(p), 'week')}, ${plural(p.perWeek, 'day')} a week</p>${skyline(p, 'big')}<p>${esc(p.goal || p.summary)}</p>
      ${p.id === 'finger-strength' ? experienceCard() : ''}
      <section class="card"><label class="t-field">Start date<input type="date" data-in="plan-start" value="${picked.start}"></label>
      ${p.custom ? '' : `<p class="t-lab">Training days (pick ${p.perWeek})</p><div class="t-chips t-days">${DAYS.map((d, i) => `<button type="button" data-act="plan-day" data-v="${i}" aria-pressed="${picked.days.includes(i)}">${d}</button>`).join('')}</div>`}
      ${heavy ? '<p class="t-meta">You picked two days in a row. A rest day between sessions usually works better.</p>' : ''}
      ${S.active ? `<p class="t-meta">This replaces ${esc(S.active.name)}. Your log stays.</p>` : ''}
      <button type="button" class="btn" data-act="plan-start" data-id="${esc(p.id)}" ${ready ? '' : 'disabled'}>${S.active ? 'Switch to this plan' : 'Start plan'}</button></section>
      ${p.phases.map(ph => {
        const from = w + 1; w += ph.weeks;
        const days = ph.days || Object.keys(ph.byWeekday).filter(d => ph.byWeekday[d].length).map(d => ph.byWeekday[d]);
        const names = ph.byWeekday && Object.keys(ph.byWeekday).filter(d => ph.byWeekday[d].length).map(d => DAYS[d]);
        return `<h3>Week ${from}${ph.weeks > 1 ? ` to ${w}` : ''}: ${esc(ph.name)}</h3><section class="card t-phase">${days.map((ids, i) => `<div><b>${names ? names[i] : 'Day ' + (i + 1)}, ${minsOf(ids, ph.scale)} min</b><small>${ids.map(x => esc(workoutById(x)?.name || 'Deleted workout')).join(', ')}</small></div>`).join('')}</section>`;
      }).join('')}
      ${p.custom ? btn('delete-plan', 'Delete plan', 'quiet', `data-id="${esc(p.id)}"`) : ''}`;
  }
  function planBuildView() {
    if (!draft || draft.for !== location.hash) draft = { for: location.hash, name: '', weeks: 4, easyWeeks: true, days: { 0: [], 1: [], 2: [], 3: [], 4: [], 5: [], 6: [] } };
    const opts = `<option value="">Add a workout…</option>` + [...(S.custom.length ? [['Mine', S.custom]] : []), ...Object.entries(D.categories).map(([c, l]) => [l, D.workouts.filter(w => w.cat === c)])]
      .map(([l, ws]) => `<optgroup label="${l}">${ws.map(w => `<option value="${esc(w.id)}">${esc(w.name)}</option>`).join('')}</optgroup>`).join('');
    return back('plans', 'Plans') + `<h2>Build a plan</h2><section class="card">
      <label class="t-field">Plan name<input type="text" maxlength="60" data-in="draft-name" value="${esc(draft.name)}" placeholder="Winter plan"></label>
      <div class="t-step"><span>Weeks</span><button type="button" data-act="plan-weeks" data-d="-1" aria-label="Fewer weeks">−</button><output>${draft.weeks}</output><button type="button" data-act="plan-weeks" data-d="1" aria-label="More weeks">+</button></div>
      <div class="t-chips"><button type="button" data-act="plan-easy" aria-pressed="${draft.easyWeeks}">Make every 4th week easy</button></div></section>
      ${[1, 2, 3, 4, 5, 6, 0].map(d => `<section class="card t-block"><h4>${DAYS[d]}${draft.days[d].length ? `, ${minsOf(draft.days[d])} min` : ''}</h4>
        ${draft.days[d].map((x, i) => `<div class="t-pick"><span>${esc(workoutById(x)?.name)}</span><button type="button" data-act="plan-rm" data-day="${d}" data-i="${i}" aria-label="Remove ${esc(workoutById(x)?.name)}">×</button></div>`).join('')}
        <select data-in="plan-add" data-day="${d}" aria-label="Add a workout on ${DAYS[d]}">${opts}</select></section>`).join('')}
      ${note ? `<p role="alert" class="t-bad">${esc(note)}</p>` : ''}${btn('plan-save', 'Save plan')}`;
  }
  function activeView() {
    const a = S.active;
    if (!a) return back('plans', 'Plans') + '<p>No plan is running.</p>';
    const weeks = [...new Set(a.sessions.map(s => s.week))];
    return back('plans', 'Plans') + `<h2>${esc(a.name)}</h2>` + weeks.map(n => {
      const ss = a.sessions.filter(s => s.week === n);
      return `<h3>Week ${n}: ${esc(ss[0].phase)}</h3><div class="t-links">${ss.map(s => row(link('session/' + s.id), sessionName(s), niceDate(s.date), s.skipped ? 'Skipped' : E.sessionDone(s) ? '✓ Done' : `${minsOf(s.workouts, s.scale)} min`)).join('')}</div>`;
    }).join('') + `<p>${btn('stop-plan', draft?.stop ? 'Tap again to stop the plan' : 'Stop this plan', 'quiet')}</p>`;
  }
  function sessionView(id) {
    const s = S.active && S.active.sessions.find(x => x.id === id);
    if (!s) return back('', 'Today') + '<p>That session is not in your current plan.</p>';
    return back('active', S.active.name) + `<h2>${esc(sessionName(s))}</h2><p class="t-meta">Week ${s.week}, ${esc(s.phase)}. ${niceDate(s.date)}, about ${minsOf(s.workouts, s.scale)} min.</p>
      ${s.scale < 1 ? '<p>Easy week. Sets are cut so you can recover. Resist adding more.</p>' : ''}
      <div class="t-links">${s.workouts.map(x => {
        const w = tuned(x); if (!w) return '';
        const done = s.done.includes(x);
        return row(link(`workout/${encodeURIComponent(x)}/${s.id}`), w.name, w.summary, done ? '✓ Done' : `${E.minutes(E.scaled(w, s.scale))} min`);
      }).join('')}</div>
      <section class="card"><label class="t-field">Move to<input type="date" data-in="move-session" data-id="${s.id}" value="${s.date}"></label>
      ${E.sessionDone(s) && !s.skipped ? '' : btn('skip-session', s.skipped ? 'Put it back' : 'Skip this session', 'quiet', `data-id="${s.id}"`)}</section>`;
  }

  // ---- log
  function entryView(id) {
    if (!draft || draft.for !== location.hash) {
      const e = id === 'new' ? { name: 'Climbing session', cat: 'strength', date: today(), minutes: 90, effort: 6, climbs: [], loads: [], notes: '' } : S.log.find(l => l.id === id);
      if (!e) return back('log', 'Log') + '<p>That entry was deleted.</p>';
      draft = { for: location.hash, isNew: id === 'new', entry: structuredClone(e), grade: null };
    }
    const e = draft.entry, w = workoutById(e.workoutId);
    const s = e.sessionId && S.active && S.active.sessions.find(x => x.id === e.sessionId && x.date === e.sessionDate);
    const next = s && !s.skipped && s.workouts.find(x => !s.done.includes(x) && workoutById(x));
    return back('log', inApp() ? 'Progress' : 'Training log') + `<h2>${esc(e.name)}</h2>
      ${draft.isNew ? '' : `<p class="t-meta">Saved to your log. Change anything below.</p>`}
      ${next ? `<p><a class="btn" href="${link(`workout/${encodeURIComponent(next)}/${s.id}`)}">Next: ${esc(workoutById(next).name)}</a></p>` : ''}
      <section class="card">${draft.isNew ? `<label class="t-field">Date<input type="date" data-in="entry-date" value="${e.date}" max="${today()}"></label>` : ''}
      <label class="t-field">Minutes<input type="number" inputmode="numeric" min="1" max="600" data-in="entry-minutes" value="${e.minutes}"></label>
      <p class="t-lab">How hard was it?</p><div class="t-effort" role="group" aria-label="Effort from 1 to 10">${Array.from({ length: 10 }, (_, i) => `<button type="button" data-act="effort" data-v="${i + 1}" aria-pressed="${e.effort === i + 1}">${i + 1}</button>`).join('')}</div>
      <p class="t-meta">1 is a stroll, 10 is everything you had.</p></section>
      ${e.loads && e.loads.length ? `<h3>Sets</h3><section class="card t-phase">${e.loads.map(l => `<div><b>${esc(l.name)}, set ${l.set}${l.side ? ', ' + l.side.toLowerCase() : ''}</b><small>${[l.reps && `${l.reps} reps`, l.kg !== undefined && loadText(l.kg)].filter(Boolean).join(', ')}</small></div>`).join('')}</section>` : ''}
      ${draft.isNew || (w && w.climbs) || (e.climbs || []).length ? `<h3>Climbs</h3><section class="card">${tally(e.climbs || [], draft.grade, w)}</section>` : ''}
      <section class="card"><label class="t-field">Notes<textarea rows="3" maxlength="1000" data-in="entry-notes" placeholder="Edge used, skin, sleep, what to change">${esc(e.notes)}</textarea></label></section>
      ${btn('entry-save', draft.isNew ? 'Save session' : 'Done')}
      ${draft.isNew ? '' : btn('entry-delete', 'Delete entry', 'quiet')}`;
  }
  const isRoute = w => w && w.place === 'Routes';
  function startGrade(w) {
    const list = isRoute(w) ? YDS : V, seen = S.log.flatMap(l => l.climbs || []).filter(c => list.includes(c.g));
    return seen.length ? seen[seen.length - 1].g : list[isRoute(w) ? 4 : 3];
  }
  function tally(climbs, g, w) {
    g = g || startGrade(w);
    return `<div class="t-step"><span>Grade</span><button type="button" data-act="grade" data-d="-1" aria-label="Easier">−</button><output>${g}</output><button type="button" data-act="grade" data-d="1" aria-label="Harder">+</button></div>
      <div class="t-actions">${btn('climb', 'Sent', '', 'data-v="1"')}${btn('climb', 'Fell', 'secondary', 'data-v="0"')}</div>
      ${climbs.length ? `<p class="t-climbs">${climbs.map(c => `<span class="${c.sent ? 't-sent' : ''}">${esc(c.g)} ${c.sent ? '✓' : '×'}</span>`).join('')}</p>${btn('climb-undo', 'Undo last', 'quiet')}` : ''}`;
  }
  const shiftGrade = (g, d) => { const list = V.includes(g) ? V : YDS; return list[clamp(list.indexOf(g) + d, 0, list.length - 1)]; };

  function historyHtml() {
    const t = today(), W = E.weekly(S.log, t, 8), now = W[7], max = Math.max(60, ...W.map(w => w.minutes));
    if (!S.log.length && !S.tests.length) return `<section class="card"><b>No training logged yet</b><p>Every workout you finish with the timer is saved here on its own.</p><a class="btn" href="${link('workouts')}">Find a workout</a></section>${testsHtml()}`;
    const sel = W[chartPick ?? 7], short = k => E.parseKey(k).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
    const from = E.addDays(t, -27), cats = {};
    S.log.filter(l => l.date >= from && l.date <= t).forEach(l => { cats[l.cat] = (cats[l.cat] || 0) + (l.minutes || 0); });
    const cl = Object.entries(cats).sort((a, b) => b[1] - a[1]), cm = Math.max(1, ...cl.map(c => c[1]));
    const sent = {};
    S.log.forEach(l => (l.climbs || []).forEach(c => { if (c.sent && V.includes(c.g)) sent[c.g] = (sent[c.g] || 0) + 1; }));
    const gl = Object.entries(sent).sort((a, b) => V.indexOf(b[0]) - V.indexOf(a[0])), gm = Math.max(1, ...gl.map(c => c[1]));
    const bars = (list, m, name, val) => `<div class="t-bars">${list.map(([k, v]) => `<div><span>${esc(name(k))}</span><i><b style="width:${Math.max(2, v / m * 100)}%"></b></i><span>${val(v)}</span></div>`).join('')}</div>`;
    const recent = [...S.log].sort((a, b) => a.date === b.date ? (b.ts || 0) - (a.ts || 0) : a.date < b.date ? 1 : -1);
    return `${E.rampedUp(S.log, t) ? '<section class="card t-note"><b>Big jump this week</b><small>The last 7 days are well above your usual load. An easier few days will help it sink in.</small></section>' : ''}
      <section class="card"><p class="t-lab">Training time, last 8 weeks</p>
        <p class="t-big">${sel.minutes} <small>min in ${plural(sel.sessions, 'session')}, ${sel === now ? 'last 7 days' : `${short(sel.start)} to ${short(sel.end)}`}</small></p>
        <div class="t-chart">${W.map((w, i) => `<button type="button" data-act="week" data-v="${i}" aria-pressed="${sel === w}" aria-label="${short(w.start)} to ${short(w.end)}: ${w.minutes} minutes, ${plural(w.sessions, 'session')}" title="${short(w.start)} to ${short(w.end)}: ${w.minutes} min"><i style="height:${w.minutes ? Math.max(3, w.minutes / max * 100) : 0}%"></i></button>`).join('')}</div>
        <div class="t-axis"><span>${short(W[0].start)}</span><span>Today</span></div></section>
      ${cl.length ? `<section class="card"><p class="t-lab">Where it went, last 4 weeks</p>${bars(cl, cm, k => D.categories[k] || k, v => `${v} min`)}</section>` : ''}
      ${gl.length ? `<section class="card"><p class="t-lab">Boulders sent, by grade</p>${bars(gl, gm, k => k, v => v)}</section>` : ''}
      ${testsHtml()}
      <h3>Sessions</h3><div class="t-links">${recent.slice(0, 60).map(l => row(link('entry/' + encodeURIComponent(l.id)), l.name, `${niceDate(l.date)}, effort ${l.effort}${(l.climbs || []).length ? `, ${plural(l.climbs.length, 'climb')}` : ''}`, `${l.minutes} min`)).join('')}</div>
      <p><a class="btn secondary" href="${link('entry/new')}">Log a climbing session</a></p>`;
  }
  const testValue = (t, v) => t.unit === 'kg' ? loadText(v) : t.unit === 'V' ? 'V' + v : secsText(v);
  function testsHtml() {
    return `<h3>Self-tests</h3><div class="t-links">${D.tests.map(t => { const l = lastTest(t.id); return row(link('test/' + t.id), t.name, l ? niceDate(l.date) : 'Not tested yet', l ? testValue(t, l.value) : ''); }).join('')}</div>`;
  }
  function testView(id) {
    const t = D.tests.find(x => x.id === id);
    if (!t) return back('log', 'Log');
    const list = S.tests.filter(x => x.test === id).sort((a, b) => a.date < b.date ? 1 : -1), bw = S.settings.bodyweight;
    const unit = t.unit === 'kg' ? S.settings.unit : t.unit === 'V' ? 'V grade' : 'seconds';
    return back('log', inApp() ? 'Progress' : 'Training log') + `<h2>${t.name}</h2><p>${t.how}</p><p class="t-meta">Every 6 to 8 weeks is plenty.</p>
      <section class="card"><label class="t-field">Result (${unit})<input type="text" inputmode="${t.signed ? 'text' : 'decimal'}" data-in="test-value" placeholder="${t.unit === 'V' ? '5' : t.unit === 's' ? '90' : '15'}"></label>
      ${t.unit === 'kg' ? `<label class="t-field">Your body weight (${S.settings.unit})<input type="number" inputmode="decimal" min="20" max="400" data-in="bodyweight" value="${bw ? toUnit(bw) : ''}"></label>` : ''}
      ${note ? `<p role="alert" class="t-bad">${esc(note)}</p>` : ''}${btn('test-save', 'Save result', '', `data-id="${id}"`)}</section>
      ${list.length ? `<h3>Your results</h3><section class="card t-phase">${list.map(r => `<div class="t-pick"><span><b>${testValue(t, r.value)}</b><small>${niceDate(r.date)}${t.unit === 'kg' && r.bw ? `, ${Math.round((r.bw + r.value) / r.bw * 100)}% of body weight in total` : ''}</small></span><button type="button" data-act="test-del" data-id="${esc(r.id)}" aria-label="Delete result">×</button></div>`).join('')}</section>` : ''}`;
  }
  function settingsView() {
    const s = S.settings, pick = (k, opts) => `<div class="t-chips">${opts.map(([v, l]) => `<button type="button" data-act="set" data-k="${k}" data-v='${JSON.stringify(v)}' aria-pressed="${s[k] === v}">${l}</button>`).join('')}</div>`;
    return back('', 'Today') + `<h2>Settings</h2><section class="card">
      <p class="t-lab">Weight in</p>${pick('unit', [['kg', 'kg'], ['lb', 'lb']])}
      <label class="t-field">Body weight (${s.unit})<input type="number" inputmode="decimal" min="20" max="400" data-in="bodyweight" value="${s.bodyweight ? toUnit(s.bodyweight) : ''}"></label>
      <p class="t-lab">Climbing for</p>${pick('experience', [['new', 'Under 2 years'], ['ok', '2 years or more']])}</section>
      <section class="card"><p class="t-lab">Countdown before the first set</p>${pick('prep', [[5, '5 s'], [10, '10 s'], [20, '20 s'], [30, '30 s']])}
      <label class="t-field">Beep volume<input type="range" min="0" max="1" step="0.1" data-in="volume" value="${s.volume}"></label>${btn('beep', 'Test beep', 'secondary')}
      <p class="t-meta">No sound on an iPhone? Turn silent mode off. Beeps play over your music.</p>
      <p class="t-lab">Vibrate (Android)</p>${pick('vibrate', [[true, 'On'], [false, 'Off']])}
      <p class="t-lab">Say the next exercise</p>${pick('voice', [[true, 'On'], [false, 'Off']])}</section>
      ${btn('export-csv', 'Export log as a spreadsheet (CSV)', 'secondary')}
      ${inApp() ? '' : `<section class="card"><p class="t-lab">Backup</p><p class="t-meta">Training is saved only on this device, in this browser. Export a copy now and then.</p>
      ${btn('export', 'Export backup', 'secondary')}
      <label class="btn secondary t-file">Import backup<input type="file" accept=".json,application/json" data-in="import"></label>
      ${note ? `<p role="status">${esc(note)}</p>` : ''}</section>`}`;
  }

  function route() {
    const h = location.hash.replace(/^#\/?/, '').split('/');
    let p = h; try { p = h.map(decodeURIComponent); } catch { /* malformed link: use it as is */ }
    return p[0] === 'train' ? p.slice(1) : null;
  }
  function view([v, a, b]) {
    switch (v) {
      case 'workouts': return workoutsView();
      case 'workout': return workoutView(a, b);
      case 'timer': return buildView('timer', a);
      case 'build': return buildView('build', a);
      case 'plans': return plansView();
      case 'plan': return planView(a);
      case 'plan-build': return planBuildView();
      case 'active': return activeView();
      case 'session': return sessionView(a);
      case 'log': return back('', 'Today') + '<h2>Training log</h2>' + historyHtml();
      case 'entry': return entryView(a);
      case 'test': return testView(a);
      case 'settings': return settingsView();
      default: return todayView();
    }
  }
  const warning = () => saveFailed ? '<p role="alert" class="card t-bad">This browser is not saving data (private mode or full storage). Export a backup before you close it.</p>' : '';
  function render() {
    if (historyRoot) historyRoot.innerHTML = warning() + historyHtml();
    const r = route() || (root && !root.innerHTML ? [] : null);
    if (root && r) root.innerHTML = warning() + runCard() + view(r);
  }

  // ---------------------------------------------------------------- actions
  function saveDraftWorkout() {
    const blocks = draft.blocks.map((b, i) => ({ ...b, name: b.name.trim() || `Exercise ${i + 1}` }));
    return { id: draft.id || 'my-' + uid(), custom: true, name: draft.name.trim() || blocks[0].name, cat: draft.cat, effort: 6, summary: blocks.map(b => b.name).join(', '), blocks };
  }
  const session = id => S.active.sessions.find(s => s.id === id);
  const actions = {
    filter: d => { filter = d.v; },
    bump: d => { const b = draft.blocks[d.i]; if (d.k === 'after' && b.after === undefined) b.after = b.setRest || 0; bump(b, d.k, +d.d); },
    'block-kind': d => { const b = draft.blocks[d.i]; if (d.v === 'count') { b.count = b.count || 8; b.est = b.est || 40; delete b.work; if (b.sides) { delete b.sides; b.reps = 1; } } else { delete b.count; delete b.unit; b.work = b.work || 10; } },
    'block-flag': d => { const b = draft.blocks[d.i]; b[d.v] = !b[d.v]; if (d.v === 'sides') b.reps = b.sides ? 2 : 1; },
    'block-add': () => { draft.blocks.push({ name: '', sets: 3, reps: 1, count: 10, est: 40, rest: 0, setRest: 90 }); },
    'block-del': d => { draft.blocks.splice(d.i, 1); },
    'save-custom': () => {
      if (!draft.name.trim()) { note = 'Give the workout a name first.'; return; }
      const w = saveDraftWorkout(), i = S.custom.findIndex(x => x.id === w.id);
      if (i >= 0) S.custom[i] = w; else S.custom.push(w);
      delete S.overrides[w.id]; save(); go('workout/' + encodeURIComponent(w.id)); return false;
    },
    'delete-custom': d => { S.custom = S.custom.filter(w => w.id !== d.id); save(); go('workouts'); return false; },
    'save-override': d => { S.overrides[d.id] = structuredClone(draft.blocks); save(); },
    'reset-override': d => { delete S.overrides[d.id]; draft = null; save(); },
    experience: d => { S.settings.experience = d.v; save(); },
    start: d => {
      const s = d.s && S.active && session(d.s);
      startPlayer({ ...workoutById(d.id), blocks: structuredClone(draft.blocks) }, s ? { sessionId: s.id, sessionDate: s.date } : {});
      return false;
    },
    'start-draft': () => { startPlayer({ ...saveDraftWorkout(), id: draft.id || 'timer' }, {}); return false; },
    'resume-run': () => { startPlayer(S.run.workout, S.run.meta || {}, S.run); return false; },
    'drop-run': () => { S.run = null; save(); },
    'plan-day': d => { const v = +d.v; picked.days = picked.days.includes(v) ? picked.days.filter(x => x !== v) : [...picked.days, v]; },
    'plan-start': d => {
      const p = allPlans().find(x => x.id === d.id);
      S.active = { planId: p.id, name: p.name, weeks: E.planWeeks(p), start: picked.start, sessions: E.schedule(p, picked.start, picked.days) };
      picked = null; save(); go(''); return false;
    },
    'plan-weeks': d => { draft.weeks = clamp(draft.weeks + +d.d, 1, 26); },
    'plan-easy': () => { draft.easyWeeks = !draft.easyWeeks; },
    'plan-rm': d => { draft.days[d.day].splice(d.i, 1); },
    'plan-save': () => {
      if (!draft.name.trim()) { note = 'Give the plan a name first.'; return; }
      if (!Object.values(draft.days).some(x => x.length)) { note = 'Add at least one workout.'; return; }
      const p = E.customPlan({ id: 'plan-' + uid(), name: draft.name.trim(), weeks: draft.weeks, days: draft.days, easyWeeks: draft.easyWeeks });
      S.plans.push(p); save(); go('plan/' + p.id); return false;
    },
    'delete-plan': d => { S.plans = S.plans.filter(p => p.id !== d.id); save(); go('plans'); return false; },
    'stop-plan': () => { if (!draft?.stop) { draft = { for: location.hash, stop: true }; return; } S.active = null; draft = null; save(); go('plans'); return false; },
    'skip-session': d => { const s = session(d.id); s.skipped = !s.skipped; save(); },
    'skip-missed': () => { missed().forEach(s => { s.skipped = true; }); save(); },
    'shift-plan': () => {   // slide everything not done so the first missed session lands on today
      const n = E.daysBetween(missed()[0].date, today());
      S.active.sessions.forEach(s => { if (!E.sessionDone(s)) s.date = E.addDays(s.date, n); }); save();
    },
    effort: d => { draft.entry.effort = +d.v; },
    grade: d => { draft.grade = shiftGrade(draft.grade || startGrade(workoutById(draft.entry.workoutId)), +d.d); },
    climb: d => { const g = draft.grade || startGrade(workoutById(draft.entry.workoutId)); draft.grade = g; (draft.entry.climbs = draft.entry.climbs || []).push({ g, sent: d.v === '1' }); },
    'climb-undo': () => { draft.entry.climbs.pop(); },
    'entry-save': () => {
      const e = draft.entry, i = S.log.findIndex(l => l.id === e.id);
      if (i >= 0) S.log[i] = e; else S.log.push({ ...e, id: uid(), ts: Date.now() });
      draft = null; save(); goLog(); return false;
    },
    'entry-delete': () => {
      const e = draft.entry; S.log = S.log.filter(l => l.id !== e.id);
      const s = e.sessionId && S.active && S.active.sessions.find(x => x.id === e.sessionId && x.date === e.sessionDate);
      if (s) s.done = s.done.filter(x => x !== e.workoutId);
      draft = null; save(); goLog(); return false;
    },
    week: d => { chartPick = +d.v; },
    'test-save': (d, el) => {
      const t = D.tests.find(x => x.id === d.id), raw = el.closest('section').querySelector('[data-in=test-value]').value.trim().replace(',', '.').replace('−', '-').replace(/^v/i, '');
      const v = parseFloat(raw);
      if (!Number.isFinite(v) || (!t.signed && v < 0) || (t.unit === 'V' && v > 17)) { note = 'Enter a number.'; return; }
      S.tests.push({ id: uid(), test: d.id, date: today(), value: t.unit === 'kg' ? fromUnit(v) : Math.round(v), bw: S.settings.bodyweight }); save();
    },
    'test-del': d => { S.tests = S.tests.filter(t => t.id !== d.id); save(); },
    set: d => { S.settings[d.k] = JSON.parse(d.v); save(); },
    beep: () => { sound.unlock(); sound.play('work'); return false; },
    export: () => { share(`climbing-training-${today()}.json`, JSON.stringify({ ...S, run: null }, null, 1), 'application/json'); return false; },
    'export-csv': () => {
      const q = v => { v = String(v ?? ''); if (/^[=+\-@]/.test(v)) v = "'" + v; return `"${v.replace(/"/g, '""')}"`; };
      const lines = S.log.map(l => [l.date, l.name, D.categories[l.cat] || l.cat, l.minutes, l.effort, (l.climbs || []).map(c => c.g + (c.sent ? ' sent' : ' fell')).join('; '), (l.loads || []).filter(x => x.kg !== undefined).map(x => `set ${x.set}: ${toUnit(x.kg)} ${S.settings.unit}`).join('; '), l.notes].map(q).join(','));
      share(`climbing-log-${today()}.csv`, ['Date,Workout,Type,Minutes,Effort,Climbs,Added weight,Notes', ...lines].join('\r\n'), 'text/csv'); return false;
    },
  };
  async function share(name, text, type) {
    const file = new File([text], name, { type });
    if (matchMedia('(pointer: coarse)').matches && navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file] }); return; } catch (e) { if (e.name === 'AbortError') return; }
    }
    const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  }
  function onClick(ev) {
    const el = ev.target.closest('[data-act]');
    if (!el || !actions[el.dataset.act]) return;
    note = '';
    if (actions[el.dataset.act](el.dataset, el) === false) return;
    const at = [el.dataset.act, el.dataset.i, el.dataset.k, el.dataset.d, el.dataset.v, el.dataset.day], host = el.closest('.training');
    render();
    const same = [...host.querySelectorAll(`[data-act="${el.dataset.act}"]`)].find(x => [x.dataset.act, x.dataset.i, x.dataset.k, x.dataset.d, x.dataset.v, x.dataset.day].every((v, i) => v === at[i]));
    if (same) same.focus({ preventScroll: true });   // redrawing must not lose keyboard focus
  }
  function onInput(ev) {
    const el = ev.target, k = el.dataset.in, v = el.value, num = parseFloat(v), final = ev.type === 'change';
    if (!k) return;
    if (k === 'block-name') draft.blocks[el.dataset.i].name = v;
    else if (k === 'draft-name') draft.name = v;
    else if (k === 'draft-cat') draft.cat = v;
    else if (k === 'entry-notes') draft.entry.notes = v;
    else if (k === 'entry-minutes') { if (num > 0) draft.entry.minutes = clamp(Math.round(num), 1, 600); }
    else if (k === 'entry-date') { if (v) draft.entry.date = v; }
    else if (k === 'volume') { S.settings.volume = num; if (final) save(); }
    else if (!final) return;
    else if (k === 'bodyweight') { S.settings.bodyweight = num > 0 ? fromUnit(num) : null; save(); }
    else if (k === 'plan-start') { if (v) picked.start = v; }
    else if (k === 'plan-add') { if (v) { draft.days[el.dataset.day].push(v); render(); } }
    else if (k === 'move-session') { if (v) { session(el.dataset.id).date = v; S.active.sessions.sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : 0); save(); render(); } }
    else if (k === 'import' && el.files[0]) importFile(el.files[0]);
  }
  async function importFile(f) {
    try {
      const raw = JSON.parse(await f.text());
      if (!isObj(raw) || !isObj(raw.settings) || !Array.isArray(raw.log)) throw Error('not a backup');
      const got = clean(raw), merge = (a, b) => [...a, ...b.filter(x => !a.some(y => y.id === x.id))];
      S = { ...got, log: merge(S.log, got.log), tests: merge(S.tests, got.tests), custom: merge(S.custom, got.custom), plans: merge(S.plans, got.plans), active: S.active || got.active, run: S.run };
      save(); note = `Imported. You now have ${plural(S.log.length, 'session')} in your log.`;
    } catch { note = 'That file is not a training backup.'; }
    render();
  }

  // ---------------------------------------------------------------- sound and screen
  const sound = {
    ctx: null,
    unlock() {   // must run inside a tap; 'ambient' mixes with music instead of stopping it
      try {
        if (navigator.audioSession) navigator.audioSession.type = 'ambient';
        this.ctx = this.ctx || new (window.AudioContext || window.webkitAudioContext)();
        if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {});
      } catch { this.ctx = null; }
    },
    tone(freq, at, len) {
      const t = this.ctx.currentTime + at, o = this.ctx.createOscillator(), g = this.ctx.createGain(), v = S.settings.volume * 0.6;
      o.type = 'triangle'; o.frequency.value = freq;
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + 0.01); g.gain.setValueAtTime(v, t + len - 0.03); g.gain.linearRampToValueAtTime(0, t + len);
      o.connect(g).connect(this.ctx.destination); o.start(t); o.stop(t + len);
    },
    play(kind) {
      const P = { count: [[660, 0, 0.09]], work: [[990, 0, 0.4]], rest: [[440, 0, 0.3]], set: [[660, 0, 0.14], [440, 0.18, 0.3]], warn: [[780, 0, 0.09], [780, 0.16, 0.09]], done: [[523, 0, 0.16], [659, 0.18, 0.16], [784, 0.36, 0.45]] }[kind];
      if (this.ctx && S.settings.volume > 0) { if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {}); P.forEach(n => this.tone(...n)); }
      if (S.settings.vibrate && navigator.vibrate) navigator.vibrate({ count: 40, work: 250, rest: [120], set: [120, 80, 120], warn: [60, 60, 60], done: [200, 100, 200, 100, 400] }[kind]);
    },
    say(text) { if (S.settings.voice && 'speechSynthesis' in window) { speechSynthesis.cancel(); speechSynthesis.speak(new SpeechSynthesisUtterance(text)); } },
  };
  let lock = null, wantLock = false;
  async function keepAwake(on) {
    wantLock = on;
    if (!on) { if (lock) lock.release().catch(() => {}); lock = null; return; }
    if (lock && !lock.released) return;
    try { const l = await navigator.wakeLock.request('screen'); if (wantLock) lock = l; else l.release().catch(() => {}); if (P) P.noLock = false; } catch { if (P) P.noLock = true; }
  }

  // ---------------------------------------------------------------- player
  let P = null;
  function startPlayer(workout, meta, saved) {
    if (P) return;
    sound.unlock();
    const steps = E.buildSteps(workout, S.settings.prep), sug = suggested(workout), known = S.loads[workout.id] || {};
    P = { workout, meta, run: new E.Runner(steps, saved && saved.i < steps.length ? saved : null), kg: saved?.kg || workout.blocks.map((b, i) => known[i] ?? sug ?? 0),
      loads: saved?.loads || [], climbs: saved?.climbs || [], grade: null, reps: null, ending: false, el: document.createElement('div'), noLock: !('wakeLock' in navigator), opener: document.activeElement };
    P.el.className = 'training t-player'; P.el.setAttribute('role', 'dialog'); P.el.setAttribute('aria-modal', 'true'); P.el.setAttribute('aria-label', workout.name);
    P.el.tabIndex = -1; P.level = 0; P.entered = Date.now();
    P.el.addEventListener('click', playerClick);
    document.body.append(P.el); document.body.classList.add('t-lock'); P.el.focus();
    if (!saved) P.run.resume(Date.now());
    keepAwake(!saved);
    P.timer = setInterval(tick, 100);
    enter(); store();
  }
  function store() { S.run = { workout: P.workout, meta: P.meta, ...P.run.save(), kg: P.kg, loads: P.loads, climbs: P.climbs }; save(); }
  function handle(events) {
    for (const ev of events) {
      if (ev.type === 'complete') {
        const s = ev.step, b = P.workout.blocks[s.block];
        if (s.type === 'manual' ? !s.unit || s.unit === 'reps' : s.load && (s.rep === s.reps || s.side)) {
          const l = { name: s.name, block: s.block, set: s.set };
          if (s.side) l.side = s.side;
          if (s.type === 'manual') l.reps = P.reps ?? s.count;
          if (b.load) l.kg = P.kg[s.block];
          P.loads.push(l);
        }
        P.worked = true; P.sets = (P.sets || 0) + (s.rep === s.reps ? 1 : 0); P.tension = (P.tension || 0) + (s.secs || 0);
      } else if (ev.type === 'enter') {
        const t = ev.step.type;
        P.reps = null; P.entered = Date.now();
        sound.play(t === 'rest' ? (ev.step.long ? 'set' : 'rest') : 'work');
        if (t === 'rest' && ev.step.long) { const n = P.run.steps[P.run.i + 1]; if (n) sound.say(`Rest. Next, ${n.name}`); }
        enter(); store();
      } else if (ev.type === 'count' || ev.type === 'warn') { sound.play(ev.type); beat(); }
      else if (ev.type === 'done') { sound.play('done'); finish(true); return; }
    }
  }
  function tick() { if (!P || P.over) return; handle(P.run.tick(Date.now())); if (P) paint(); }
  function playerClick(ev) {
    const el = ev.target.closest('[data-act]'); if (!el || !P) return;
    const d = el.dataset, now = Date.now(), r = P.run;
    if (P.over) { const to = d.to; close(); go(to); return; }
    sound.unlock();
    if (d.act === 'toggle') { if (r.paused) { r.resume(now); keepAwake(true); } else { r.pause(now); keepAwake(false); store(); } enter(); }
    else if (d.act === 'done-set') { keepAwake(true); handle(r.finishManual(now)); }
    else if (d.act === 'skip') { keepAwake(true); handle(r.skip(now)); }
    else if (d.act === 'prev') { keepAwake(true); handle(r.back(now)); }
    else if (d.act === 'more') r.addTime(15);
    else if (d.act === 'kg') { const b = blockNow(); P.kg[b] = clamp(P.kg[b] + d.d * loadStep(), -100, 200); enter(); store(); }
    else if (d.act === 'reps') { P.reps = clamp((P.reps ?? r.step.count) + +d.d, 0, 100); enter(); }
    else if (d.act === 'grade') { P.grade = shiftGrade(P.grade || startGrade(P.workout), +d.d); enter(); }
    else if (d.act === 'climb') { P.grade = P.grade || startGrade(P.workout); P.climbs.push({ g: P.grade, sent: d.v === '1' }); enter(); store(); }
    else if (d.act === 'climb-undo') { P.climbs.pop(); enter(); store(); }
    else if (d.act === 'end') { r.pause(now); keepAwake(false); P.ending = true; enter(); }
    else if (d.act === 'keep') { P.ending = false; r.resume(now); keepAwake(true); enter(); }
    else if (d.act === 'end-save') finish();
    else if (d.act === 'end-drop') { S.run = null; save(); close(); render(); }
    if (P) paint();
  }
  /* The block a weight change applies to: the current one, or the next while resting. */
  function blockNow() { const s = P.run.steps.slice(P.run.i).find(x => x.block !== undefined); return s ? s.block : P.workout.blocks.length - 1; }
  function enter() {
    const r = P.run, s = r.step, next = r.steps.slice(r.i + 1).find(x => x.type !== 'rest'), b = blockNow(), block = P.workout.blocks[b];
    const at = s.block !== undefined ? s : next, resting = s.type === 'rest' || s.type === 'prep';
    const where = at ? [at.sets > 1 && `Set ${at.set} of ${at.sets}`, at.side || (at.reps > 1 && `rep ${at.rep} of ${at.reps}`)].filter(Boolean).join(', ') : '';
    const word = r.paused && !P.ending ? 'Paused' : { prep: 'Get ready', rest: 'Rest', work: 'Go', manual: 'Go' }[s.type];
    P.el.dataset.phase = r.paused ? 'paused' : s.type;
    const stepper = (act, label, out) => `<div class="t-step"><span>${label}</span><button type="button" data-act="${act}" data-d="-1" aria-label="Less: ${label}">−</button><output>${out}</output><button type="button" data-act="${act}" data-d="1" aria-label="More: ${label}">+</button></div>`;
    const focused = document.activeElement && P.el.contains(document.activeElement) ? document.activeElement.dataset : null;
    const target = s.type === 'manual' && s.count > 1;
    /* The readout is drawn twice: light on the dark wall, and dark on the colour. The colour copy is
       clipped to the level, so everything on screen flips where the edge passes through it. */
    const face = copy => `<div class="t-face" ${copy ? 'aria-hidden="true"' : ''}>
        <div class="t-name"><b>${esc(P.workout.name)}</b><span data-q="left"></span></div>
        ${at && at.sets > 1 ? `<div class="t-pips">${Array.from({ length: at.sets }, (_, i) => `<i class="${i + 1 < at.set ? 'done' : i + 1 === at.set ? 'now' : ''}"></i>`).join('')}</div>` : '<div class="t-pips"></div>'}
        <p class="t-word" ${copy ? '' : 'aria-live="polite"'}>${word}</p>
        <div class="t-digit-box"><p class="t-digits" data-q="digits" ${copy ? '' : 'role="timer"'} ${target ? `data-n="${String(P.reps ?? s.count).length}"` : ''}>${target ? P.reps ?? s.count : ''}</p></div>
        <h2>${resting && next ? 'Next: ' : ''}${esc(resting ? next?.name || '' : s.name)}</h2><p class="t-where">${esc(target ? [s.unit, where.replace('Set', 'set')].filter(Boolean).join(', ') : where) || '&nbsp;'}</p></div>`;
    P.ridge = ridge(at ? at.set * 7 + at.rep : 0);
    P.el.innerHTML = `<div class="t-pic">${face(false)}<div class="t-ink">${facets(P.ridge)}${face(true)}</div><button type="button" class="t-end" data-act="end" ${P.ending ? 'hidden' : ''}>End</button></div>
      <div class="t-dock">${P.ending ? `<h2>End this workout?</h2>${btn('keep', 'Keep going')}${P.worked || P.loads.length || P.climbs.length ? btn('end-save', 'End and save what I did', 'secondary') : ''}${btn('end-drop', 'End without saving', 'secondary')}` : `
        ${s.type === 'manual' && s.unit === 'reps' ? stepper('reps', 'Reps done', P.reps ?? s.count) : ''}
        ${block.load ? stepper('kg', 'Weight', loadText(P.kg[b])) : ''}
        ${P.workout.climbs && s.type !== 'prep' ? tally(P.climbs, P.grade, P.workout) : ''}
        ${P.noLock && s.type === 'prep' ? '<p class="t-hint">This browser cannot keep the screen on. Set auto-lock to Never while you train: beeps stop when the phone locks.</p>' : ''}
        <div class="t-controls"><button type="button" data-act="prev" aria-label="Back">${ICON.prev}</button>
        ${s.type === 'manual' && !r.paused ? '<button type="button" class="t-go" data-act="done-set">Done</button>' : `<button type="button" class="t-go" data-act="toggle">${r.paused ? 'Resume' : 'Pause'}</button>`}
        <button type="button" data-act="skip" aria-label="Skip">${ICON.skip}</button>
        <button type="button" data-act="more" ${s.type === 'rest' ? '' : 'disabled'} aria-label="Add 15 seconds">+15</button></div>`}</div>`;
    P.ink = P.el.querySelector('.t-ink'); P.rock = P.el.querySelector('.t-facets');
    if (focused) { const f = [...P.el.querySelectorAll('[data-act]')].find(x => x.dataset.act === focused.act && x.dataset.d === focused.d) || P.el; f.focus(); }
    paint(); animate();
  }
  const ICON = {
    prev: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5h3v14H5zM20 5v14L9 12z"/></svg>',
    skip: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M16 5h3v14h-3zM4 5v14l11-7z"/></svg>',
  };
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  /* The top edge of the colour is a line of rock facets, different for every rep. x and y in %. */
  function ridge(seed) {
    const rnd = i => { const v = Math.sin(seed * 12.9898 + i * 78.233) * 43758.5453; return v - Math.floor(v); };
    return [0, 1, 2, 3, 4, 5].map(i => [i === 0 ? 0 : i === 5 ? 100 : i * 20 - 7 + rnd(i) * 14, (i % 2 ? 0 : 5) + rnd(i + 9) * 4]);
  }
  function facets(top) {
    const low = top.map(([x], i) => [clamp(x + (i % 2 ? 9 : -9), 0, 100), 20 + (i * 37 % 23)]), tri = [];
    for (let i = 0; i < 5; i++) tri.push([top[i], top[i + 1], low[i], i % 3], [top[i + 1], low[i], low[i + 1], (i + 1) % 3], [low[i], low[i + 1], [i * 25, 100], (i + 2) % 3]);
    return `<svg class="t-facets" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">${tri.map(t => `<polygon class="f${t[3]}" points="${t.slice(0, 3).map(q => q.map(n => n.toFixed(1)).join()).join(' ')}"/>`).join('')}</svg>`;
  }
  function beat() { if (P && !calm.matches) P.el.querySelectorAll('[data-q=digits]').forEach(d => d.animate([{ transform: 'scale(1.14)' }, { transform: 'scale(1)' }], { duration: 380, easing: 'cubic-bezier(.2,.8,.2,1)' })); }
  function paint() {
    const now = Date.now(), r = P.run, left = r.timeLeft(now), each = (k, f) => P.el.querySelectorAll(`[data-q=${k}]`).forEach(f);
    const text = r.step.type === 'manual' ? clock(Math.floor(r.elapsed(now) / 1000)) : clock(r.remaining(now) / 1000);   // climbs count up
    if (!(r.step.type === 'manual' && r.step.count > 1)) each('digits', d => { if (d.textContent !== text) { d.textContent = text; d.dataset.n = text.length; } });
    const mins = `${Math.ceil(left / 60)} min left`;
    each('left', d => { if (d.textContent !== mins) d.textContent = mins; });
    level(now);
  }
  function level(now) {
    const r = P.run, timed = r.step.type !== 'manual';
    let f = timed ? clamp(r.remaining(now) / (r.step.secs * 1000), 0, 1) : 1;
    if (calm.matches) f = timed ? Math.ceil(r.remaining(now) / 1000) / r.step.secs : 1;
    else { const t = clamp((now - P.entered) / 450, 0, 1); f *= 1 - (1 - t) ** 3; }   // each phase floods in
    const y = (1 - Math.min(1, f)) * 109 - 9;   // % of the picture; -9 hides the ridge when full
    P.ink.style.clipPath = `polygon(${P.ridge.map(([a, b]) => `${a.toFixed(1)}% ${(b + y).toFixed(2)}%`).join()},100% 101%,0 101%)`;
    P.rock.style.transform = `translateY(${y.toFixed(2)}%)`;
  }
  /* Short steps move visibly, so draw them every frame. Long rests get by on the 10-a-second tick. */
  function animate() {
    if (!P || P.over || P.raf) return;
    const run = () => {
      P && (P.raf = 0);
      if (!P || P.over || document.hidden) return;
      const now = Date.now(), r = P.run;
      level(now);
      if (!calm.matches && (now - P.entered < 500 || (!r.paused && r.step.secs <= 30))) P.raf = requestAnimationFrame(run);
    };
    P.raf = requestAnimationFrame(run);
  }
  function close() {
    clearInterval(P.timer); cancelAnimationFrame(P.raf); keepAwake(false); (P.lights || []).forEach(clearTimeout); if (P.wall) P.wall.destroy(); P.el.remove(); document.body.classList.remove('t-lock');
    const o = P.opener; P = null; if (o && o.isConnected) o.focus();
  }
  function finish(whole) {   // saved straight away; the entry screen only edits it
    P.run.pause(Date.now());
    const w = P.workout, e = { id: uid(), ts: Date.now(), date: today(), workoutId: w.id, name: w.name, cat: w.cat, minutes: Math.max(1, Math.round(P.run.activeMs / 60000)), effort: w.effort || 6, loads: P.loads, climbs: P.climbs, notes: '', ...P.meta };
    S.log.push(e);
    if (w.id !== 'timer') S.loads[w.id] = Object.fromEntries(P.kg.map((k, i) => [i, k]).filter(([i]) => w.blocks[i].load));
    const s = P.meta.sessionId && S.active && S.active.sessions.find(x => x.id === P.meta.sessionId && x.date === P.meta.sessionDate);
    if (s && !s.done.includes(w.id)) s.done.push(w.id);
    S.run = null; save();
    if (!whole) { close(); go('entry/' + e.id); return; }
    const next = s && s.workouts.find(x => !s.done.includes(x) && workoutById(x)), sent = P.climbs.filter(c => c.sent).length;
    const facts = [[P.sets || 0, P.sets === 1 ? 'set' : 'sets'], P.tension ? [clock(P.tension), P.tension < 60 ? 'seconds of work' : 'of work'] : null, sent ? [sent, 'sent'] : null].filter(Boolean);
    clearInterval(P.timer); keepAwake(false); P.over = true; P.el.dataset.phase = 'done';
    P.el.innerHTML = `<div class="t-pic"><div class="t-ink">${facets(ridge(3))}<div class="t-face"><div class="t-name"><b>${esc(w.name)}</b></div>
      <p class="t-word" role="status">Done</p><div class="t-digit-box"><p class="t-digits" data-n="${String(e.minutes).length}">${e.minutes}</p></div><h2>${e.minutes === 1 ? 'minute' : 'minutes'}</h2>
      <div class="t-facts">${facts.map(([n, l]) => `<span><b>${n}</b>${l}</span>`).join('')}</div></div></div></div>
      <div class="t-dock">${next ? btn('leave', `Next: ${esc(workoutById(next).name)}`, '', `data-to="workout/${encodeURIComponent(next)}/${s.id}"`) : ''}${btn('leave', 'How did it feel?', next ? 'secondary' : '', `data-to="entry/${e.id}"`)}</div>`;
    if (window.Wall) topOut(P.sets || 1);
    P.el.focus();
  }
  /* With wall.js loaded, the finish screen is the 3D wall: one hold per set, lit from the ground up. */
  function topOut(sets) {
    const pic = P.el.querySelector('.t-pic'), canvas = document.createElement('canvas'), n = Math.min(sets, 12);
    canvas.setAttribute('aria-hidden', 'true'); pic.prepend(canvas);
    P.el.classList.add('t-topout');
    /* The wall is 2 units wide. Holds go below the text, or beside it when the screen is wide. */
    const w = pic.clientWidth, half = pic.clientHeight / w, wide = half < 1, text = pic.querySelector('.t-facts').getBoundingClientRect().bottom - pic.getBoundingClientRect().top;
    const size = clamp(((wide ? 2 * half : 2 * half - text * 2 / w) - 0.1) / (n + 1) * 0.72, 0.09, 0.23);
    const low = -half + size + 0.04, top = Math.max(low, half - size - 0.08 - (wide ? 0 : text * 2 / w)), mid = wide ? 0.56 : 0, reach = wide ? 0.55 : 1;
    const holds = Array.from({ length: n }, (_, i) => ({
      x: mid + reach * (i % 2 ? 1 : -1) * (0.36 + 0.2 * Math.sin(i * 2.3 + 1)), y: n === 1 ? (low + top) / 2 : low + (top - low) * i / (n - 1),
      size, rot: Math.sin(i * 4.1) * 0.35, type: [0, 3, 1, 4, 2][i % 5], color: ['#ff6d52', '#1fc0ab', '#ffc62e'][i % 3], lit: calm.matches ? 1 : 0,
    }));
    P.wall = Wall.create(canvas, { holds });
    if (!P.wall) { canvas.remove(); P.el.classList.remove('t-topout'); return; }   // no WebGL: keep the flat picture
    if (!calm.matches) P.lights = holds.map((_, i) => setTimeout(() => { P.wall.light(i, 1); P.wall.pop(i); }, 350 + i * Math.min(260, 2200 / n)));
  }
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && P && !P.over) { if (!P.run.paused) keepAwake(true); tick(); if (P && !P.over) animate(); }
  });
  window.addEventListener('resize', () => { if (P && !P.over) paint(); });

  // ---------------------------------------------------------------- public
  function attach(el) {
    const box = document.createElement('div'); box.className = 'training';
    box.addEventListener('click', onClick); box.addEventListener('input', onInput); box.addEventListener('change', onInput);
    el.replaceChildren(box);
    return box;
  }
  window.addEventListener('hashchange', () => {
    note = ''; chartPick = null;
    if (draft && draft.for !== location.hash) draft = null;
    const r = route(); if (!r) return;
    render(); window.scrollTo(0, 0);
  });
  window.Training = {
    mount(el) {
      root = attach(el);
      el.addEventListener('viewshow', render);
      if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
      render();
    },
    mountHistory(el) { historyRoot = attach(el); render(); },
    activeDays: () => [...new Set(S.log.map(l => l.date))],
    summary() {
      if (S.run) return { title: S.run.workout.name, detail: 'Not finished. Carry on where you stopped.', href: '#/train' };
      const s = nextSession();
      if (s) return { title: sessionName(s), detail: `${niceDate(s.date)}, about ${minsOf(s.workouts, s.scale)} min`, href: '#/train/session/' + s.id };
      return { title: S.active ? 'Plan finished' : 'Pick a training plan', detail: S.active ? 'Choose what is next' : 'Plans, workouts and a hang timer', href: '#/train/plans' };
    },
  };
})();
