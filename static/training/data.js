/* Workouts, plans and self-tests. Plain data, no logic (see engine.js for how it runs).

   A workout is a list of blocks. One block = `sets` x `reps`.
     work     seconds of work per rep (timed), or
     count    target reps for a set you finish by tapping Done (est = rough seconds, for the total)
     rest     seconds between reps        setRest  seconds between sets
     after    seconds before the next block (defaults to setRest)
     load     true when added weight makes sense
   Plan sessions can carry `scale` < 1 (easy weeks): the engine then really cuts the volume. */
(function (root, factory) {
  const d = factory();
  if (typeof module === 'object' && module.exports) module.exports = d;
  else root.TrainingData = d;
})(typeof self !== 'undefined' ? self : this, function () {
  const categories = {
    warmup: 'Warm-up', fingers: 'Fingers', strength: 'Strength',
    pe: 'Power endurance', endurance: 'Endurance', technique: 'Technique',
    conditioning: 'Conditioning', mobility: 'Mobility',
  };

  const FINGER_CARE = 'Warm up first. Sharp pain means stop. Under about two years of climbing, or still growing? No weighted hangs, climb instead.';

  const workouts = [
    // ---------------------------------------------------------------- warm-up
    { id: 'warmup-full', name: 'Full warm-up', cat: 'warmup', effort: 3, place: 'Gym',
      summary: 'Get warm, then climb easy.',
      why: 'Cold fingers are weaker and easier to hurt.',
      how: ['Easy enough to talk.', 'Finish near your flash level.'],
      blocks: [
        { name: 'Skip, jog or fast walk', sets: 1, reps: 1, work: 180, after: 15 },
        { name: 'Arm circles and shoulder rolls', sets: 1, reps: 2, work: 30, rest: 5, after: 10 },
        { name: 'Finger curls: open and close your hands', sets: 1, reps: 2, work: 30, rest: 10, after: 15 },
        { name: 'Easy climbing on big holds', sets: 1, reps: 3, work: 90, rest: 60, after: 90 },
        { name: 'Moderate problems, smooth feet', sets: 1, reps: 2, work: 60, rest: 90 },
      ] },
    { id: 'warmup-fingers', name: 'Fingerboard warm-up', cat: 'warmup', effort: 3, place: 'Fingerboard',
      summary: 'Feet on first, then full hangs.',
      why: 'Loads your fingers in small steps.',
      how: ['Pull a bit harder on each hang.'],
      blocks: [
        { name: 'Big edge, feet on the floor', sets: 1, reps: 5, work: 10, rest: 15, after: 60 },
        { name: 'Shoulder shrugs on straight arms', sets: 2, reps: 1, count: 8, est: 25, setRest: 45, after: 60 },
        { name: 'Working edge, light toes', sets: 1, reps: 4, work: 7, rest: 30 },
      ] },

    // ---------------------------------------------------------------- fingers
    { id: 'easy-hangs', name: 'Easy feet-on hangs', cat: 'fingers', effort: 2, place: 'Fingerboard',
      summary: 'Light pulls, feet on the floor.',
      why: 'In app data from about 500 climbers, light hangs on top of max hangs looked better than either alone. Promising, not proven.',
      how: ['20 mm edge, about 40% effort.', 'Six hours or more between sessions.'],
      caution: 'This should never feel hard. If it does, put more weight on your feet.',
      blocks: [
        { name: 'Four fingers, half crimp', sets: 1, reps: 6, work: 10, rest: 20, after: 20 },
        { name: 'Front three, open hand', sets: 1, reps: 6, work: 10, rest: 20, after: 20 },
        { name: 'Front two, open hand', sets: 1, reps: 2, work: 10, rest: 20, after: 20 },
        { name: 'Middle two, open hand', sets: 1, reps: 2, work: 10, rest: 20 },
      ] },
    { id: 'max-hangs', name: 'Max hangs', cat: 'fingers', effort: 8, place: 'Fingerboard', suggest: { test: 'max-hang', pct: 0.85 },
      summary: 'One heavy 10 s hang, long rest.',
      why: 'Long rests keep every hang strong.',
      how: ['20 mm edge, half crimp.', 'A weight you could hold for 13 s. Stop at 10.', 'Slipped off early? Take weight off.'],
      caution: FINGER_CARE,
      blocks: [{ name: 'Hang', sets: 5, reps: 1, work: 10, setRest: 180, load: true }] },
    { id: 'repeaters', name: 'Repeaters 7:3', cat: 'fingers', effort: 7, place: 'Fingerboard', suggest: { test: 'max-hang', pct: 0.6 },
      summary: '7 s on, 3 s off.',
      why: 'Finger strength that lasts.',
      how: ['The last two hangs should be hard.', 'Shake out only in the 3 s gaps.'],
      caution: FINGER_CARE,
      blocks: [{ name: 'Hang', sets: 5, reps: 6, work: 7, rest: 3, setRest: 150, load: true }] },
    { id: 'long-hangs', name: 'Long hangs', cat: 'fingers', effort: 6, place: 'Fingerboard',
      summary: '25 s at a medium load.',
      why: 'The step between easy hangs and max hangs.',
      how: ['Stop just before you would fall.', 'Never full crimp.'],
      caution: FINGER_CARE,
      blocks: [
        { name: 'Half crimp', sets: 3, reps: 1, work: 25, setRest: 120, after: 150, load: true },
        { name: 'Open hand', sets: 3, reps: 1, work: 25, setRest: 120, load: true },
      ] },
    { id: 'pinch-lifts', name: 'Pinch block lifts', cat: 'fingers', effort: 7, place: 'Pinch block',
      summary: 'Lift a heavy pinch block.',
      why: 'Thumb strength for pinches and volumes.',
      how: ['Arm straight, lift with your legs.'],
      blocks: [{ name: 'Lift and hold', sets: 5, reps: 2, work: 10, rest: 20, setRest: 120, load: true, sides: true }] },

    // ---------------------------------------------------------------- strength and power
    { id: 'limit-boulders', name: 'Limit bouldering', cat: 'strength', effort: 9, place: 'Gym', climbs: true,
      summary: 'Very hard problems, full rest.',
      why: 'Hard moves on real holds.',
      how: ['Pick problems where you fall on 1 to 3 moves.', 'Stop when your tries get worse.'],
      blocks: [{ name: 'One hard attempt', sets: 4, reps: 4, count: 1, est: 30, rest: 180, setRest: 300, unit: 'try' }] },
    { id: 'board-power', name: 'Board session', cat: 'strength', effort: 8, place: 'Board', climbs: true,
      summary: 'Short, steep, near flash level.',
      why: 'Body tension and accurate feet.',
      how: ['Problems of 3 to 8 moves.', 'Feet cut on an easy one? Climb it again.', 'Stop when your tries get worse.'],
      blocks: [
        { name: 'Easy board problem', sets: 3, reps: 1, count: 1, est: 30, setRest: 60, after: 180, unit: 'problem' },
        { name: 'Board problem', sets: 8, reps: 1, count: 1, est: 30, setRest: 180, unit: 'problem' },
      ] },
    { id: 'dynamic-moves', name: 'Dynamic movement', cat: 'strength', effort: 7, place: 'Gym', climbs: true,
      summary: 'Jumps on good holds.',
      why: 'Speed off the wall, and timing the catch.',
      how: ['Drive from your legs.', 'Big holds only. Land well.'],
      blocks: [{ name: 'One big move', sets: 4, reps: 4, count: 1, est: 15, rest: 60, setRest: 180, unit: 'try' }] },
    { id: 'weighted-pullups', name: 'Weighted pull-ups', cat: 'strength', effort: 8, place: 'Bar',
      summary: 'Sets of five, the last one slow.',
      why: 'Pulling strength for long moves.',
      how: ['Start from straight arms.', 'Leave one rep in reserve.'],
      blocks: [{ name: 'Pull-ups', sets: 5, reps: 1, count: 5, est: 25, setRest: 180, load: true }] },
    { id: 'lock-offs', name: 'Lock-off holds', cat: 'strength', effort: 7, place: 'Bar',
      summary: 'Hold high, middle and low.',
      why: 'Strength where you reach for the next hold.',
      how: ['Pull up with both arms, then hold.', 'Too easy? One hand on a lower towel.'],
      blocks: [
        { name: 'Chin over the bar', sets: 3, reps: 1, work: 8, setRest: 90, load: true },
        { name: 'Elbows at 90 degrees', sets: 3, reps: 1, work: 8, setRest: 90, load: true },
        { name: 'Elbows at 120 degrees', sets: 3, reps: 1, work: 8, setRest: 90, load: true },
      ] },

    // ---------------------------------------------------------------- power endurance
    { id: 'four-by-four', name: '4x4s', cat: 'pe', effort: 8, place: 'Gym', climbs: true,
      summary: 'Four problems in a row, four rounds.',
      why: 'Moving well while pumped.',
      how: ['Two or three grades below your max.', 'Falling early in round two? Go easier.'],
      blocks: [{ name: 'Four problems, no rest', sets: 4, reps: 1, count: 4, est: 180, setRest: 240, unit: 'problems' }] },
    { id: 'boulder-triples', name: 'Boulder triples', cat: 'pe', effort: 8, place: 'Gym', climbs: true,
      summary: 'The same problem, three times.',
      why: 'More hard climbing before your power fades.',
      how: ['Steep, near flash level, 30 to 45 s.', 'New problem each set.'],
      blocks: [{ name: 'Same problem', sets: 6, reps: 3, count: 1, est: 40, rest: 60, setRest: 180, unit: 'lap' }] },
    { id: 'on-the-minute', name: 'On the minute', cat: 'pe', effort: 7, place: 'Gym', climbs: true,
      summary: 'A new problem every 90 s.',
      why: 'Lots of good moves in a short session.',
      how: ['Climb for 40 s, then rest.', 'Start three grades below your max.'],
      blocks: [{ name: 'One problem', sets: 2, reps: 8, work: 40, rest: 50, setRest: 300 }] },
    { id: 'route-doubles', name: 'Route doubles', cat: 'pe', effort: 9, place: 'Routes', climbs: true,
      summary: 'Two laps, a minute off, two more.',
      why: 'Staying calm when deeply pumped.',
      how: ['One or two grades below your onsight.', 'Expect to fall late.'],
      blocks: [{ name: 'Double lap', sets: 4, reps: 2, count: 1, est: 300, rest: 60, setRest: 600, unit: 'double lap' }] },
    { id: 'feet-on-ladders', name: 'Feet-on ladders', cat: 'pe', effort: 7, place: 'Campus rungs',
      summary: 'Up and down the rungs, feet on.',
      why: 'Forearm fitness when the wall is busy.',
      how: ['Feet stay on a chair or kickboard.', 'Breathe out on each move.'],
      caution: FINGER_CARE,
      blocks: [{ name: 'Keep moving', sets: 2, reps: 5, work: 40, rest: 40, setRest: 240 }] },

    // ---------------------------------------------------------------- endurance
    { id: 'steady-20', name: 'Steady climbing', cat: 'endurance', effort: 3, place: 'Gym',
      summary: '20 min without stopping.',
      why: 'Helps your forearms recover on the route.',
      how: ['Easy enough to chat.', 'Pump building? Find a good hold and shake.'],
      blocks: [{ name: 'Climb without stopping', sets: 1, reps: 1, work: 1200 }] },
    { id: 'five-three', name: 'Easy fives', cat: 'endurance', effort: 3, place: 'Gym',
      summary: '5 min on, 3 min off.',
      why: 'Light mileage after hard days.',
      how: ['At least four grades below your onsight.'],
      blocks: [{ name: 'Easy climbing', sets: 3, reps: 1, work: 300, setRest: 180 }] },
    { id: 'one-on-one-off', name: 'One on, one off', cat: 'endurance', effort: 5, place: 'Gym',
      summary: 'A minute on, a minute off.',
      why: 'Clear a pump faster.',
      how: ['About two grades below your onsight.', 'The pump should only come near the end.'],
      blocks: [{ name: 'Climb', sets: 1, reps: 10, work: 60, rest: 60 }] },
    { id: 'mileage', name: 'Route mileage', cat: 'endurance', effort: 5, place: 'Routes', climbs: true,
      summary: 'Six comfortable routes.',
      why: 'Pacing and clipping practice.',
      how: ['Pick routes you will finish.', 'Find one proper rest on each.'],
      blocks: [{ name: 'One route', sets: 6, reps: 1, count: 1, est: 300, setRest: 300, unit: 'route' }] },

    // ---------------------------------------------------------------- technique
    { id: 'quiet-feet', name: 'Quiet feet', cat: 'technique', effort: 3, place: 'Gym', climbs: true,
      summary: 'Place each foot once, silently.',
      why: 'Precise feet take weight off your fingers.',
      how: ['Look at the foothold until your foot is on it.', 'Made a sound? Restart the problem.'],
      blocks: [{ name: 'Easy problem, silent feet', sets: 8, reps: 1, count: 1, est: 60, setRest: 60, unit: 'problem' }] },
    { id: 'straight-arms', name: 'Straight arms and hips', cat: 'technique', effort: 4, place: 'Gym', climbs: true,
      summary: 'Move from your hips, arms long.',
      why: 'Bent arms burn out fast.',
      how: ['Turn a hip to the wall before each reach.'],
      blocks: [{ name: 'Moderate problem', sets: 8, reps: 1, count: 1, est: 60, setRest: 90, unit: 'problem' }] },
    { id: 'flag-practice', name: 'Flagging practice', cat: 'technique', effort: 4, place: 'Gym', climbs: true,
      summary: 'A flag on every sideways move.',
      why: 'Stops you swinging open like a door.',
      how: ['Round 1 outside, round 2 inside, round 3 your pick.'],
      blocks: [{ name: 'Problem with flags', sets: 3, reps: 3, count: 1, est: 60, rest: 60, setRest: 120, unit: 'problem' }] },
    { id: 'repeat-refine', name: 'Repeat and refine', cat: 'technique', effort: 4, place: 'Gym', climbs: true,
      summary: 'Repeat until every move is smooth.',
      why: 'Worth trying. It has not been proven to beat normal climbing.',
      how: ['Problems you can already climb.', 'Change one thing each time.', 'Twice a week, with a day off between.'],
      blocks: [{ name: 'Repeat one problem', sets: 4, reps: 1, work: 300, setRest: 120 }] },

    // ---------------------------------------------------------------- conditioning
    { id: 'push-balance', name: 'Push and shoulders', cat: 'conditioning', effort: 5, place: 'Home',
      summary: 'Push-ups, pull-aparts, shoulders.',
      why: 'Balances out all the pulling.',
      how: ['Slow on the way down.', 'Stop with two reps left.'],
      blocks: [
        { name: 'Push-ups', sets: 3, reps: 1, count: 12, est: 35, setRest: 75 },
        { name: 'Band or towel pull-aparts', sets: 3, reps: 1, count: 15, est: 35, setRest: 60 },
        { name: 'Pike push-ups or overhead press', sets: 3, reps: 1, count: 8, est: 30, setRest: 75, load: true },
      ] },
    { id: 'core-tension', name: 'Core tension', cat: 'conditioning', effort: 6, place: 'Home',
      summary: 'Three rounds, squeezed tight.',
      why: 'Keeps your feet on steep walls.',
      how: ['Squeeze your glutes, lower back flat.'],
      blocks: [
        { name: 'Hollow hold', sets: 3, reps: 1, work: 25, setRest: 35 },
        { name: 'Side plank', sets: 3, reps: 2, work: 25, rest: 5, setRest: 35, sides: true },
        { name: 'Hanging knee or leg raises', sets: 3, reps: 1, count: 8, est: 30, setRest: 60 },
      ] },
    { id: 'legs-hips', name: 'Legs for climbing', cat: 'conditioning', effort: 6, place: 'Home',
      summary: 'Squats, hinges and calves.',
      why: 'High steps and heel hooks are leg strength.',
      how: ['Hold something for balance if you need to.'],
      blocks: [
        { name: 'Split squats, each leg', sets: 3, reps: 1, count: 8, est: 50, setRest: 90, load: true },
        { name: 'Single-leg hinges, each leg', sets: 3, reps: 1, count: 8, est: 50, setRest: 90, load: true },
        { name: 'Calf raises', sets: 2, reps: 1, count: 15, est: 35, setRest: 60 },
      ] },
    { id: 'forearm-care', name: 'Forearm and elbow care', cat: 'conditioning', effort: 3, place: 'Home',
      summary: 'Light wrist work.',
      why: 'Supports your elbows.',
      how: ['Light weight, three seconds down.'],
      blocks: [
        { name: 'Reverse wrist curls, each arm', sets: 3, reps: 1, count: 12, est: 60, setRest: 45, load: true },
        { name: 'Slow forearm rotations, each arm', sets: 2, reps: 1, count: 12, est: 60, setRest: 45, load: true },
        { name: 'Finger extensions with a rubber band', sets: 2, reps: 1, count: 20, est: 30, setRest: 30 },
      ] },

    // ---------------------------------------------------------------- mobility
    { id: 'hips', name: 'Hip mobility', cat: 'mobility', effort: 2, place: 'Home',
      summary: 'Open hips for high feet.',
      why: 'Hips close to the wall save your fingers.',
      how: ['Mild stretch, no pain.'],
      blocks: [
        { name: 'Frog stretch', sets: 2, reps: 1, work: 45, setRest: 15 },
        { name: 'Low lunge', sets: 2, reps: 2, work: 40, rest: 5, setRest: 15, sides: true },
        { name: 'Pigeon', sets: 1, reps: 2, work: 45, rest: 5, after: 15, sides: true },
        { name: 'Seated straddle', sets: 2, reps: 1, work: 45, setRest: 15 },
      ] },
    { id: 'shoulders-mobility', name: 'Shoulders and upper back', cat: 'mobility', effort: 2, place: 'Home',
      summary: 'Undo the climber hunch.',
      why: 'Makes long reaches easier.',
      how: ['Move slowly. No pinching.'],
      blocks: [
        { name: 'Doorway chest stretch', sets: 2, reps: 1, work: 40, setRest: 10 },
        { name: 'Thread the needle', sets: 1, reps: 2, work: 40, rest: 5, after: 10, sides: true },
        { name: 'Lat stretch on a bar or table', sets: 2, reps: 1, work: 40, setRest: 10 },
        { name: 'Forearm stretch, palms down then up', sets: 1, reps: 2, work: 40, rest: 5 },
      ] },
  ];

  /* Plans. `phases` cover consecutive weeks. Each entry in `days` is one training day: a list
     of workout ids, done in order. `scale` below 1 marks an easy week. */
  const plans = [
    { id: 'foundations', name: 'Climbing foundations', level: 'Newer climbers', perWeek: 2,
      summary: 'Technique and easy mileage twice a week. No fingerboard needed.',
      goal: 'Move better and get strong without overloading your fingers.',
      phases: [
        { name: 'Learn', weeks: 3, days: [['warmup-full', 'quiet-feet', 'push-balance'], ['warmup-full', 'straight-arms', 'five-three']] },
        { name: 'Build', weeks: 2, days: [['warmup-full', 'flag-practice', 'one-on-one-off'], ['warmup-full', 'board-power', 'core-tension']] },
        { name: 'Easy week', weeks: 1, scale: 0.6, days: [['warmup-full', 'quiet-feet'], ['five-three', 'hips']] },
      ] },
    { id: 'boulder-strength', name: 'Stronger bouldering', level: 'Intermediate', perWeek: 3,
      summary: 'Eight weeks from general strength to hard problems.',
      goal: 'Build finger and pulling strength, then use it on the wall.',
      phases: [
        { name: 'Base', weeks: 3, days: [['warmup-full', 'long-hangs', 'push-balance'], ['warmup-full', 'boulder-triples', 'core-tension'], ['warmup-full', 'straight-arms', 'weighted-pullups']] },
        { name: 'Easy week', weeks: 1, scale: 0.6, days: [['warmup-full', 'quiet-feet'], ['five-three', 'hips'], ['warmup-full', 'board-power']] },
        { name: 'Strength', weeks: 3, days: [['warmup-fingers', 'max-hangs', 'weighted-pullups'], ['warmup-full', 'limit-boulders'], ['warmup-full', 'board-power', 'push-balance']] },
        { name: 'Easy week, then send', weeks: 1, scale: 0.5, days: [['warmup-fingers', 'max-hangs'], ['five-three', 'hips'], ['warmup-full', 'limit-boulders']] },
      ] },
    { id: 'route-endurance', name: 'Route endurance', level: 'Intermediate', perWeek: 3,
      summary: 'Eight weeks for climbing longer without the pump.',
      goal: 'Recover faster on the wall, then hold on through hard sections.',
      phases: [
        { name: 'Base', weeks: 3, days: [['warmup-full', 'one-on-one-off', 'forearm-care'], ['warmup-full', 'board-power', 'push-balance'], ['warmup-full', 'steady-20', 'hips']] },
        { name: 'Easy week', weeks: 1, scale: 0.6, days: [['warmup-full', 'five-three'], ['warmup-full', 'quiet-feet'], ['steady-20', 'hips']] },
        { name: 'Power endurance', weeks: 3, days: [['warmup-full', 'route-doubles'], ['warmup-fingers', 'repeaters', 'core-tension'], ['warmup-full', 'mileage', 'forearm-care']] },
        { name: 'Easy week, then send', weeks: 1, scale: 0.5, days: [['warmup-full', 'mileage'], ['five-three', 'hips'], ['warmup-full', 'route-doubles']] },
      ] },
    { id: 'finger-strength', name: 'Finger strength', level: 'Two or more years climbing', perWeek: 2,
      summary: 'Six weeks of hangs, twice a week, alongside your normal climbing.',
      goal: 'Add load to your 20 mm hang. Do the max hang test before and after.',
      phases: [
        { name: 'Prepare', weeks: 2, days: [['warmup-fingers', 'long-hangs', 'forearm-care'], ['warmup-fingers', 'repeaters', 'push-balance']] },
        { name: 'Max strength', weeks: 3, days: [['warmup-fingers', 'max-hangs', 'forearm-care'], ['warmup-fingers', 'max-hangs', 'push-balance']] },
        { name: 'Easy week, then test', weeks: 1, scale: 0.5, days: [['warmup-fingers', 'easy-hangs'], ['warmup-fingers', 'max-hangs']] },
      ] },
    { id: 'power-endurance-peak', name: 'Power endurance peak', level: 'Intermediate and up', perWeek: 3,
      summary: 'Four focused weeks before a trip or competition.',
      goal: 'Turn your strength into longer hard efforts.',
      phases: [
        { name: 'Build', weeks: 3, days: [['warmup-full', 'four-by-four', 'core-tension'], ['warmup-full', 'limit-boulders'], ['warmup-full', 'boulder-triples', 'push-balance']] },
        { name: 'Taper', weeks: 1, scale: 0.5, days: [['warmup-full', 'four-by-four'], ['warmup-full', 'board-power'], ['five-three', 'hips']] },
      ] },
    { id: 'home-maintenance', name: 'Home training', level: 'Anyone with a fingerboard', perWeek: 3,
      summary: 'Four weeks of short sessions for when you cannot get to the gym.',
      goal: 'Keep fingers, shoulders and core ticking over.',
      phases: [
        { name: 'Keep it going', weeks: 3, days: [['easy-hangs', 'push-balance'], ['legs-hips', 'core-tension'], ['easy-hangs', 'lock-offs', 'shoulders-mobility']] },
        { name: 'Easy week', weeks: 1, scale: 0.6, days: [['easy-hangs', 'hips'], ['core-tension', 'shoulders-mobility'], ['easy-hangs', 'push-balance']] },
      ] },
  ];

  const tests = [
    { id: 'max-hang', name: 'Max hang, 20 mm edge', unit: 'kg', signed: true,
      how: 'Warm up. Half crimp, both hands, 7 seconds. Add 5 kg or less at a time, 2 to 3 minutes between tries. Pulley took weight off? Use a minus number.' },
    { id: 'max-pullup', name: 'Heaviest pull-up', unit: 'kg', signed: true,
      how: 'One clean pull-up from straight arms. 0 means body weight.' },
    { id: 'repeater-time', name: 'Repeaters to failure', unit: 's',
      how: 'Hang 7 seconds, rest 3, at about 60% of your max hang total, until you miss one. Enter the total seconds.' },
    { id: 'best-grade', name: 'Hardest boulder this month', unit: 'V',
      how: 'The hardest you sent in the last month, on any wall.' },
  ];

  const timerPresets = [
    { name: 'Repeaters', work: 7, rest: 3, reps: 6, sets: 5, setRest: 150 },
    { name: 'Max hang', work: 10, rest: 0, reps: 1, sets: 5, setRest: 180 },
    { name: '1 on, 1 off', work: 60, rest: 60, reps: 10, sets: 1, setRest: 0 },
    { name: 'Tabata', work: 20, rest: 10, reps: 8, sets: 1, setRest: 0 },
  ];

  return { categories, workouts, plans, tests, timerPresets };
});
