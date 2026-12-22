/* Train tab: today's session, workouts, plans, interval player and training log.
   window.Training = { mount(el), mountHistory(el), summary(), activeDays() }
   Everything is saved in this browser (localStorage 'training.v1'); no server calls.
   Screens live under #/train/... so links and the back button work. */
(function () {
  'use strict';
  const D = window.TrainingData, E = window.TrainingEngine, Demos = window.TrainingDemos;
  const HERE = document.currentScript.src;
  const KEY = 'training.v1';
  const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const V = Array.from({ length: 16 }, (_, i) => 'V' + i);
  const YDS = ['5.6', '5.7', '5.8', '5.9', ...[10, 11, 12, 13].flatMap(n => ['a', 'b', 'c', 'd'].map(l => `5.${n}${l}`))];
  const KG_LB = 2.20462;

  // ---------------------------------------------------------------- state
  const blank = () => ({
    settings: { unit: 'kg', volume: 0.7, vibrate: true, voice: false, prep: 10, bodyweight: null, experience: null },
    overrides: {}, loads: {}, custom: [], plans: [], active: null, timer: null, log: [], tests: [], run: null,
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
    if (isObj(raw.timer) && isObj(raw.timer.block) && D.timerPresets[raw.timer.preset]) s.timer = raw.timer;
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
  /* Minutes for workouts done back to back, counted the way the player runs them. */
  const minsOf = (ids, scale) => { const ws = ids.map(tuned).filter(Boolean).map(w => E.scaled(w, scale)); return ws.length ? E.minutes(playable(ws)) : 0; };
  /* What a session is about: its first workout after the warm-up. The list below it names the rest. */
  const sessionName = s => { const ws = s.workouts.map(workoutById).filter(Boolean); return (ws.find(w => w.cat !== 'warmup') || ws[0] || { name: 'Session' }).name; };
  const EFFORT = [[3, 'Easy'], [5, 'Moderate'], [8, 'Hard'], [10, 'All out']];
  const effortOf = n => n <= 3 ? 3 : n <= 6 ? 5 : n <= 8 ? 8 : 10;
  const effortWord = n => EFFORT.find(e => e[0] === effortOf(n))[1];
  /* A block in words, e.g. "5 sets of 6 × 7 s, 3 s rest. 2 min 30 s between sets." */
  function inWords(b) {
    const many = u => u === 'try' ? 'tries' : u + 's', reps = b.reps || 1;
    const one = b.count === 1 ? `${reps} ${reps === 1 ? b.unit || 'rep' : many(b.unit || 'rep')}`
      : `${reps > 1 && !b.sides ? reps + ' × ' : ''}${b.count ? `${b.count} ${b.unit || 'reps'}` : secsText(b.work)}${b.sides ? ' each side' : ''}`;
    const gaps = [reps > 1 && !b.sides && b.rest && `${secsText(b.rest)} rest between`, b.sets > 1 && b.setRest && `${secsText(b.setRest)} between sets`].filter(Boolean);
    return `${b.sets > 1 ? `${b.sets} sets of ${one}` : one}${gaps.length ? '. ' + gaps[0][0].toUpperCase() + gaps.join(', ').slice(1) : ''}`;
  }
  const nextSession = () => S.active && S.active.sessions.find(s => s.date >= today() && !E.sessionDone(s));
  const missed = () => S.active ? S.active.sessions.filter(s => s.date < today() && !E.sessionDone(s)) : [];
  const lastTest = id => S.tests.filter(t => t.test === id).sort((a, b) => a.date < b.date ? 1 : -1)[0];
  function suggested(w) {
    if (!w.suggest) return null;
    const t = lastTest(w.suggest.test);
    return t ? E.suggestLoad(t.value, S.settings.bodyweight, w.suggest.pct) : null;
  }

  /* "Last time 5 kg, moderate. Try 7.5 kg." Null until the exercise has been logged with weight. */
  function loadAdvice(id, name) {
    const last = E.lastLoad(S.log, id, name), w = workoutById(id);
    if (!last) return null;
    const hold = (w && w.cat === 'fingers' && S.settings.experience === 'new') || E.rampedUp(S.log, today());
    const next = clamp(E.nextLoad(last, loadStep(), today(), hold), -100, 200);
    return { last, next, text: `Last time ${loadText(last.kg)}, ${effortWord(last.effort).toLowerCase()}.`, short: `Last ${loadText(last.kg)}, ${next === last.kg ? 'same again' : 'try ' + loadText(next)}` };
  }

  // ---------------------------------------------------------------- screens
  let root = null, historyRoot = null, draft = null, day = null, picked = null, chartPick = null, allLogs = false, note = '';
  const go = path => { const h = '#/train' + (path ? '/' + path : ''); if (location.hash === h) render(); else location.hash = h; };
  /* Inside the app the log is the Progress tab; on its own page it is #/train/log. */
  const inApp = () => !!document.getElementById('training-history');
  const goLog = () => { if (inApp()) location.hash = '#/progress'; else go('log'); };
  const link = path => path === 'log' && inApp() ? '#/progress' : `#/train${path ? '/' + path : ''}`;
  const btn = (act, label, cls = '', data = '') => `<button type="button" class="btn ${cls}" data-act="${act}" ${data}>${label}</button>`;
  const back = (path, label) => `<a class="t-back" href="${link(path)}">‹ ${esc(label)}</a>`;

  const row = (href, title, sub, right = '') => `<a class="t-row" href="${href}"><span><b>${esc(title)}</b><small>${esc(sub)}</small></span><span class="t-right">${right}</span></a>`;
  const workoutRow = w => row(link('workout/' + encodeURIComponent(w.id)), w.name, w.summary, `${E.minutes(tuned(w.id))} min`);
  const startBar = html => `<div class="t-bar">${html}</div>`;   // the one main action, always in reach above the tab bar
  const runCard = () => S.run && !P ? `<section class="card t-note"><b>${esc(S.run.workout.name)} is not finished.</b><div class="t-actions">${btn('resume-run', 'Carry on')}${btn('drop-run', 'Discard', 'secondary')}</div></section>` : '';
  /* The whole tab is one page: the day (from the plan), a timer, workouts by goal. */
  function trainView() {
    const a = S.active;
    return `<header class="t-head"><h1>Train</h1><a href="${link('settings')}" aria-label="Training settings">${ICON.gear}</a></header>
      ${a ? weekStrip() + dayCard() : `<section class="card t-daycard"><h2>Follow a plan</h2><p>Tell it your training days and it lays out each session for you, warm-up included.</p><a class="btn" href="${link('plans')}">Choose a plan</a></section>`}
      <div class="t-links">${row(link('timer'), 'Quick timer', timerWords(), ICON.go)}</div>
      <h3>Workouts</h3>
      <div class="t-goals">${goals().map(([id, name, , n]) => `<a href="${link('goal/' + id)}"><b>${name}</b><small>${n}</small></a>`).join('')}</div>
      <div class="t-links">${row(link('build'), 'Make your own workout', 'Any exercises, sets and rests', ICON.go)}
      ${row(link('entry/new'), 'Log a climbing session', 'For days without the timer', ICON.go)}</div>`;
  }
  const GOALS = { warmup: 'Do one before anything hard.', fingers: 'Hold smaller edges for longer.', strength: 'Do harder single moves.', pe: 'Keep climbing hard when you are pumped.', endurance: 'Climb longer before the pump starts.',
    technique: 'Use less energy on every move.', conditioning: 'Train what climbing misses.', mobility: 'Reach higher feet and stay loose.' };
  const goals = () => [...(S.custom.length ? [['mine', 'My workouts', 'The ones you made.', S.custom.length]] : []),
    ...Object.entries(D.categories).map(([c, l]) => [c, l, GOALS[c], D.workouts.filter(w => w.cat === c).length])];
  function goalView(id) {
    const g = goals().find(x => x[0] === id);
    if (!g) return back('', 'Train') + '<p>No workouts here yet.</p>';
    return back('', 'Train') + `<h2>${g[1]}</h2><p class="t-meta">${g[2]}</p><div class="t-links">${(id === 'mine' ? S.custom : D.workouts.filter(w => w.cat === id)).map(workoutRow).join('')}</div>`;
  }

  function weekStrip() {
    const at = day || today(), start = E.addDays(at, -E.parseKey(at).getDay()), a = S.active;
    const week = (a.sessions.filter(s => s.date <= at).pop() || a.sessions[0]).week;
    return `<a class="t-planline" href="${link('active')}"><span><b>${esc(a.name)}</b><small>Week ${week} of ${a.weeks}</small></span>${ICON.go}</a>
      <div class="t-week" role="group" aria-label="Days">${Array.from({ length: 7 }, (_, i) => {
        const k = E.addDays(start, i), s = a.sessions.find(x => x.date === k), trained = S.log.some(l => l.date === k) || (s && s.done.length === s.workouts.length);
        const st = trained ? 'done' : s && !s.skipped ? 'plan' : 'none', word = { done: 'trained', plan: 'session planned', none: 'nothing planned' }[st];
        return `<button type="button" data-act="day" data-v="${k}" class="t-day ${st}" aria-pressed="${k === at}" aria-label="${k === today() ? 'Today' : DAYS[i]} ${E.parseKey(k).getDate()}, ${word}"><small>${DAYS[i]}</small><b>${E.parseKey(k).getDate()}</b><i>${st === 'done' ? '✓' : ''}</i></button>`; }).join('')}</div>`;
  }
  const sessionRun = s => s.workouts.filter(x => !s.done.includes(x) && workoutById(x)).map(x => structuredClone(E.scaled(tuned(x), s.scale)));
  const shortRun = (s, mins) => E.shorten(sessionRun(s), mins, ws => E.minutes(playable(ws)));
  const whenText = k => k === today() ? 'Today' : niceDate(k);
  function dayCard() {
    const at = day || today(), a = S.active, s = a.sessions.find(x => x.date === at), late = missed();
    const missedLine = at === today() && late.length ? `<div class="t-missed"><p>You missed ${late.length === 1 ? `${esc(sessionName(late[0]))}, ${esc(niceDate(late[0].date))}` : `${late.length} sessions`}.</p><div class="t-actions">${btn('shift-plan', 'Do it today', 'secondary')}${btn('skip-missed', 'Skip it', 'secondary')}</div><small>Doing it today moves the rest of the plan back to fit.</small></div>` : '';
    if (!s) {
      const next = a.sessions.find(x => x.date > at && !E.sessionDone(x)), over = !nextSession() && !late.length;
      return `<section class="card t-daycard">${over ? `<h2>Plan finished</h2><p>Repeat a self-test to see what changed, then pick your next plan.</p><a class="btn" href="${link('plans')}">Choose a plan</a>`
        : `<p class="t-when">${whenText(at)}</p><h2>Rest day</h2>${next ? `<p>Next is ${esc(sessionName(next))}. <button type="button" class="t-text" data-act="day" data-v="${next.date}">${esc(whenText(next.date))}</button></p>` : ''}`}${missedLine}</section>`;
    }
    const done = s.workouts.every(x => s.done.includes(x)), started = s.done.length > 0, ask = s.workouts.map(workoutById).filter(Boolean).some(needsExperience);
    const short = started || at !== today() || (ask && !S.settings.experience) ? [] : [35, 20].map(m => [m, E.minutes(playable(shortRun(s, m)))]).filter(([, n], i, all) => n < minsOf(s.workouts, s.scale) - 4 && n !== all[i - 1]?.[1]);
    const label = started ? 'Continue session' : at === today() ? 'Start session' : at < today() ? 'Do it now' : 'Start it early';
    return `<section class="card t-daycard"><p class="t-when">${whenText(at)}${s.scale < 1 ? ', easy week' : ''}</p>
      <div class="t-title"><h2>${esc(sessionName(s))}</h2><span>${minsOf(started && !done ? s.workouts.filter(x => !s.done.includes(x)) : s.workouts, s.scale)} min${started && !done ? ' left' : ''}</span></div>
      <ol class="t-steps">${s.workouts.map((x, i) => { const w = tuned(x); if (!w) return ''; const ok = s.done.includes(x);
        return `<li><a href="${link(`workout/${encodeURIComponent(x)}/${s.id}`)}"><i class="${ok ? 'done' : ''}">${ok ? '✓' : i + 1}</i><span>${esc(w.name)}</span><small>${ok ? 'Done' : E.minutes(E.scaled(w, s.scale)) + ' min'}</small></a></li>`; }).join('')}</ol>
      ${done ? '<p class="t-ok">Session done.</p>' : s.skipped ? `<p class="t-meta">Skipped.</p>${btn('skip-session', 'Put it back', 'secondary', `data-id="${s.id}"`)}`
        : `${ask ? experienceCard() : ''}${ask && !S.settings.experience ? '' : btn('start-session', label, at === today() || started ? '' : 'secondary', `data-id="${s.id}"`)}
          <details class="t-more"><summary>Move, skip or shorten</summary>${short.length ? `<p class="t-lab">Short on time?</p><div class="t-chips">${short.map(([m, n]) => `<button type="button" data-act="start-short" data-id="${s.id}" data-v="${m}">Do it in ${n} min</button>`).join('')}</div>` : ''}<label class="t-field">Move to<input type="date" data-in="move-session" data-id="${s.id}" value="${s.date}"></label>${btn('skip-session', 'Skip this session', 'secondary', `data-id="${s.id}"`)}</details>`}
      ${missedLine}</section>`;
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
  function steppers(b, i, keys) {
    return keys.map(k => {
      const label = k === 'count' ? `${b.unit === 'reps' || !b.unit ? 'Reps' : 'Target ' + b.unit}` : k === 'reps' && b.count ? 'Rounds per set' : FIELDS[k][0];
      const v = k === 'after' ? (b.after ?? b.setRest ?? 0) : (b[k] ?? 0);
      return `<div class="t-step"><span>${esc(label)}</span><button type="button" data-act="bump" data-i="${i}" data-k="${k}" data-d="-1" aria-label="Less: ${esc(label)}">−</button><output>${FIELDS[k][4](v)}</output><button type="button" data-act="bump" data-i="${i}" data-k="${k}" data-d="1" aria-label="More: ${esc(label)}">+</button></div>`;
    }).join('');
  }
  function keysOf(b, i, n) {
    const keys = [b.count ? 'count' : 'work'];
    if (!b.sides && !(b.count && b.reps === 1)) keys.push('reps');
    if (b.reps > 1) keys.push('rest');
    keys.push('sets');
    if (b.sets > 1) keys.push('setRest');
    if (i < n - 1) keys.push('after');
    return keys;
  }
  const chip = (act, label, on, data) => `<button type="button" data-act="${act}" ${data} aria-pressed="${!!on}">${label}</button>`;
  function blockEditor(b, i, n) {
    return `<section class="card t-block"><label class="t-field">Exercise<input type="text" maxlength="60" data-in="block-name" data-i="${i}" value="${esc(b.name)}" placeholder="Pull-ups"></label>
      <div class="t-chips">${chip('block-kind', 'Timed', !b.count, `data-i="${i}" data-v="timed"`)}${chip('block-kind', 'Count reps', b.count, `data-i="${i}" data-v="count"`)}</div>
      ${steppers(b, i, keysOf(b, i, n))}
      <div class="t-chips">${chip('block-flag', 'Added weight', b.load, `data-i="${i}" data-v="load"`)}${b.count ? '' : chip('block-flag', 'Left, then right', b.sides, `data-i="${i}" data-v="sides"`)}</div>
      ${n > 1 ? btn('block-del', 'Remove exercise', 'quiet', `data-i="${i}"`) : ''}</section>`;
  }

  const needsExperience = w => (w.cat === 'fingers' && w.id !== 'easy-hangs' && !w.custom) || w.id === 'feet-on-ladders';
  function experienceCard() {
    const e = S.settings.experience;
    if (!e) return `<section class="card t-note"><b>How long have you climbed regularly?</b><small>Tendons adapt slower than muscles, so heavy finger work suits experienced adults.</small><div class="t-actions">${btn('experience', 'Under 2 years', 'secondary', 'data-v="new"')}${btn('experience', '2 years or more', 'secondary', 'data-v="ok"')}</div></section>`;
    if (e === 'new') return `<section class="card t-note"><b>Better for later.</b><small>With under two years of climbing, or if you are still growing, you will gain more from climbing itself. <a href="${link('workout/easy-hangs')}">Easy feet-on hangs</a> are a gentle start. You can change this answer in settings.</small></section>`;
    return '';
  }

  /* What an exercise looks like: a still beside its name, and a sheet with the loop. The loop is read whole and
     played from memory, because Safari will not play a video straight from the offline copy. */
  const demoUrl = (id, ext) => new URL(Demos.file(id, ext), HERE).href;
  const demoButton = (name, cls = '') => { const d = Demos.find(name); return d ? `<button type="button" class="t-look ${cls}" data-act="demo" data-name="${esc(name)}" aria-label="See how: ${esc(name)}"><img src="${demoUrl(d.loops[0], 'webp')}" alt="" width="60" height="60" loading="lazy"></button>` : ''; };
  /* How hard each muscle works through the loop, as small hills with a line that follows the video. Drag to look around. */
  function effortChart(e, basis) {
    const hill = pts => { const n = pts.length - 1; return `M0 26${pts.map((p, i) => `L${(i / n * 100).toFixed(1)} ${(25 - p * .22).toFixed(1)}`).join('')}L100 26Z`; };
    return `<h3>When each muscle works hardest</h3><div class="t-effort"><div class="t-hills">
      ${e.phases.map(([n, at], i) => `<span class="t-stage" style="left:${at * 100}%;width:${((e.phases[i + 1] || [0, 1])[1] - at) * 100}%">${esc(n)}</span>`).join('')}
      ${e.rows.map(([n, kind, pts]) => `<div class="${kind}"><b>${esc(n)}</b><svg viewBox="0 0 100 26" preserveAspectRatio="none" aria-hidden="true"><path d="${hill(pts)}"/></svg><i style="left:${pts.indexOf(Math.max(...pts)) / (pts.length - 1) * 100}%"></i></div>`).join('')}
      <em></em></div><p>Taller means closer to that muscle's hardest moment, marked with a dot. ${esc(basis)} The exact shape is an estimate.</p></div>`;
  }

  function showDemo(name) {
    const d = Demos.find(name), box = document.createElement('dialog');
    if (!d) return;
    const w = d.work, item = main => ([n, how]) => `<li class="${main}"><b>${esc(n)}</b>${esc(how)}</li>`;
    box.className = 'training t-demo';
    box.setAttribute('aria-label', name);
    box.innerHTML = `<div class="t-screen" tabindex="-1" autofocus></div>
      ${d.loops.length > 1 ? `<div class="t-chips">${d.loops.map((id, i) => `<button type="button" data-loop="${id}" aria-pressed="${!i}">${esc(Demos.label(id))}</button>`).join('')}</div>` : ''}
      <h2>${esc(name)}</h2>
      ${w ? `<div data-effort></div><p class="t-focus"><b>Focus</b>${esc(w.focus)}</p>
        <h3>What should work</h3><ul class="t-works">${w.main.map(item('main')).join('')}${w.help.map(item('help')).join('')}</ul>
        <p class="t-key"><i class="main"></i>Main muscles<i></i>Helping</p><p>${esc(w.feel)}</p><h3>How to do it</h3>` : ''}
      <ul>${d.cues.map(c => `<li>${esc(c)}</li>`).join('')}</ul>
      ${d.real ? `<a class="t-row" href="${esc(d.real.url)}" target="_blank" rel="noopener"><span><b>Watch it explained</b><small>${esc(d.real.title)}, on YouTube. Needs a signal.</small></span></a>` : ''}
      ${w ? '<p class="t-credit"><span data-clip></span>Anatomy: <a href="https://www.z-anatomy.com" target="_blank" rel="noopener">Z-Anatomy</a>, CC BY-SA 4.0, from BodyParts3D, The Database Center for Life Science, CC BY-SA 2.1 Japan. The muscle loops are shared under <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noopener">CC BY-SA 4.0</a>.</p>' : ''}
      <button type="button" class="btn secondary" data-close>Close</button>`;
    const screen = box.firstElementChild;
    let blobs = [], turn = 0, frame;
    const free = () => { cancelAnimationFrame(frame); blobs.forEach(b => URL.revokeObjectURL(b)); blobs = []; };
    const load = async (id, ext) => {
      const got = await fetch(demoUrl(id, ext));
      if (!got.ok) throw Error(got.status);
      return new Blob([await got.blob()], { type: 'video/mp4' });
    };
    const videoOf = (blob, label) => {
      const src = URL.createObjectURL(blob), v = Object.assign(document.createElement('video'), { muted: true, loop: true, playsInline: true, src });
      blobs.push(src);
      v.setAttribute('aria-label', label);
      return v;
    };
    async function play(id) {
      const mine = ++turn, v = Demos.versions[id], clip = v.real && Demos.clips[id], chart = box.querySelector('[data-effort]');
      free();
      screen.style.aspectRatio = `${v.w} / ${v.h}`;
      screen.style.setProperty('--shape', v.w / v.h);
      screen.innerHTML = `<img src="${demoUrl(id, 'webp')}" alt="">`;
      if (chart) {
        chart.innerHTML = v.effort ? effortChart(v.effort, w.basis) : '';
        box.querySelector('[data-clip]').innerHTML = clip ? `Clip: <a href="${esc(clip[1])}" target="_blank" rel="noopener">${esc(clip[0])}</a>, <a href="${esc(clip[3])}" target="_blank" rel="noopener">${esc(clip[2])}</a>, cropped and retimed. ` : '';
      }
      try {
        const files = await Promise.all([load(id, 'mp4'), clip ? load(id, 'real').catch(() => null) : null]);
        if (mine !== turn) return;
        const video = videoOf(files[0], `${name}, animated`), real = files[1] && videoOf(files[1], `${name}, a real climber`);
        video.controls = calm.matches && !real;
        video.addEventListener('playing', () => { screen.style.background = 'none'; screen.querySelector('img')?.remove(); }, { once: true });
        screen.append(video);
        if (real) {
          const swap = Object.assign(document.createElement('button'), { type: 'button', className: 't-flip' });
          const say = () => swap.setAttribute('aria-label', screen.classList.contains('t-real') ? 'Show the muscles large' : 'Show the real climber large');
          swap.addEventListener('click', () => { screen.classList.toggle('t-real'); say(); });
          real.className = 'real'; say();
          screen.append(real, swap);
        }
        const line = chart?.querySelector('em'), hills = chart?.querySelector('.t-hills');
        const follow = () => {                                 // keep the clip and the line in step with the muscles
          if (line && video.duration) line.style.left = video.currentTime / video.duration * 100 + '%';
          if (real && !real.seeking && Math.abs(real.currentTime - video.currentTime) > .09) real.currentTime = video.currentTime;
          frame = requestAnimationFrame(follow);
        };
        follow();
        if (hills) {
          const seek = ev => { const r = hills.getBoundingClientRect(); video.currentTime = clamp((ev.clientX - r.left) / r.width, 0, .999) * video.duration; };
          hills.addEventListener('pointerdown', ev => { hills.setPointerCapture(ev.pointerId); video.pause(); real?.pause(); seek(ev); });
          hills.addEventListener('pointermove', ev => { if (hills.hasPointerCapture(ev.pointerId)) seek(ev); });
          hills.addEventListener('lostpointercapture', () => { if (!calm.matches) { video.play(); real?.play(); } });
        }
        if (calm.matches) return;                             // reduced motion: they press play, or drag along the chart
        await Promise.all([video.play(), real?.play()]);
      } catch (e) {
        if (mine !== turn || e.name === 'AbortError') return;
        if (e.name === 'NotAllowedError') { const v = screen.querySelector('video'); if (v) v.controls = true; return; }   // low power mode
        screen.insertAdjacentHTML('beforeend', '<p>This one is not on your phone yet. Open the app once with a signal.</p>');
      }
    }
    box.addEventListener('click', ev => {
      const b = ev.target.closest('[data-loop]');
      if (b) { box.querySelectorAll('[data-loop]').forEach(x => x.setAttribute('aria-pressed', x === b)); play(b.dataset.loop); }
      else if (ev.target === box || ev.target.closest('[data-close]')) box.close();
    });
    const leave = () => box.close();
    addEventListener('hashchange', leave);
    box.addEventListener('close', () => { turn++; free(); removeEventListener('hashchange', leave); box.remove(); });
    document.body.append(box);
    box.showModal();
    play(d.loops[0]);
  }

  function workoutView(id, sessionId) {
    const w0 = workoutById(id);
    if (!w0) return back('', 'Train') + '<p>That workout no longer exists.</p>';
    const s = sessionId && S.active && session(sessionId), scale = s ? s.scale : 1;
    if (!draft || draft.for !== location.hash) draft = { for: location.hash, edit: null, changed: false, blocks: structuredClone(E.scaled(tuned(id), scale).blocks) };
    const w = { ...w0, blocks: draft.blocks }, n = w.blocks.length, sug = suggested(w0), ask = needsExperience(w0), tips = w.blocks.map(b => b.load ? loadAdvice(id, b.name) : null);
    return (s ? back('session/' + s.id, whenText(s.date)) : w0.custom ? back('goal/mine', 'My workouts') : back('goal/' + w.cat, D.categories[w.cat])) + `
      <h2>${esc(w.name)}</h2>
      <p class="t-meta">${esc([`${E.minutes(w)} min`, w.effort && effortWord(w.effort).toLowerCase(), w.place].filter(Boolean).join(', '))}${scale < 1 ? '. Cut down for your easy week' : ''}</p>
      <p>${esc(w0.custom ? '' : w.summary)}</p>${ask ? experienceCard() : ''}
      <h3>What you do</h3>
      <section class="card t-phase">${w.blocks.map((b, i) => `<div><div class="t-pick">${demoButton(b.name)}<span><b>${esc(b.name)}</b><small>${esc(inWords(b))}</small>${tips[i] ? `<small class="t-tip">${esc(tips[i].text)} <b>${tips[i].next === tips[i].last.kg ? 'Same again today' : `Try ${loadText(tips[i].next)}`}.</b></small>` : ''}</span><button type="button" class="t-text" data-act="edit-block" data-v="${i}" aria-expanded="${draft.edit === i}" aria-label="${draft.edit === i ? 'Close' : 'Change'} ${esc(b.name)}">${draft.edit === i ? 'Close' : 'Change'}</button></div>${draft.edit === i ? steppers(b, i, keysOf(b, i, n)) : ''}</div>`).join('')}
      ${draft.changed && scale === 1 ? btn('save-override', 'Keep these numbers for next time', 'secondary', `data-id="${esc(id)}"`) : ''}${S.overrides[id] ? btn('reset-override', 'Back to the original numbers', 'quiet', `data-id="${esc(id)}"`) : ''}</section>
      ${tips.some(Boolean) ? '' : sug !== null ? `<p class="t-meta">From your last max hang test, start around <b>${loadText(sug)}</b>.</p>` : w.suggest ? `<p class="t-meta">Not sure how much weight? The <a href="${link('test/max-hang')}">max hang test</a> works it out.</p>` : ''}
      ${w.how ? `<h3>How to do it well</h3><ul>${w.how.map(h => `<li>${esc(h)}</li>`).join('')}</ul>` : ''}
      ${w.caution ? `<p class="t-caution">${esc(w.caution)}</p>` : ''}
      ${w.why ? `<h3>Why it helps</h3><p>${esc(w.why)}</p>` : ''}
      ${w0.custom ? `<div class="t-actions"><a class="btn secondary" href="${link('build/' + encodeURIComponent(id))}">Edit</a>${btn('delete-custom', 'Delete', 'secondary', `data-id="${esc(id)}"`)}</div>` : ''}
      ${ask && !S.settings.experience ? '' : startBar(btn('start', 'Start', '', `data-id="${esc(id)}" data-s="${esc(sessionId || '')}"`))}`;
  }

  /* The quick timer opens on whatever was used last, so a repeat is two taps from Train. */
  const PRESET_TEXT = ['Six short hangs in a row, then a long rest.', 'One heavy hang, then a long rest.', 'Equal work and rest, for easy laps.', '20 seconds on, 10 off, eight times.'];
  const timerNow = () => S.timer || { preset: 0, block: { ...D.timerPresets[0], count: undefined } };
  const timerWords = () => `${D.timerPresets[timerNow().preset].name}: ${inWords(timerNow().block).split('. ')[0]}`;
  function timerView() {
    if (!draft || draft.for !== location.hash) draft = { for: location.hash, timer: true, preset: timerNow().preset, blocks: [{ ...timerNow().block }] };
    const b = draft.blocks[0];
    return back('', 'Train') + `<h2>Quick timer</h2>
      <div class="t-chips t-two">${D.timerPresets.map((p, i) => chip('preset', p.name, draft.preset === i, `data-v="${i}"`)).join('')}</div>
      <p class="t-meta">${PRESET_TEXT[draft.preset]}</p>
      <section class="card">${steppers(b, 0, keysOf(b, 0, 1))}
      <div class="t-chips">${chip('block-flag', 'Added weight', b.load, 'data-i="0" data-v="load"')}${chip('block-flag', 'Left, then right', b.sides, 'data-i="0" data-v="sides"')}</div></section>
      <a class="btn quiet" href="${link('build/timer')}">Save as a workout</a>
      ${startBar(btn('start-timer', `Start, ${E.minutes(draft)} min`))}`;
  }
  function buildView(id) {
    if (!draft || draft.for !== location.hash) {
      const own = id && S.custom.find(w => w.id === id), t = id === 'timer' && timerNow().block;
      draft = { for: location.hash, id: own ? own.id : null, name: own ? own.name : '', cat: own ? own.cat : t ? 'fingers' : 'conditioning',
        blocks: own ? structuredClone(own.blocks) : [t ? { ...t } : { name: '', sets: 3, reps: 1, count: 10, est: 40, rest: 0, setRest: 90 }] };
    }
    const n = draft.blocks.length;
    return back(draft.id ? 'workout/' + encodeURIComponent(draft.id) : id === 'timer' ? 'timer' : '', draft.id ? draft.name : id === 'timer' ? 'Quick timer' : 'Train') + `<h2>${draft.id ? 'Edit workout' : 'Make a workout'}</h2>
      <section class="card"><label class="t-field">Name<input type="text" maxlength="60" data-in="draft-name" value="${esc(draft.name)}" placeholder="My hang session"></label>
      <label class="t-field">Goal<select data-in="draft-cat">${Object.entries(D.categories).map(([c, l]) => `<option value="${c}" ${draft.cat === c ? 'selected' : ''}>${l}</option>`).join('')}</select></label></section>
      ${draft.blocks.map((b, i) => blockEditor(b, i, n)).join('')}
      ${btn('block-add', 'Add another exercise', 'secondary')}
      ${note ? `<p role="alert" class="t-bad">${esc(note)}</p>` : ''}
      ${startBar(btn('save-custom', `Save, ${E.minutes(draft)} min`))}`;
  }

  function plansView() {
    return back(S.active ? 'active' : '', S.active ? 'Your plan' : 'Train') + `<h2>Choose a plan</h2>
      <div class="t-links">${allPlans().map(p => row(link('plan/' + encodeURIComponent(p.id)), p.name, `${p.level}. ${plural(E.planWeeks(p), 'week')}, ${plural(p.perWeek, 'day')} a week`, ICON.go)).join('')}</div>
      <div class="t-links">${row(link('plan-build'), 'Build your own plan', 'Pick workouts for each weekday', ICON.go)}</div>`;
  }
  function planView(id) {
    const p = allPlans().find(x => x.id === id);
    if (!p) return back('plans', 'Plans') + '<p>That plan no longer exists.</p>';
    if (!picked || picked.id !== id) picked = { id, start: today(), days: p.custom ? [...p.weekdays] : E.defaultDays(p.perWeek) };
    const ready = p.custom || picked.days.length === p.perWeek;
    const heavy = !p.custom && picked.days.some(d => picked.days.includes((d + 1) % 7));
    let w = 0;
    return back('plans', 'Plans') + `<h2>${esc(p.name)}</h2><p class="t-meta">${esc(p.level)}, ${plural(E.planWeeks(p), 'week')}, ${plural(p.perWeek, 'day')} a week</p><p>${esc(p.goal || p.summary)}</p>
      ${p.id === 'finger-strength' ? experienceCard() : ''}
      <section class="card"><label class="t-field">Start date<input type="date" data-in="plan-start" value="${picked.start}"></label>
      ${p.custom ? '' : `<p class="t-lab">Training days (pick ${p.perWeek})</p><div class="t-chips t-days">${DAYS.map((d, i) => `<button type="button" data-act="plan-day" data-v="${i}" aria-pressed="${picked.days.includes(i)}">${d}</button>`).join('')}</div>`}
      ${heavy ? '<p class="t-meta">You picked two days in a row. A rest day between sessions usually works better.</p>' : ''}
      ${S.active ? `<p class="t-meta">This replaces ${esc(S.active.name)}. Your log stays.</p>` : ''}
      </section>
      ${p.phases.map(ph => {
        const from = w + 1; w += ph.weeks;
        const days = ph.days || Object.keys(ph.byWeekday).filter(d => ph.byWeekday[d].length).map(d => ph.byWeekday[d]);
        const names = ph.byWeekday && Object.keys(ph.byWeekday).filter(d => ph.byWeekday[d].length).map(d => DAYS[d]);
        return `<h3>Week ${from}${ph.weeks > 1 ? ` to ${w}` : ''}: ${esc(ph.name)}</h3><section class="card t-phase">${days.map((ids, i) => `<div><b>${names ? names[i] : 'Day ' + (i + 1)}, ${minsOf(ids, ph.scale)} min</b><small>${ids.map(x => esc(workoutById(x)?.name || 'Deleted workout')).join(', ')}</small></div>`).join('')}</section>`;
      }).join('')}
      ${p.custom ? btn('delete-plan', 'Delete plan', 'quiet', `data-id="${esc(p.id)}"`) : ''}
      ${startBar(`<button type="button" class="btn" data-act="plan-start" data-id="${esc(p.id)}" ${ready ? '' : 'disabled'}>${ready ? S.active ? 'Switch to this plan' : 'Use this plan' : `Pick ${p.perWeek} training days`}</button>`)}`;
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
      ${note ? `<p role="alert" class="t-bad">${esc(note)}</p>` : ''}${startBar(btn('plan-save', 'Save plan'))}`;
  }
  function activeView() {
    const a = S.active;
    if (!a) return plansView();
    const weeks = [...new Set(a.sessions.map(s => s.week))], next = nextSession(), now = next ? next.week : 0;
    return back('', 'Train') + `<h2>${esc(a.name)}</h2><p class="t-meta">${a.sessions.filter(E.sessionDone).length} of ${plural(a.sessions.length, 'session')} done.</p>
      ${weeks.map(n => { const ss = a.sessions.filter(s => s.week === n), left = ss.filter(s => !E.sessionDone(s)).length;
        return `<details class="card t-weekbox" ${n === now ? 'open' : ''}><summary><span><b>Week ${n}${n === now ? ', now' : ''}</b><small>${esc(ss[0].phase)}</small></span><small>${left ? plural(left, 'session') : '✓ Done'}</small></summary>
          ${ss.map(s => row(link('session/' + s.id), sessionName(s), niceDate(s.date), s.skipped ? 'Skipped' : E.sessionDone(s) ? '✓ Done' : `${minsOf(s.workouts, s.scale)} min`)).join('')}</details>`; }).join('')}
      <div class="t-actions"><a class="btn secondary" href="${link('plans')}">Change plan</a>${btn('stop-plan', draft?.stop ? 'Tap again to stop' : 'Stop plan', 'secondary')}</div>`;
  }
  /* A link to a session opens Train on that day. */
  function sessionView(id) { const s = S.active && session(id); if (s) day = s.date; return trainView(); }

  // ---- log
  function entryView(id) {
    if (!draft || draft.for !== location.hash) {
      const e = id === 'new' ? { name: 'Climbing session', cat: 'strength', date: today(), minutes: 90, effort: 6, climbs: [], loads: [], notes: '' } : S.log.find(l => l.id === id);
      if (!e) return back('log', 'Log') + '<p>That entry was deleted.</p>';
      draft = { for: location.hash, isNew: id === 'new', entry: structuredClone(e), grade: null };
    }
    const e = draft.entry;
    return back('log', inApp() ? 'Progress' : 'Training log') + `<h2>${esc(e.name)}</h2>
      ${draft.isNew ? '' : `<p class="t-meta">Saved to your log. Change anything below.</p>`}
      <section class="card">${draft.isNew ? `<label class="t-field">Date<input type="date" data-in="entry-date" value="${e.date}" max="${today()}"></label>` : ''}
      <label class="t-field">Minutes<input type="number" inputmode="numeric" min="1" max="600" data-in="entry-minutes" value="${e.minutes}"></label>
      <p class="t-lab">How hard was it?</p><div class="t-chips t-four" role="group" aria-label="Effort">${EFFORT.map(([v, l]) => chip('effort', l, effortOf(e.effort) === v, `data-v="${v}"`)).join('')}</div></section>
      ${e.loads && e.loads.length ? `<h3>Sets</h3><section class="card t-phase">${e.loads.map(l => `<div><b>${esc(l.name)}, set ${l.set}${l.side ? ', ' + l.side.toLowerCase() : ''}</b><small>${[l.reps && `${l.reps} reps`, l.kg !== undefined && loadText(l.kg)].filter(Boolean).join(', ')}</small></div>`).join('')}</section>` : ''}
      ${draft.isNew || e.grades || (e.climbs || []).length ? `<h3>Climbs</h3><section class="card">${tally(e.climbs || [], draft.grade, e.grades)}</section>` : ''}
      <section class="card"><label class="t-field">Notes<textarea rows="3" maxlength="1000" data-in="entry-notes" placeholder="Edge used, skin, sleep, what to change">${esc(e.notes)}</textarea></label></section>
      ${draft.isNew ? '' : btn('entry-delete', 'Delete from log', 'quiet')}
      ${startBar(btn('entry-save', 'Save'))}`;
  }
  const isRoute = w => w && w.place === 'Routes';
  function startGrade(scale) {
    const list = scale === 'YDS' ? YDS : V, seen = S.log.flatMap(l => l.climbs || []).filter(c => list.includes(c.g));
    return seen.length ? seen[seen.length - 1].g : list[scale === 'YDS' ? 4 : 3];
  }
  function tally(climbs, g, scale) {
    g = g || startGrade(scale);
    return `<div class="t-step"><span>Grade</span><button type="button" data-act="grade" data-d="-1" aria-label="Easier">−</button><output>${g}</output><button type="button" data-act="grade" data-d="1" aria-label="Harder">+</button></div>
      <div class="t-actions">${btn('climb', 'Sent', 'secondary', 'data-v="1"')}${btn('climb', 'Fell', 'secondary', 'data-v="0"')}</div>
      ${climbs.length ? `<div class="t-climbs"><p>${climbs.map(c => `<span class="${c.sent ? 't-sent' : ''}">${esc(c.g)} ${c.sent ? '✓' : '×'}</span>`).join('')}</p><button type="button" class="t-text" data-act="climb-undo">Undo</button></div>` : ''}`;
  }
  const shiftGrade = (g, d) => { const list = V.includes(g) ? V : YDS; return list[clamp(list.indexOf(g) + d, 0, list.length - 1)]; };

  function historyHtml() {
    const t = today(), W = E.weekly(S.log, t, 8), now = W[7], max = Math.max(60, ...W.map(w => w.minutes));
    if (!S.log.length && !S.tests.length) return `<section class="card"><b>No training logged yet</b><p>Every workout you finish with the timer is saved here on its own.</p><a class="btn" href="${link()}">Go to Train</a></section>${testsHtml()}`;
    const sel = W[chartPick ?? 7], short = k => E.parseKey(k).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
    const from = E.addDays(t, -27), cats = {};
    S.log.filter(l => l.date >= from && l.date <= t).forEach(l => (l.parts || [l]).forEach(x => { cats[x.cat] = (cats[x.cat] || 0) + (x.minutes || 0); }));
    const cl = Object.entries(cats).sort((a, b) => b[1] - a[1]), cm = Math.max(1, ...cl.map(c => c[1]));
    const sent = {};
    S.log.forEach(l => (l.climbs || []).forEach(c => { if (c.sent && V.includes(c.g)) sent[c.g] = (sent[c.g] || 0) + 1; }));
    const gl = Object.entries(sent).sort((a, b) => V.indexOf(b[0]) - V.indexOf(a[0])), gm = Math.max(1, ...gl.map(c => c[1]));
    const bars = (list, m, name, val) => `<div class="t-bars">${list.map(([k, v]) => `<div><span>${esc(name(k))}</span><i><b style="width:${Math.max(2, v / m * 100)}%"></b></i><span>${val(v)}</span></div>`).join('')}</div>`;
    const bests = Object.values(E.bestLoads(S.log)).filter(b => b.kg > 0 && workoutById(b.id)).sort((a, b) => a.date < b.date ? 1 : -1).slice(0, 5);
    const recent = [...S.log].sort((a, b) => a.date === b.date ? (b.ts || 0) - (a.ts || 0) : a.date < b.date ? 1 : -1);
    return `${E.rampedUp(S.log, t) ? '<section class="card t-note"><b>Big jump this week</b><small>The last 7 days are well above your usual load. An easier few days will help it sink in.</small></section>' : ''}
      <section class="card"><p class="t-lab">Training time, last 8 weeks</p>
        <p class="t-big">${sel.minutes} <small>min in ${plural(sel.sessions, 'session')}, ${sel === now ? 'last 7 days' : `${short(sel.start)} to ${short(sel.end)}`}</small></p>
        <div class="t-chart">${W.map((w, i) => `<button type="button" data-act="week" data-v="${i}" aria-pressed="${sel === w}" aria-label="${short(w.start)} to ${short(w.end)}: ${w.minutes} minutes, ${plural(w.sessions, 'session')}" title="${short(w.start)} to ${short(w.end)}: ${w.minutes} min"><i style="height:${w.minutes ? Math.max(3, w.minutes / max * 100) : 0}%"></i></button>`).join('')}</div>
        <div class="t-axis"><span>${short(W[0].start)}</span><span>Today</span></div></section>
      ${cl.length ? `<section class="card"><p class="t-lab">Where it went, last 4 weeks</p>${bars(cl, cm, k => D.categories[k] || k, v => `${v} min`)}</section>` : ''}
      ${bests.length ? `<h3>Your best weights</h3><div class="t-links">${bests.map(b => row(link('workout/' + encodeURIComponent(b.id)), (workoutById(b.id) || b).name, `${niceDate(b.date)}${workoutById(b.id)?.blocks.length > 1 ? ', ' + b.name.toLowerCase() : ''}`, loadText(b.kg))).join('')}</div>` : ''}
      ${gl.length ? `<section class="card"><p class="t-lab">Boulders sent, by grade</p>${bars(gl, gm, k => k, v => v)}</section>` : ''}
      ${testsHtml()}
      <h3>Sessions</h3><div class="t-links">${recent.slice(0, allLogs ? 500 : 8).map(l => row(link('entry/' + encodeURIComponent(l.id)), l.name, `${niceDate(l.date)}, ${effortWord(l.effort).toLowerCase()}${(l.climbs || []).length ? `, ${plural(l.climbs.length, 'climb')}` : ''}`, `${l.minutes} min`)).join('')}</div>
      ${recent.length > 8 && !allLogs ? btn('all-logs', `Show all ${recent.length} sessions`, 'secondary') : ''}
      <a class="btn quiet" href="${link('entry/new')}">Log a climbing session</a>`;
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
    return back('', 'Train') + `<h2>Settings</h2><section class="card">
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
      case 'goal': return goalView(a);
      case 'workout': return workoutView(a, b);
      case 'timer': return timerView();
      case 'build': return buildView(a);
      case 'plans': return plansView();
      case 'plan': return planView(a);
      case 'plan-build': return planBuildView();
      case 'active': return activeView();
      case 'session': return sessionView(a);
      case 'log': return back('', 'Train') + '<h2>Training log</h2>' + historyHtml();
      case 'entry': return entryView(a);
      case 'test': return testView(a);
      case 'settings': return settingsView();
      default: return trainView();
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
  const keepTimer = () => { if (draft.timer) { S.timer = { preset: draft.preset, block: draft.blocks[0] }; save(); } };
  const session = id => S.active.sessions.find(s => s.id === id);
  const actions = {
    day: d => { day = d.v; if (route()[0]) { go(''); return false; } },
    'edit-block': d => { draft.edit = draft.edit === +d.v ? null : +d.v; },
    'all-logs': () => { allLogs = true; },
    preset: d => { draft.preset = +d.v; draft.blocks = [{ ...D.timerPresets[d.v] }]; keepTimer(); },
    bump: d => { const b = draft.blocks[d.i]; if (d.k === 'after' && b.after === undefined) b.after = b.setRest || 0; bump(b, d.k, +d.d); draft.changed = true; keepTimer(); },
    'block-kind': d => { const b = draft.blocks[d.i]; if (d.v === 'count') { b.count = b.count || 8; b.est = b.est || 40; delete b.work; if (b.sides) { delete b.sides; b.reps = 1; } } else { delete b.count; delete b.unit; b.work = b.work || 10; } },
    'block-flag': d => { const b = draft.blocks[d.i]; b[d.v] = !b[d.v]; if (d.v === 'sides') b.reps = b.sides ? 2 : 1; keepTimer(); },
    'block-add': () => { draft.blocks.push({ name: '', sets: 3, reps: 1, count: 10, est: 40, rest: 0, setRest: 90 }); },
    'block-del': d => { draft.blocks.splice(d.i, 1); },
    'save-custom': () => {
      if (!draft.name.trim()) { note = 'Give the workout a name first.'; return; }
      const w = saveDraftWorkout(), i = S.custom.findIndex(x => x.id === w.id);
      if (i >= 0) S.custom[i] = w; else S.custom.push(w);
      delete S.overrides[w.id]; save(); go('workout/' + encodeURIComponent(w.id)); return false;
    },
    'delete-custom': d => { S.custom = S.custom.filter(w => w.id !== d.id); save(); go(''); return false; },
    'save-override': d => { S.overrides[d.id] = structuredClone(draft.blocks); draft.changed = false; draft.edit = null; save(); },
    'reset-override': d => { delete S.overrides[d.id]; draft = null; save(); },
    experience: d => { S.settings.experience = d.v; save(); },
    start: d => {
      const s = d.s && S.active && session(d.s);
      startPlayer(playable([{ ...workoutById(d.id), blocks: structuredClone(draft.blocks) }]), s ? { sessionId: s.id, sessionDate: s.date } : {});
      return false;
    },
    'start-session': d => {   // one Start runs everything that is left of the day
      const s = session(d.id), ws = sessionRun(s);
      startPlayer(playable(ws, sessionName({ workouts: ws.map(w => w.id) })), { sessionId: s.id, sessionDate: s.date });
      return false;
    },
    'start-short': d => {
      const s = session(d.id);
      startPlayer(playable(shortRun(s, +d.v), sessionName(s)), { sessionId: s.id, sessionDate: s.date, short: true });
      return false;
    },
    demo: d => { showDemo(d.name); return false; },
    'start-timer': () => { const p = D.timerPresets[draft.preset]; startPlayer(playable([{ id: 'timer', name: p.name, cat: draft.preset < 2 ? 'fingers' : 'conditioning', effort: 5, blocks: structuredClone(draft.blocks) }]), {}); return false; },
    'resume-run': () => { startPlayer(S.run.workout.parts ? S.run.workout : playable([S.run.workout]), S.run.meta || {}, S.run); return false; },
    'drop-run': () => { S.run = null; save(); },
    'plan-day': d => { const v = +d.v; picked.days = picked.days.includes(v) ? picked.days.filter(x => x !== v) : [...picked.days, v]; },
    'plan-start': d => {
      const p = allPlans().find(x => x.id === d.id);
      S.active = { planId: p.id, name: p.name, weeks: E.planWeeks(p), start: picked.start, sessions: E.schedule(p, picked.start, picked.days) };
      picked = null; day = null; save(); go(''); return false;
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
      S.active.sessions.forEach(s => { if (!E.sessionDone(s)) s.date = E.addDays(s.date, n); }); day = null; save();
    },
    effort: d => { draft.entry.effort = +d.v; },
    grade: d => { draft.grade = shiftGrade(draft.grade || startGrade(draft.entry.grades), +d.d); },
    climb: d => { const g = draft.grade || startGrade(draft.entry.grades); draft.grade = g; (draft.entry.climbs = draft.entry.climbs || []).push({ g, sent: d.v === '1' }); },
    'climb-undo': () => { draft.entry.climbs.pop(); },
    'entry-save': () => {
      const e = draft.entry, i = S.log.findIndex(l => l.id === e.id);
      if (i >= 0) S.log[i] = e; else S.log.push({ ...e, id: uid(), ts: Date.now() });
      draft = null; save(); goLog(); return false;
    },
    'entry-delete': () => {
      const e = draft.entry; S.log = S.log.filter(l => l.id !== e.id);
      const s = e.sessionId && S.active && S.active.sessions.find(x => x.id === e.sessionId && x.date === e.sessionDate);
      if (s) { const ids = e.parts ? e.parts.map(x => x.id) : [e.workoutId]; s.done = s.done.filter(x => !ids.includes(x)); }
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
    else if (k === 'move-session') { if (v) { session(el.dataset.id).date = v; day = v; S.active.sessions.sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : 0); save(); render(); } }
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
  /* One or more workouts as a single run. Each block remembers which workout it came from. */
  function playable(ws, name) {
    const blocks = ws.flatMap((w, part) => w.blocks.map((b, src) => ({ ...b, part, src, climbs: w.climbs ? isRoute(w) ? 'YDS' : 'V' : undefined,
      after: part < ws.length - 1 && src === w.blocks.length - 1 ? Math.max(b.after ?? b.setRest ?? 0, 60) : b.after })));   // at least a minute to change over
    const main = ws.find(w => w.cat !== 'warmup') || ws[0];
    return { id: ws.length > 1 ? 'session' : ws[0].id, name: name || ws[0].name, cat: main.cat, effort: Math.max(...ws.map(w => w.effort || 5)), parts: ws.map(w => ({ id: w.id, name: w.name, cat: w.cat })), blocks };
  }
  function startPlayer(workout, meta, saved) {
    if (P) return;
    sound.unlock();
    const steps = E.buildSteps(workout, S.settings.prep), kgOf = b => { const id = workout.parts[b.part].id, w = workoutById(id); return (S.loads[id] || {})[b.src] ?? (w && suggested(w)) ?? 0; };
    P = { workout, meta, run: new E.Runner(steps, saved && saved.i < steps.length ? saved : null), kg: saved?.kg || workout.blocks.map(kgOf),
      loads: saved?.loads || [], climbs: saved?.climbs || [], spent: saved?.spent || {}, did: saved?.did || [], sets: saved?.sets || 0, tension: saved?.tension || 0, worked: !!(saved?.did || []).length, menu: false, grade: null, reps: null, ending: false, el: document.createElement('div'), noLock: !('wakeLock' in navigator), opener: document.activeElement };
    P.el.className = 'training t-player'; P.el.setAttribute('role', 'dialog'); P.el.setAttribute('aria-modal', 'true'); P.el.setAttribute('aria-label', workout.name);
    P.el.tabIndex = -1; P.counted = P.run.activeMs; P.part = partNow(); P.entered = Date.now();
    P.el.addEventListener('click', playerClick);
    document.body.append(P.el); document.body.classList.add('t-lock'); P.el.focus();
    if (!saved) P.run.resume(Date.now());
    keepAwake(!saved);
    P.timer = setInterval(tick, 100);
    enter(); store();
  }
  function store() { S.run = { workout: P.workout, meta: P.meta, ...P.run.save(), kg: P.kg, loads: P.loads, climbs: P.climbs, spent: P.spent, did: P.did, sets: P.sets, tension: P.tension }; save(); }
  const partNow = () => P.workout.blocks[blockNow()].part;
  /* Credit the time since the last call to the workout it was spent on. */
  function bank() { P.spent[P.part] = (P.spent[P.part] || 0) + P.run.activeMs - P.counted; P.counted = P.run.activeMs; P.part = partNow(); }
  function handle(events) {
    for (const ev of events) {
      if (ev.type === 'complete') {
        const s = ev.step, b = P.workout.blocks[s.block];
        if (s.type === 'manual' ? !s.unit || s.unit === 'reps' : s.load && (s.rep === s.reps || s.side)) {
          const l = { name: s.name, block: s.block, set: s.set, of: s.sets, w: P.workout.parts[b.part].id };
          if (s.side) l.side = s.side;
          if (s.type === 'manual') l.reps = P.reps ?? s.count;
          if (b.load) l.kg = P.kg[s.block];
          P.loads.push(l);
        }
        P.worked = true; if (!P.did.includes(b.part)) P.did.push(b.part); P.sets = (P.sets || 0) + (s.rep === s.reps ? 1 : 0); P.tension = (P.tension || 0) + (s.secs || 0);
      } else if (ev.type === 'enter') {
        const t = ev.step.type;
        P.reps = null; P.entered = Date.now(); bank();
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
    if (P.over) { const e = P.entry, notes = d.act === 'leave'; if (d.act === 'rate') { e.effort = +d.v; save(); } close(); day = null; go(notes ? 'entry/' + e.id : ''); return; }
    sound.unlock();
    if (d.act === 'toggle') { if (r.paused) { r.resume(now); keepAwake(true); } else { r.pause(now); keepAwake(false); store(); } enter(); }
    else if (d.act === 'done-set') { keepAwake(true); handle(r.finishManual(now)); }
    else if (d.act === 'menu') { P.menu = !P.menu; enter(); }
    else if (d.act === 'demo') { showDemo(d.name); return; }
    else if (d.act === 'jump') { P.menu = false; keepAwake(true); handle(r.jump(r.steps.findIndex(x => x.block !== undefined && P.workout.blocks[x.block].part === +d.v), now, S.settings.prep)); }
    else if (d.act === 'skip') { keepAwake(true); handle(r.skip(now)); }
    else if (d.act === 'prev') { keepAwake(true); handle(r.back(now)); }
    else if (d.act === 'more') r.addTime(15);
    else if (d.act === 'kg') { const b = blockNow(); P.kg[b] = clamp(P.kg[b] + d.d * loadStep(), -100, 200); enter(); store(); }
    else if (d.act === 'reps') { P.reps = clamp((P.reps ?? r.step.count) + +d.d, 0, 100); enter(); }
    else if (d.act === 'grade') { P.grade = shiftGrade(P.grade || startGrade(P.workout.blocks[blockNow()].climbs), +d.d); enter(); }
    else if (d.act === 'climb') { P.grade = P.grade || startGrade(P.workout.blocks[blockNow()].climbs); P.climbs.push({ g: P.grade, sent: d.v === '1' }); enter(); store(); }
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
    const r = P.run, s = r.step, next = r.steps.slice(r.i + 1).find(x => x.type !== 'rest'), b = blockNow(), block = P.workout.blocks[b], parts = P.workout.parts;
    const at = s.block !== undefined ? s : next, resting = s.type === 'rest' || s.type === 'prep';
    const where = at ? [at.sets > 1 && `Set ${at.set} of ${at.sets}`, at.side || (at.reps > 1 && `rep ${at.rep} of ${at.reps}`)].filter(Boolean).join(', ') : '';
    const word = r.paused && !P.ending ? 'Paused' : { prep: 'Get ready', rest: 'Rest', work: 'Go', manual: 'Go' }[s.type];
    P.el.dataset.phase = r.paused ? 'paused' : s.type;
    const stepper = (act, label, out, hint) => `<div class="t-step"><span>${label}${hint ? `<small>${esc(hint)}</small>` : ''}</span><button type="button" data-act="${act}" data-d="-1" aria-label="Less: ${label}">−</button><output>${out}</output><button type="button" data-act="${act}" data-d="1" aria-label="More: ${label}">+</button></div>`;
    const focused = document.activeElement && P.el.contains(document.activeElement) ? document.activeElement.dataset : null;
    const target = s.type === 'manual' && s.count > 1;
    /* The readout is drawn twice: light on the dark wall, and dark on the colour. The colour copy is
       clipped to the level, so everything on screen flips where the edge passes through it. */
    const face = copy => `<div class="t-face" ${copy ? 'aria-hidden="true"' : ''}>
        <div class="t-name"><span data-q="left"></span></div>
        ${at && at.sets > 1 ? `<div class="t-pips">${Array.from({ length: at.sets }, (_, i) => `<i class="${i + 1 < at.set ? 'done' : i + 1 === at.set ? 'now' : ''}"></i>`).join('')}</div>` : '<div class="t-pips"></div>'}
        <p class="t-word" ${copy ? '' : 'aria-live="polite"'}>${word}</p>
        <div class="t-digit-box"><p class="t-digits" data-q="digits" ${copy ? '' : 'role="timer"'} ${target ? `data-n="${String(P.reps ?? s.count).length}"` : ''}>${target ? P.reps ?? s.count : ''}</p></div>
        <h2>${resting && next ? 'Next: ' : ''}${esc(resting ? next?.name || '' : s.name)}</h2><p class="t-where">${esc(target ? [s.unit, where.replace('Set', 'set')].filter(Boolean).join(', ') : where) || '&nbsp;'}</p></div>`;
    P.el.classList.toggle('t-shown', !!at && !P.ending && !!Demos.find(at.name));
    P.ridge = ridge(at ? at.set * 7 + at.rep : 0);
    P.el.innerHTML = `<div class="t-pic">${face(false)}<div class="t-ink">${facets(P.ridge)}${face(true)}</div>${parts.length > 1 && !P.ending ? `<button type="button" class="t-part" data-act="menu" aria-expanded="${P.menu}">${esc(parts[block.part].name)}<small>${block.part + 1} of ${parts.length}</small></button>` : `<p class="t-part">${esc(parts[block.part].name)}</p>`}${at && !P.ending ? demoButton(at.name, 't-live') : ''}<button type="button" class="t-end" data-act="end" ${P.ending ? 'hidden' : ''}>End</button></div>
      <div class="t-dock">${P.ending ? `<h2>End this workout?</h2>${btn('keep', 'Keep going')}${P.worked || P.loads.length || P.climbs.length ? btn('end-save', 'End and save what I did', 'secondary') : ''}${btn('end-drop', 'End without saving', 'secondary')}` : P.menu ? `<h2>Go to</h2>${parts.map((x, i) => btn('jump', esc(x.name), i === block.part ? '' : 'secondary', `data-v="${i}"`)).join('')}${btn('menu', 'Close', 'quiet')}` : `
        ${s.type === 'manual' && s.unit === 'reps' ? stepper('reps', 'Reps done', P.reps ?? s.count) : ''}
        ${block.load ? stepper('kg', 'Weight', loadText(P.kg[b]), (loadAdvice(parts[block.part].id, block.name) || {}).short) : ''}
        ${block.climbs && s.type !== 'prep' ? tally(P.climbs, P.grade, block.climbs) : ''}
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
    go: '<svg class="t-go-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 5 7 7-7 7"/></svg>',
    gear: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h9m5 0h2M4 17h2m5 0h9"/><circle cx="15.5" cy="7" r="2.5"/><circle cx="8.5" cy="17" r="2.5"/></svg>',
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
    const mins = `${Math.max(1, Math.round(left / 60))} min left`;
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
    bank();
    const w = P.workout, mins = ms => Math.max(1, Math.round(ms / 60000));
    const e = P.entry = { id: uid(), ts: Date.now(), date: today(), workoutId: w.id, name: w.name, cat: w.cat, minutes: mins(P.run.activeMs), effort: w.effort || 5, loads: P.loads, climbs: P.climbs, notes: '',
      grades: w.blocks.find(b => b.climbs)?.climbs, ...P.meta };
    const did = whole ? w.parts.map((_, i) => i) : P.did;
    e.parts = w.parts.map((x, i) => ({ id: x.id, cat: x.cat, minutes: Math.round((P.spent[i] || 0) / 60000) })).filter((_, i) => did.includes(i));
    const best = newBest(S.log, e);
    S.log.push(e);
    w.blocks.forEach((b, i) => { const id = w.parts[b.part].id; if (b.load && id !== 'timer') (S.loads[id] = S.loads[id] || {})[b.src] = P.kg[i]; });
    const s = P.meta.sessionId && S.active && S.active.sessions.find(x => x.id === P.meta.sessionId && x.date === P.meta.sessionDate);
    if (s && P.meta.short && whole) s.done = [...s.workouts];   // a shortened session still counts as the day's session
    if (s) e.parts.forEach(x => { if (!s.done.includes(x.id)) s.done.push(x.id); });
    S.run = null; save();
    const sent = P.climbs.filter(c => c.sent).length;
    const facts = [best, [P.sets, P.sets === 1 ? 'set' : 'sets'], P.tension ? [clock(P.tension), P.tension < 60 ? 'seconds of work' : 'of work'] : null, sent ? [sent, 'sent'] : null].filter(Boolean);
    clearInterval(P.timer); keepAwake(false); P.over = true; P.el.dataset.phase = 'done';
    P.el.innerHTML = `<div class="t-pic"><div class="t-ink">${facets(ridge(3))}<div class="t-face"><div class="t-name"><b>${esc(w.name)}</b></div>
      <p class="t-word" role="status">${best ? 'New best' : whole ? 'Done' : 'Saved'}</p><div class="t-digit-box"><p class="t-digits" data-n="${String(e.minutes).length}">${e.minutes}</p></div><h2>${e.minutes === 1 ? 'minute' : 'minutes'}</h2>
      <div class="t-facts">${facts.map(([n, l]) => `<span><b>${n}</b>${l}</span>`).join('')}</div></div></div></div>
      <div class="t-dock"><h2>How hard was it?</h2><div class="t-rate">${EFFORT.map(([v, l]) => btn('rate', l, 'secondary', `data-v="${v}"`)).join('')}</div>${btn('leave', 'Add notes', 'quiet')}</div>`;
    if (window.Wall) topOut(P.sets || 1);
    P.el.focus();
  }
  /* Beating an earlier weight or grade. The first time something is logged is not a best. */
  function newBest(log, e) {
    const was = E.bestLoads(log), now = Object.values(E.bestLoads([e])).find(x => was[x.id + '|' + x.name] && x.kg > was[x.id + '|' + x.name].kg);
    if (now) return [loadText(now.kg), (workoutById(now.id) || now).name];
    const top = ls => Math.max(-1, ...ls.flatMap(l => (l.climbs || []).filter(c => c.sent).map(c => V.indexOf(c.g))));
    return top(log) >= 0 && top([e]) > top(log) ? [V[top([e])], 'first send'] : null;
  }
  /* With wall.js loaded, the finish screen is the 3D wall: one hold per set, lit from the ground up. */
  function topOut(sets) {
    const pic = P.el.querySelector('.t-pic'), canvas = document.createElement('canvas'), n = Math.min(sets, 12);
    canvas.setAttribute('aria-hidden', 'true'); pic.prepend(canvas);
    P.el.classList.remove('t-shown');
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
    const r = route(); if (!r) { day = null; allLogs = false; return; }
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
