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
    warmup: 'Warm-up', fingers: 'Fingers', strength: 'Strength and power',
    pe: 'Power endurance', endurance: 'Endurance', technique: 'Technique',
    conditioning: 'Conditioning', mobility: 'Mobility',
  };

  const FINGER_CARE = 'Warm up first. Stop if you feel sharp pain in a finger, elbow or shoulder. New to climbing (under about two years) or still growing? Skip weighted hangs and climb instead.';

  const workouts = [
    // ---------------------------------------------------------------- warm-up
    { id: 'warmup-full', name: 'Full warm-up', cat: 'warmup', effort: 3, place: 'Gym',
      summary: 'Pulse up, joints moving, then easy climbing that gets a little harder.',
      why: 'Cold fingers and shoulders are weaker and easier to hurt. Do this before anything hard.',
      how: ['Keep the climbing easy enough to talk.', 'Raise the difficulty slowly and finish near your usual flash level.'],
      blocks: [
        { name: 'Skip, jog or fast walk', sets: 1, reps: 1, work: 180, after: 15 },
        { name: 'Arm circles and shoulder rolls', sets: 1, reps: 2, work: 30, rest: 5, after: 10 },
        { name: 'Finger curls: open and close your hands', sets: 1, reps: 2, work: 30, rest: 10, after: 15 },
        { name: 'Easy climbing on big holds', sets: 1, reps: 3, work: 90, rest: 60, after: 90 },
        { name: 'Moderate problems, smooth feet', sets: 1, reps: 2, work: 60, rest: 90 },
      ] },
    { id: 'warmup-fingers', name: 'Fingerboard warm-up', cat: 'warmup', effort: 3, place: 'Fingerboard',
      summary: 'Short hangs that build from a feet-on pull to a full hang.',
      why: 'Brings your fingers up to load in small steps before a hang session.',
      how: ['Feet stay on the floor for the first block.', 'Pull a bit harder on each hang.'],
      blocks: [
        { name: 'Big edge, feet on the floor', sets: 1, reps: 5, work: 10, rest: 15, after: 60 },
        { name: 'Shoulder shrugs on straight arms', sets: 2, reps: 1, count: 8, est: 25, setRest: 45, after: 60 },
        { name: 'Working edge, light toes', sets: 1, reps: 4, work: 7, rest: 30 },
      ] },

    // ---------------------------------------------------------------- fingers
    { id: 'easy-hangs', name: 'Easy feet-on hangs', cat: 'fingers', effort: 2, place: 'Fingerboard',
      summary: 'Light 10 second pulls with your feet on the floor. About ten minutes.',
      why: 'A gentle, frequent dose for finger strength and tendon health. In app data from about 500 climbers, people who added light hangs to max hangs improved more than with either alone. That study was not randomised, so treat it as a promising sign.',
      how: ['Edge around 20 mm, feet on the floor the whole time.', 'Pull at roughly 40% of your max. You should feel only a small strain.', 'Leave at least six hours between sessions.'],
      caution: 'This should never feel hard. If it does, put more weight on your feet.',
      blocks: [
        { name: 'Four fingers, half crimp', sets: 1, reps: 6, work: 10, rest: 20, after: 20 },
        { name: 'Front three, open hand', sets: 1, reps: 6, work: 10, rest: 20, after: 20 },
        { name: 'Front two, open hand', sets: 1, reps: 2, work: 10, rest: 20, after: 20 },
        { name: 'Middle two, open hand', sets: 1, reps: 2, work: 10, rest: 20 },
      ] },
    { id: 'max-hangs', name: 'Max hangs', cat: 'fingers', effort: 8, place: 'Fingerboard', suggest: { test: 'max-hang', pct: 0.85 },
      summary: 'One heavy 10 second hang, then a long rest.',
      why: 'Teaches your fingers to produce more force. Long rests keep every hang strong.',
      how: ['Use a 20 mm edge in half crimp, shoulders engaged.', 'Pick a load you could hold for about 13 seconds, then stop at 10.', 'If you slip off early, take weight off for the next set.'],
      caution: FINGER_CARE,
      blocks: [{ name: 'Hang', sets: 5, reps: 1, work: 10, setRest: 180, load: true }] },
    { id: 'repeaters', name: 'Repeaters 7:3', cat: 'fingers', effort: 7, place: 'Fingerboard', suggest: { test: 'max-hang', pct: 0.6 },
      summary: '7 seconds on, 3 seconds off, six times. Rest and repeat.',
      why: 'Builds finger strength that lasts, for long sequences of small holds.',
      how: ['Choose a load that gets hard on the last two hangs.', 'Only shake out in the 3 second gaps.'],
      caution: FINGER_CARE,
      blocks: [{ name: 'Hang', sets: 5, reps: 6, work: 7, rest: 3, setRest: 150, load: true }] },
    { id: 'long-hangs', name: 'Long hangs', cat: 'fingers', effort: 6, place: 'Fingerboard',
      summary: '25 to 30 second hangs at a moderate load.',
      why: 'More time under tension with less peak force. A good step between easy hangs and max hangs.',
      how: ['Stop one or two seconds before you would fall.', 'Open hand or half crimp. Never full crimp.'],
      caution: FINGER_CARE,
      blocks: [
        { name: 'Half crimp', sets: 3, reps: 1, work: 25, setRest: 120, after: 150, load: true },
        { name: 'Open hand', sets: 3, reps: 1, work: 25, setRest: 120, load: true },
      ] },
    { id: 'pinch-lifts', name: 'Pinch block lifts', cat: 'fingers', effort: 7, place: 'Pinch block',
      summary: 'Lift a weighted pinch block off the floor and hold it.',
      why: 'Thumb strength for pinches and volumes, without hanging your body weight.',
      how: ['Stand tall, arm straight, lift with your legs.', 'One hang per hand, then rest.'],
      blocks: [{ name: 'Lift and hold', sets: 5, reps: 2, work: 10, rest: 20, setRest: 120, load: true, sides: true }] },

    // ---------------------------------------------------------------- strength and power
    { id: 'limit-boulders', name: 'Limit bouldering', cat: 'strength', effort: 9, place: 'Gym', climbs: true,
      summary: 'A few very hard problems with full rest between tries.',
      why: 'The most specific strength work there is: hard moves on real holds.',
      how: ['Pick problems where you fall on one to three moves.', 'Give each try everything, then use the whole rest.', 'Stop when your tries get clearly worse.'],
      blocks: [{ name: 'One hard attempt', sets: 4, reps: 4, count: 1, est: 30, rest: 180, setRest: 300, unit: 'try' }] },
    { id: 'board-power', name: 'Board session', cat: 'strength', effort: 8, place: 'Board', climbs: true,
      summary: 'Short, steep problems at or just under your flash level.',
      why: 'Steep boards ask for body tension, accurate feet and fast pulls.',
      how: ['Problems of 3 to 8 moves.', 'Keep your feet on. If they cut, control the swing.'],
      blocks: [{ name: 'Board problem', sets: 10, reps: 1, count: 1, est: 30, setRest: 150, unit: 'problem' }] },
    { id: 'dynamic-moves', name: 'Dynamic movement', cat: 'strength', effort: 7, place: 'Gym', climbs: true,
      summary: 'Jumps and deadpoints on good holds.',
      why: 'Trains speed off the wall and timing the catch.',
      how: ['Drive from your legs and look at the hold until you have it.', 'Big holds only. Land well every time.'],
      blocks: [{ name: 'One big move', sets: 4, reps: 4, count: 1, est: 15, rest: 60, setRest: 180, unit: 'try' }] },
    { id: 'weighted-pullups', name: 'Weighted pull-ups', cat: 'strength', effort: 8, place: 'Bar',
      summary: 'Sets of five with enough weight to make the last one slow.',
      why: 'Pulling strength for long moves and lock-offs.',
      how: ['Start from straight arms, shoulders engaged.', 'Leave one rep in reserve.'],
      blocks: [{ name: 'Pull-ups', sets: 5, reps: 1, count: 5, est: 25, setRest: 180, load: true }] },
    { id: 'lock-offs', name: 'Lock-off holds', cat: 'strength', effort: 7, place: 'Bar',
      summary: 'Hold the top, middle and low positions of a pull-up.',
      why: 'Strength at the exact angles where you reach for the next hold.',
      how: ['Pull up with both arms, then hold still.', 'Too easy? Move one hand to a towel hung lower.'],
      blocks: [
        { name: 'Chin over the bar', sets: 3, reps: 1, work: 8, setRest: 90, load: true },
        { name: 'Elbows at 90 degrees', sets: 3, reps: 1, work: 8, setRest: 90, load: true },
        { name: 'Elbows at 120 degrees', sets: 3, reps: 1, work: 8, setRest: 90, load: true },
      ] },

    // ---------------------------------------------------------------- power endurance
    { id: 'four-by-four', name: '4x4s', cat: 'pe', effort: 8, place: 'Gym', climbs: true,
      summary: 'Four problems back to back, then rest. Four rounds.',
      why: 'Teaches you to keep moving well while pumped.',
      how: ['Choose problems about two or three grades below your max.', 'Step straight from one to the next.', 'If you fall early in round two, go easier.'],
      blocks: [{ name: 'Four problems, no rest', sets: 4, reps: 1, count: 4, est: 180, setRest: 240, unit: 'problems' }] },
    { id: 'boulder-triples', name: 'Boulder triples', cat: 'pe', effort: 8, place: 'Gym', climbs: true,
      summary: 'Climb the same problem three times with a minute between.',
      why: 'Raises how much hard climbing you can do before your power fades.',
      how: ['Around flash level, steep, 30 to 45 seconds long.', 'New problem each set.'],
      blocks: [{ name: 'Same problem', sets: 6, reps: 3, count: 1, est: 40, rest: 60, setRest: 180, unit: 'lap' }] },
    { id: 'on-the-minute', name: 'On the minute', cat: 'pe', effort: 7, place: 'Gym', climbs: true,
      summary: 'Start a new problem every 90 seconds.',
      why: 'A lot of quality moves in a short session, with recovery kept honest by the clock.',
      how: ['Climb a problem in the first 40 seconds, rest for whatever is left.', 'Start three grades below your max.'],
      blocks: [{ name: 'One problem', sets: 2, reps: 8, work: 40, rest: 50, setRest: 300 }] },
    { id: 'route-doubles', name: 'Route doubles', cat: 'pe', effort: 9, place: 'Routes', climbs: true,
      summary: 'Two laps, a minute off, two more. Then a long rest.',
      why: 'Practice staying calm and efficient when you are deeply pumped.',
      how: ['One or two grades below your onsight.', 'Expect to fall on the later sets.'],
      blocks: [{ name: 'Double lap', sets: 4, reps: 2, count: 1, est: 300, rest: 60, setRest: 600, unit: 'double lap' }] },
    { id: 'feet-on-ladders', name: 'Feet-on ladders', cat: 'pe', effort: 7, place: 'Campus rungs',
      summary: 'Move your hands up and down rungs with your feet on.',
      why: 'Forearm fitness when the wall is busy.',
      how: ['Feet stay on a chair or kickboard.', 'Keep an even rhythm and breathe out on each move.'],
      caution: FINGER_CARE,
      blocks: [{ name: 'Keep moving', sets: 2, reps: 5, work: 40, rest: 40, setRest: 240 }] },

    // ---------------------------------------------------------------- endurance
    { id: 'steady-20', name: 'Steady climbing', cat: 'endurance', effort: 3, place: 'Gym',
      summary: '20 minutes on the wall without stopping, never properly pumped.',
      why: 'Builds the base that lets your forearms recover on the route.',
      how: ['Easy enough to chat. Traverse, climb up and down.', 'If a pump builds, find better holds and shake.'],
      blocks: [{ name: 'Climb without stopping', sets: 1, reps: 1, work: 1200 }] },
    { id: 'five-three', name: 'Easy fives', cat: 'endurance', effort: 3, place: 'Gym',
      summary: '5 minutes easy climbing, 3 minutes off. Three rounds.',
      why: 'Light mileage that also helps you recover from hard days.',
      how: ['At least four grades below your onsight.', 'Work on quiet feet while it is easy.'],
      blocks: [{ name: 'Easy climbing', sets: 3, reps: 1, work: 300, setRest: 180 }] },
    { id: 'one-on-one-off', name: 'One on, one off', cat: 'endurance', effort: 5, place: 'Gym',
      summary: 'A minute climbing, a minute resting, ten times.',
      why: 'Improves how fast you clear a pump. The pump should only show up near the end.',
      how: ['About two grades below your onsight.', 'Use a mix of holds and angles.'],
      blocks: [{ name: 'Climb', sets: 1, reps: 10, work: 60, rest: 60 }] },
    { id: 'mileage', name: 'Route mileage', cat: 'endurance', effort: 5, place: 'Routes', climbs: true,
      summary: 'Six comfortable routes with five minutes between.',
      why: 'Time on the wall, pacing and clipping practice.',
      how: ['Pick routes you will almost surely finish.', 'Find one proper rest on each route and use it.'],
      blocks: [{ name: 'One route', sets: 6, reps: 1, count: 1, est: 300, setRest: 300, unit: 'route' }] },

    // ---------------------------------------------------------------- technique
    { id: 'quiet-feet', name: 'Quiet feet', cat: 'technique', effort: 3, place: 'Gym', climbs: true,
      summary: 'Place each foot once, silently, and leave it there.',
      why: 'Precise feet take weight off your fingers. The video check counts foot re-placements, so you can measure this one.',
      how: ['Look at the foothold until your foot is on it.', 'If a foot makes a sound or moves, step off and restart the problem.'],
      blocks: [{ name: 'Easy problem, silent feet', sets: 8, reps: 1, count: 1, est: 60, setRest: 60, unit: 'problem' }] },
    { id: 'straight-arms', name: 'Straight arms and hips', cat: 'technique', effort: 4, place: 'Gym', climbs: true,
      summary: 'Move from your hips and legs with long arms.',
      why: 'Bent arms burn out quickly on steep ground.',
      how: ['Turn a hip to the wall before every reach.', 'Try each problem once square-on, then once twisting, and compare.'],
      blocks: [{ name: 'Moderate problem', sets: 8, reps: 1, count: 1, est: 60, setRest: 90, unit: 'problem' }] },
    { id: 'flag-practice', name: 'Flagging practice', cat: 'technique', effort: 4, place: 'Gym', climbs: true,
      summary: 'Climb problems with a flag on every sideways move.',
      why: 'A flag stops you swinging open like a barn door.',
      how: ['Round 1 outside flags, round 2 inside flags, round 3 whichever feels best.', 'Pause for a second after each flag to check you are balanced.'],
      blocks: [{ name: 'Problem with flags', sets: 3, reps: 3, count: 1, est: 60, rest: 60, setRest: 120, unit: 'problem' }] },
    { id: 'repeat-refine', name: 'Repeat and refine', cat: 'technique', effort: 4, place: 'Gym', climbs: true,
      summary: 'Four problems, five minutes on each. Repeat them until every move feels smooth.',
      why: 'In a five-week pilot study, 7 advanced boulderers who practised set board problems this way twice a week moved with better balance and flow. The gain was not clearly bigger than in the 6 who climbed as usual, so treat it as worth trying, not proven.',
      how: ['Pick problems you can already climb, on a board if your gym has one. Swap in a harder one when it gets easy.', 'Change one thing each time: quieter feet, a better hip position, fewer pauses.', 'Rest up to a minute between goes. Do this twice a week, with a day off between.'],
      blocks: [{ name: 'Repeat one problem', sets: 4, reps: 1, work: 300, setRest: 120 }] },

    // ---------------------------------------------------------------- conditioning
    { id: 'push-balance', name: 'Push and shoulders', cat: 'conditioning', effort: 5, place: 'Home',
      summary: 'Push-ups, rows and shoulder work to balance out all the pulling.',
      why: 'Strong pushing muscles and rotator cuffs keep shoulders happy.',
      how: ['Slow on the way down.', 'Stop each set with two reps left.'],
      blocks: [
        { name: 'Push-ups', sets: 3, reps: 1, count: 12, est: 35, setRest: 75 },
        { name: 'Band or towel pull-aparts', sets: 3, reps: 1, count: 15, est: 35, setRest: 60 },
        { name: 'Pike push-ups or overhead press', sets: 3, reps: 1, count: 8, est: 30, setRest: 75, load: true },
      ] },
    { id: 'core-tension', name: 'Core tension', cat: 'conditioning', effort: 6, place: 'Home',
      summary: 'Three rounds of holds that keep your feet on steep walls.',
      why: 'Body tension passes force from your feet to your hands.',
      how: ['Squeeze your glutes and keep your lower back flat.'],
      blocks: [
        { name: 'Hollow hold', sets: 3, reps: 1, work: 25, setRest: 35 },
        { name: 'Side plank', sets: 3, reps: 2, work: 25, rest: 5, setRest: 35, sides: true },
        { name: 'Hanging knee or leg raises', sets: 3, reps: 1, count: 8, est: 30, setRest: 60 },
      ] },
    { id: 'legs-hips', name: 'Legs for climbing', cat: 'conditioning', effort: 6, place: 'Home',
      summary: 'Single-leg squats, hinges and calves.',
      why: 'High steps and heel hooks are leg strength.',
      how: ['Hold something for balance if you need to.'],
      blocks: [
        { name: 'Split squats, each leg', sets: 3, reps: 1, count: 8, est: 50, setRest: 90, load: true },
        { name: 'Single-leg hinges, each leg', sets: 3, reps: 1, count: 8, est: 50, setRest: 90, load: true },
        { name: 'Calf raises', sets: 2, reps: 1, count: 15, est: 35, setRest: 60 },
      ] },
    { id: 'forearm-care', name: 'Forearm and elbow care', cat: 'conditioning', effort: 3, place: 'Home',
      summary: 'Light wrist work for the muscles climbing ignores.',
      why: 'Wrist extensors and rotators support your elbows.',
      how: ['Light weight, three seconds down.'],
      blocks: [
        { name: 'Reverse wrist curls, each arm', sets: 3, reps: 1, count: 12, est: 60, setRest: 45, load: true },
        { name: 'Slow forearm rotations, each arm', sets: 2, reps: 1, count: 12, est: 60, setRest: 45, load: true },
        { name: 'Finger extensions with a rubber band', sets: 2, reps: 1, count: 20, est: 30, setRest: 30 },
      ] },

    // ---------------------------------------------------------------- mobility
    { id: 'hips', name: 'Hip mobility', cat: 'mobility', effort: 2, place: 'Home',
      summary: 'Open hips for high feet and getting close to the wall.',
      why: 'The closer your hips sit to the wall, the less your fingers carry.',
      how: ['Breathe slowly. Mild stretch, no pain.'],
      blocks: [
        { name: 'Frog stretch', sets: 2, reps: 1, work: 45, setRest: 15 },
        { name: 'Low lunge', sets: 2, reps: 2, work: 40, rest: 5, setRest: 15, sides: true },
        { name: 'Pigeon', sets: 1, reps: 2, work: 45, rest: 5, after: 15, sides: true },
        { name: 'Seated straddle', sets: 2, reps: 1, work: 45, setRest: 15 },
      ] },
    { id: 'shoulders-mobility', name: 'Shoulders and upper back', cat: 'mobility', effort: 2, place: 'Home',
      summary: 'Undo the climber hunch in eight minutes.',
      why: 'Freer shoulders make long reaches and gastons easier.',
      how: ['Move slowly and stay out of pinching positions.'],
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
      goal: 'Move better, build a base and get strong without overloading your fingers.',
      phases: [
        { name: 'Learn', weeks: 3, days: [['warmup-full', 'quiet-feet', 'push-balance'], ['warmup-full', 'straight-arms', 'five-three']] },
        { name: 'Build', weeks: 2, days: [['warmup-full', 'flag-practice', 'one-on-one-off'], ['warmup-full', 'board-power', 'core-tension']] },
        { name: 'Easy week', weeks: 1, scale: 0.6, days: [['warmup-full', 'quiet-feet'], ['five-three', 'hips']] },
      ] },
    { id: 'boulder-strength', name: 'Stronger bouldering', level: 'Intermediate', perWeek: 3,
      summary: 'Eight weeks from general strength to hard problems.',
      goal: 'Climb a grade harder by adding finger and pulling strength, then using it on the wall.',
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
      goal: 'Turn the strength you already have into longer hard efforts.',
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
      how: 'Half crimp, both hands, held for 7 seconds. Warm up, then add weight in steps of 5 kg or less with 2 to 3 minutes between tries. Enter the most weight you held. Use a minus number if a pulley took weight off you.' },
    { id: 'max-pullup', name: 'Heaviest pull-up', unit: 'kg', signed: true,
      how: 'One clean pull-up from straight arms. Enter the added weight, or 0 for body weight.' },
    { id: 'repeater-time', name: 'Repeaters to failure', unit: 's',
      how: 'Hang 7 seconds, rest 3, at about 60% of your max hang total. Keep going until you miss a hang. Enter the total seconds on the clock.' },
    { id: 'best-grade', name: 'Hardest boulder this month', unit: 'V',
      how: 'The hardest problem you sent in the last month, on any wall.' },
  ];

  const timerPresets = [
    { name: 'Repeaters', work: 7, rest: 3, reps: 6, sets: 5, setRest: 150 },
    { name: 'Max hang', work: 10, rest: 0, reps: 1, sets: 5, setRest: 180 },
    { name: '1 on, 1 off', work: 60, rest: 60, reps: 10, sets: 1, setRest: 0 },
    { name: 'Tabata', work: 20, rest: 10, reps: 8, sets: 1, setRest: 0 },
  ];

  return { categories, workouts, plans, tests, timerPresets };
});
