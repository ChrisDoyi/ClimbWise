/* Training logic with no DOM: workout -> steps, the clock, plan schedules, stats.
   Runs in the browser (window.TrainingEngine) and in Node for tests. */
(function (root, factory) {
  const e = factory();
  if (typeof module === 'object' && module.exports) module.exports = e;
  else root.TrainingEngine = e;
})(typeof self !== 'undefined' ? self : this, function () {
  const PREP = 10;

  // ---------------------------------------------------------------- dates (local, 'YYYY-MM-DD')
  const dateKey = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const parseKey = k => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d, 12); };
  const addDays = (k, n) => { const d = parseKey(k); d.setDate(d.getDate() + n); return dateKey(d); };
  const daysBetween = (a, b) => Math.round((parseKey(b) - parseKey(a)) / 864e5);

  // ---------------------------------------------------------------- workouts
  /* Easy weeks cut volume: fewer sets, else fewer reps, else a shorter effort. */
  function scaleBlock(b, scale) {
    if (!scale || scale >= 1) return { ...b };
    const cut = n => Math.max(1, Math.round(n * scale));
    if (b.sets > 1) return { ...b, sets: cut(b.sets) };
    if (b.reps > 1 && !b.sides) return { ...b, reps: cut(b.reps) };
    if (b.work >= 120) return { ...b, work: Math.round(b.work * scale / 30) * 30 };
    return { ...b };
  }
  const scaled = (w, scale) => ({ ...w, blocks: w.blocks.map(b => scaleBlock(b, scale)) });

  /* Flatten a workout into the list the player walks through. */
  function buildSteps(w, prep = PREP) {
    const steps = [{ type: 'prep', secs: prep, name: 'Get ready' }];
    w.blocks.forEach((b, bi) => {
      const lastBlock = bi === w.blocks.length - 1;
      for (let s = 1; s <= b.sets; s++) {
        for (let r = 1; r <= b.reps; r++) {
          const at = { block: bi, name: b.name, set: s, sets: b.sets, rep: r, reps: b.reps, load: !!b.load };
          if (b.sides && b.reps === 2) at.side = r === 1 ? 'Left' : 'Right';
          steps.push(b.count
            ? { ...at, type: 'manual', count: b.count, unit: b.unit || 'reps', est: b.est || 30 }
            : { ...at, type: 'work', secs: b.work });
          let rest = 0;
          if (r < b.reps) rest = b.rest || 0;
          else if (s < b.sets) rest = b.setRest || 0;
          else if (!lastBlock) rest = b.after ?? b.setRest ?? 0;
          if (rest > 0) steps.push({ type: 'rest', secs: rest, name: 'Rest', long: r === b.reps });
        }
      }
    });
    return steps;
  }
  const stepSecs = s => s.type === 'manual' ? s.est : s.secs;
  const totalSecs = steps => steps.reduce((t, s) => t + stepSecs(s), 0);
  const minutes = w => Math.max(1, Math.round(totalSecs(buildSteps(w)) / 60));

  /* The clock. It works from timestamps rather than counting ticks, so it does not drift and
     catches up correctly after the phone was locked. Every method takes `now` in ms and returns
     events: enter, warn (10 s of rest left), count (3-2-1), complete (a work step really finished), done. */
  class Runner {
    constructor(steps, saved) {
      this.steps = steps;
      this.i = saved ? saved.i : 0;
      this.activeMs = saved ? saved.activeMs : 0;
      this.left = this.full();   // ms left while paused
      this.endsAt = null;        // set while a timed step runs
      this.enteredAt = null;
      this.paused = true;
      this.finished = false;
      this.lastCount = null;
      this.spent = 0;            // ms banked in the current step
    }
    get step() { return this.steps[this.i]; }
    full() { return this.step.type === 'manual' ? 0 : this.step.secs * 1000; }
    remaining(now) {
      if (this.finished || this.step.type === 'manual') return 0;
      return this.paused ? this.left : Math.max(0, this.endsAt - now);
    }
    resume(now) {
      if (!this.paused || this.finished) return [];
      this.paused = false;
      this.enteredAt = now;
      this.endsAt = now + this.left;
      return [];
    }
    pause(now) {
      if (this.paused || this.finished) return [];
      this.left = this.remaining(now);
      this.bank(now);
      this.paused = true;
      return [];
    }
    bank(now) {   // add time spent in this step; a forgotten manual step counts for 10 min at most
      if (this.paused || this.enteredAt === null) return;
      const spent = Math.max(0, now - this.enteredAt);
      this.activeMs += this.step.type === 'manual' ? Math.min(spent, 6e5) : spent;
      this.spent += spent;
      this.enteredAt = now;
    }
    elapsed(now) { return this.spent + (this.paused ? 0 : Math.max(0, now - this.enteredAt)); }
    go(i, at) {
      this.i = i; this.lastCount = null; this.spent = 0;
      this.left = this.full();
      this.enteredAt = at;
      this.endsAt = at + this.left;
    }
    advance(at, completed) {
      const ev = [];
      this.bank(at);
      if (completed && (this.step.type === 'work' || this.step.type === 'manual')) ev.push({ type: 'complete', step: this.step });
      if (this.i >= this.steps.length - 1) { this.finished = true; this.paused = true; ev.push({ type: 'done' }); return ev; }
      this.go(this.i + 1, at);
      ev.push({ type: 'enter', step: this.step });
      return ev;
    }
    tick(now) {
      if (this.paused || this.finished) return [];
      let ev = [];
      while (!this.finished && this.step.type !== 'manual' && now >= this.endsAt) ev.push(...this.advance(this.endsAt, true));
      const enters = ev.filter(e => e.type === 'enter');   // after a long gap, announce only where we are now
      if (enters.length > 1) ev = ev.filter(e => e.type !== 'enter' || e === enters[enters.length - 1]);
      if (!this.finished && this.step.type !== 'manual') {
        const n = Math.ceil((this.endsAt - now) / 1000);
        if (n === 10 && this.step.type === 'rest' && this.step.secs >= 30 && this.lastCount !== 10) { this.lastCount = 10; ev.push({ type: 'warn' }); }
        if (n <= 3 && n >= 1 && n !== this.lastCount && this.step.secs > 3) { this.lastCount = n; ev.push({ type: 'count', n }); }
      }
      return ev;
    }
    finishManual(now) { this.resume(now); return this.step.type === 'manual' ? this.advance(now, true) : []; }
    skip(now) { this.resume(now); return this.advance(now, false); }
    back(now) {   // restart this step, or go to the previous one when it has only just begun
      this.resume(now);
      this.bank(now);
      const spent = this.step.type === 'manual' ? 0 : this.full() - this.remaining(now);
      this.go(spent > 2000 ? this.i : Math.max(0, this.i - 1), now);
      return [{ type: 'enter', step: this.step }];
    }
    jump(i, now, lead) {   // to the start of another workout, with `lead` seconds of rest first when there is a rest to use
      this.resume(now);
      this.bank(now);
      const rest = i > 0 && this.steps[i - 1].type !== 'work' && this.steps[i - 1].type !== 'manual';
      this.go(rest ? i - 1 : i, now);
      if (rest) this.endsAt = now + Math.min(this.step.secs, lead) * 1000;
      return [{ type: 'enter', step: this.step }];
    }
    addTime(secs) {
      if (this.finished || this.step.type === 'manual') return;
      if (this.paused) this.left += secs * 1000; else this.endsAt += secs * 1000;
      this.lastCount = null;
    }
    timeLeft(now) {   // whole workout, seconds
      if (this.finished) return 0;
      const here = this.step.type === 'manual' ? this.step.est : this.remaining(now) / 1000;
      return here + totalSecs(this.steps.slice(this.i + 1));
    }
    save() { return { i: this.i, activeMs: this.activeMs }; }
  }

  // ---------------------------------------------------------------- plans
  const planWeeks = p => p.phases.reduce((n, ph) => n + ph.weeks, 0);

  /* Dated sessions from a plan. Week 1 is the seven days from `start`, whatever weekday that is.
     Training day n of the week goes on the nth chosen weekday (0 = Sunday). */
  function schedule(plan, start, weekdays) {
    const out = [];
    let week = 0;
    for (const ph of plan.phases) {
      for (let k = 0; k < ph.weeks; k++, week++) {
        const first = addDays(start, week * 7);
        const dates = [];
        for (let d = 0; d < 7; d++) {
          const key = addDays(first, d);
          if (weekdays.includes(parseKey(key).getDay())) dates.push(key);
        }
        const days = ph.byWeekday ? dates.map(key => ph.byWeekday[parseKey(key).getDay()]) : ph.days;
        days.forEach((ids, n) => {
          if (dates[n] && ids && ids.length) out.push({ id: `w${week + 1}d${n + 1}`, date: dates[n], week: week + 1, phase: ph.name, scale: ph.scale || 1, workouts: [...ids], done: [] });
        });
      }
    }
    return out;
  }
  /* A plan the user built: the same weekdays each week, every fourth week easy if asked. */
  function customPlan({ id, name, weeks, days, easyWeeks }) {
    const phases = [];
    for (let w = 1; w <= weeks; w++) {
      const easy = easyWeeks && w % 4 === 0;
      phases.push({ name: easy ? 'Easy week' : 'Training', weeks: 1, scale: easy ? 0.6 : 1, byWeekday: days });
    }
    const weekdays = Object.keys(days).filter(d => days[d].length).map(Number);
    return { id, name, custom: true, level: 'My plan', perWeek: weekdays.length, weekdays, days, summary: `${weeks} weeks, ${weekdays.length} ${weekdays.length === 1 ? 'day' : 'days'} a week.`, goal: '', phases };
  }
  const sessionDone = s => s.skipped || s.workouts.every(id => s.done.includes(id));

  /* Spread n training days over the week, e.g. 3 -> Mon, Wed, Fri. */
  const defaultDays = n => ({ 1: [3], 2: [2, 5], 3: [1, 3, 5], 4: [1, 2, 4, 6], 5: [1, 2, 3, 5, 6], 6: [1, 2, 3, 4, 5, 6] }[n] || [0, 1, 2, 3, 4, 5, 6]);

  // ---------------------------------------------------------------- load suggestion and stats
  /* Added weight (kg, may be negative) for a share of the tested max, body weight included. */
  function suggestLoad(testAdded, bodyweight, pct) {
    if (!(bodyweight > 0) || typeof testAdded !== 'number') return null;
    return Math.round(((bodyweight + testAdded) * pct - bodyweight) * 2) / 2;
  }
  const score = l => Math.round((l.minutes || 0) * (l.effort || 0));

  function weekly(log, today, weeks) {   // rolling 7-day windows ending today, oldest first
    const out = [];
    for (let w = weeks - 1; w >= 0; w--) {
      const end = addDays(today, -7 * w), start = addDays(end, -6);
      const inside = log.filter(l => l.date >= start && l.date <= end);
      out.push({ start, end, minutes: inside.reduce((t, l) => t + (l.minutes || 0), 0), load: inside.reduce((t, l) => t + score(l), 0), sessions: inside.length });
    }
    return out;
  }
  /* True when the last 7 days are well above the average of the three weeks before. */
  function rampedUp(log, today) {
    const w = weekly(log, today, 4), before = w.slice(0, 3);
    if (before.some(x => !x.sessions)) return false;
    return w[3].load > 1.5 * before.reduce((t, x) => t + x.load, 0) / 3;
  }

  /* The most recent day an exercise was logged with weight: top weight, how many sets, how hard it felt. */
  const loadsOf = (l, id, name) => (l.loads || []).filter(x => x.kg !== undefined && x.name === name && (x.w || l.workoutId) === id);
  function lastLoad(log, id, name) {
    const l = log.filter(x => loadsOf(x, id, name).length).sort((a, b) => a.date === b.date ? (b.ts || 0) - (a.ts || 0) : a.date < b.date ? 1 : -1)[0];
    if (!l) return null;
    const ls = loadsOf(l, id, name);
    return { date: l.date, effort: l.effort, kg: Math.max(...ls.map(x => x.kg)), sets: new Set(ls.map(x => x.set)).size, of: ls[0].of || 0 };
  }
  /* What to try next. Up one step only after every set was done and it felt moderate or easier;
     one step down after an all-out day or four weeks away; otherwise the same again. */
  function nextLoad(last, step, date, hold) {
    if (daysBetween(last.date, date) > 28 || last.effort >= 9) return last.kg - step;
    return !hold && last.effort <= 6 && last.sets >= last.of ? last.kg + step : last.kg;
  }
  /* Heaviest weight per exercise, keyed by workout and exercise name. */
  function bestLoads(log) {
    const out = {};
    log.forEach(l => (l.loads || []).forEach(x => {
      if (x.kg === undefined) return;
      const id = x.w || l.workoutId, k = id + '|' + x.name;
      if (!out[k] || x.kg > out[k].kg) out[k] = { id, name: x.name, kg: x.kg, date: l.date };
    }));
    return out;
  }
  /* Cut a list of workouts to about `mins`: drop the extras from the end first, then trim sets.
     The warm-up and the main workout always stay. */
  function shorten(ws, mins, total) {
    const main = ws.find(w => w.cat !== 'warmup') || ws[0];
    let keep = [...ws];
    while (total(keep) > mins && keep.some(w => w !== main && w.cat !== 'warmup')) keep.splice(keep.findLastIndex(w => w !== main && w.cat !== 'warmup'), 1);
    let out = keep;
    for (let k = 0.9; total(out) > mins && k > 0.25; k -= 0.1) out = keep.map(w => scaled(w, k));
    return out;
  }

  return { lastLoad, nextLoad, bestLoads, shorten, PREP, dateKey, parseKey, addDays, daysBetween, scaled, buildSteps, totalSecs, minutes, Runner, planWeeks, schedule, customPlan, sessionDone, defaultDays, suggestLoad, score, weekly, rampedUp };
});
