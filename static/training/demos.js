/* What each exercise looks like: which animations, what to watch for, and a real video where detail matters.
   Loops live in demos/<id>.mp4 with a still in demos/<id>.webp. tools/figure/pack.py writes `versions`. */
globalThis.TrainingDemos = (() => {
  const versions = /*versions*/{"feet":{"v":"2b6ee256","w":600,"h":800},"hang":{"v":"1d5fbb68","w":600,"h":800},"lock120":{"v":"ef5cbba7","w":600,"h":800},"lock90":{"v":"f9fd9170","w":600,"h":800},"locktop":{"v":"36c4af6d","w":600,"h":800},"pullup":{"v":"2f994172","w":600,"h":800},"halfcrimp":{"v":"1af21e38","w":600,"h":800}}/*end*/;
  const HANG = ['Pull your shoulder blades down before your weight comes on.', 'Elbows almost straight, never locked.', 'Take your feet off slowly, no jumping on.'];
  const REAL = {
    hang: ['Half crimp and open hand form', 'VOI2Xcbe45I'], feet: ['Feet-on fingerboard training', 'ONMdSa1MhzM'], shrug: ['Hanging shrugs', 'akgQbxhrhOc'],
    pinch: ['Pinch training with a block', 'Oc4E02AfQP8'], lock: ['Five lock-off exercises', '9DoSNxTya2c'], ladders: ['Feet-on campus board training', 'VGgUyWqNVEE'],
    dead: ['Deadpoint technique', '5bQmbYjA_40'], flag: ['Flagging', 'juPtjVgcQbg'], straight: ['A drill for straight arms', 'QTmDqm0jhXs'], quiet: ['Quiet feet for climbers', 'WbscmZDybdQ'],
    hollow: ['Hollow hold for climbers', 'nCjvY9lpc-Q'], hinge: ['Single-leg Romanian deadlift', '4tkQicREdUM'], wrist: ['Forearm training for climbers', 'eiOp3hxJVkw'], turn: ['Forearm rotations', 'kZu3e6_g1bs'],
  };
  const EASY = ['Look at a foothold until your foot is on it.', 'Move your hips over the new foot, then stand up.', 'Reach once you are standing, not before.'];
  const STEEP = ['Keep your hips close to the wall.', 'Push through both feet while you reach.', 'If a foot cuts loose, put it back before the next move.'];
  // what works, and the one thing to think about: main muscles do the lifting, helpers hold the position
  const WORK = {
    pullup: { focus: 'Start with your shoulder blades, not your arms. Draw them down, then drive your elbows to your ribs.',
      main: ['Lats, the wide muscles of your back', 'Biceps and brachialis, at the front of your upper arms'], help: ['Lower and middle traps, holding the shoulder blades down', 'Backs of the shoulders', 'Forearms, holding the bar'],
      feel: 'You should feel it along the sides of your back. If you only feel your arms, slow down the first few centimetres.' },
    halfcrimp: { focus: 'Hold the shape of your hand. If the middle joints start to open, the set is over.',
      main: ['Finger flexors, on the inside of your forearm'], help: ['Extensors, on the back of your forearm, holding the wrist steady', 'Wrist flexors'],
      feel: 'You should feel it in the meat of your forearm. Stop if you feel anything sharp in a finger.' },
  };
  // names as they appear in the workouts, lower case: [loops, how to do it, real video, what works]
  const of = {
    'skip, jog or fast walk': [['jog'], ['Light, quiet steps.', 'Shoulders loose, arms swinging.', 'Finish warm, not tired.']],
    'arm circles and shoulder rolls': [['armcircles'], ['Slow, big circles with straight arms.', 'Ribs stay down when the arms pass your ears.', 'Change direction halfway.']],
    'finger curls: open and close your hands': [['fingercurls'], ['Spread the fingers wide.', 'Roll into a fist from the tips.', 'Easy effort, no squeezing.']],
    'easy climbing on big holds': [['easyclimb'], EASY], 'moderate problems, smooth feet': [['feet', 'easyclimb'], EASY, 'quiet'],
    'big edge, feet on the floor': [['feetonhang', 'gripopen'], ['Feet carry most of your weight at first.', 'Add weight to your fingers a little each time.', 'Shoulder blades down, elbows almost straight.'], 'feet'],
    'shoulder shrugs on straight arms': [['shrug'], ['Arms stay straight the whole time.', 'Slide your shoulder blades down, then let them rise slowly.', 'It is a small movement.'], 'shrug'],
    'working edge, light toes': [['feetonhang', 'griphalf'], ['Toes only help. Your fingers do most of the work.', 'Shoulder blades down, elbows almost straight.'], 'feet'],
    'four fingers, half crimp': [['feetonhang', 'griphalf'], ['Middle finger joints near a right angle.', 'Fingertips flat, end joints not bent back.', 'Thumb rests, it does not wrap over.'], 'hang'],
    'front three, open hand': [['gripfront3', 'feetonhang'], ['Index, middle and ring finger on the edge.', 'Fingers draped and long, little finger relaxed.', 'Keep your feet on the floor.'], 'hang'],
    'front two, open hand': [['gripfront2', 'feetonhang'], ['Index and middle finger only.', 'Much less weight than three fingers.', 'Stop at any sharp feeling.'], 'hang'],
    'middle two, open hand': [['gripmiddle2', 'feetonhang'], ['Middle and ring finger only.', 'Much less weight than three fingers.', 'Stop at any sharp feeling.'], 'hang'],
    'hang': [['hang', 'griphalf'], HANG, 'hang'], 'half crimp': [['halfcrimp', 'hang'], ['Middle finger joints near a right angle.', ...HANG.slice(0, 2)], 'hang', 'halfcrimp'],
    'open hand': [['gripopen', 'hang'], ['Fingers long and draped over the edge.', ...HANG.slice(0, 2)], 'hang'],
    'lift and hold': [['pinch'], ['Thumb on one side, straight fingers on the other.', 'Stand up with your legs, arm straight.', 'Shoulders level while you hold.'], 'pinch'],
    'one hard attempt': [['board', 'bigmove'], STEEP], 'board problem': [['board'], STEEP], 'four problems, no rest': [['board', 'easyclimb'], STEEP],
    'same problem': [['board', 'easyclimb'], STEEP], 'one problem': [['board', 'easyclimb'], STEEP],
    'one big move': [['bigmove'], ['Sink onto straight arms first.', 'Drive with your legs, arms only guide.', 'Grab the hold at the top of the rise, when you are weightless.'], 'dead'],
    'pull-ups': [['pullup'], ['Shoulder blades down first, then bend the elbows.', 'Chin over the bar without craning your neck.', 'Lower slower than you pulled, to straight arms.'], 'lock', 'pullup'],
    'chin over the bar': [['locktop'], ['Elbows tight to your ribs.', 'Chest close to the bar.', 'Lower slowly when the time is up.'], 'lock'],
    'elbows at 90 degrees': [['lock90'], ['Stop where your elbows make a right angle.', 'Shoulder blades down, ribs in.', 'Lower slowly when the time is up.'], 'lock'],
    'elbows at 120 degrees': [['lock120'], ['Arms a bit more open than a right angle.', 'Keep your shoulders away from your ears.', 'Lower slowly when the time is up.'], 'lock'],
    'keep moving': [['ladders'], ['Feet stay on the whole time.', 'One hand at a time, smooth and even.', 'Step off when your fingers start to open.'], 'ladders'],
    'double lap': [['easyclimb'], EASY], 'climb without stopping': [['easyclimb'], EASY], 'easy climbing': [['easyclimb'], EASY], 'climb': [['easyclimb'], EASY], 'one route': [['easyclimb'], EASY],
    'easy problem, silent feet': [['feet'], ['Watch the foothold until your foot is on it.', 'Land the inside edge by your big toe.', 'Place it once. No tapping, no sound.'], 'quiet'],
    'moderate problem': [['straightarm'], ['Turn one hip to the wall.', 'The holding arm stays long.', 'Your legs lift you to the next hold.'], 'straight'],
    'problem with flags': [['flag'], ['One foot stands, the other leg reaches out to the side.', 'Lean away from the free leg.', 'Settle your balance, then reach.'], 'flag'],
    'push-ups': [['pushup'], ['One straight line from head to heels.', 'Elbows about halfway between your ribs and straight out.', 'Chest close to the floor.']],
    'band or towel pull-aparts': [['pullapart'], ['Arms straight, at chest height.', 'Squeeze your shoulder blades together.', 'Shoulders stay low.']],
    'pike push-ups or overhead press': [['pikepushup'], ['Hips high, weight in your hands.', 'Lower your head in front of your hands.', 'Push back up the way you came.']],
    'hollow hold': [['hollow'], ['Lower back pressed into the floor.', 'If it lifts, raise your legs or bend your knees.', 'Keep breathing.'], 'hollow'],
    'side plank': [['sideplank'], ['Elbow under your shoulder.', 'Lift your hips until your body is one line.', 'Do not let the top shoulder roll forward.']],
    'hanging knee or leg raises': [['kneeraise'], ['Set your shoulders first.', 'Curl your hips up, do not just lift the knees.', 'Lower slowly so you do not swing.']],
    'split squats': [['splitsquat'], ['Long stance, front heel down.', 'Drop straight down.', 'Back knee stops just above the floor.']],
    'single-leg hinges': [['hinge'], ['Push your hips back, soft standing knee.', 'Back flat, free leg in line with it.', 'Hips stay level.'], 'hinge'],
    'calf raises': [['calfraise'], ['Rise over your big toes.', 'Pause at the top.', 'Take three seconds down.']],
    'reverse wrist curls': [['reversecurl'], ['Forearm on your thigh, palm down.', 'Lift the back of your hand.', 'Take three seconds down.'], 'wrist'],
    'slow forearm rotations': [['turns'], ['Forearm on your thigh, weight at one end.', 'Turn palm down, then palm up.', 'Slow both ways, elbow still.'], 'turn'],
    'finger extensions with a rubber band': [['fingerband'], ['Band around the fingertips and thumb.', 'Open against it as wide as you can.', 'Close slowly.']],
    'frog stretch': [['frog'], ['Knees wide, shins pointing straight back.', 'Rock your hips back toward your heels.', 'Stop at a stretch, never a pinch.']],
    'low lunge': [['lowlunge'], ['Tuck your tail first.', 'Then let your hips sink forward.', 'Feel it at the front of the back hip.']],
    'pigeon': [['pigeon'], ['Front shin across the mat, back leg long.', 'Hips level, then fold forward.', 'If your knee complains, pull the front heel closer.']],
    'seated straddle': [['straddle'], ['Kneecaps and toes point up.', 'Tip forward from the hips with a long back.', 'Small moves, slow breaths.']],
    'doorway chest stretch': [['doorway'], ['Elbows level with your shoulders.', 'Step through until your chest opens.', 'Ribs stay down.']],
    'thread the needle': [['threadneedle'], ['Slide one arm under your chest, palm up.', 'Rest that shoulder on the floor.', 'Hips stay over your knees.']],
    'lat stretch on a bar or table': [['latstretch'], ['Hands on the edge, walk your hips back.', 'Let your chest sink between your arms.', 'Knees soft.']],
    'forearm stretch, palms down then up': [['forearmstretch'], ['Arm long in front of you.', 'Draw the hand back with the other one.', 'First palm down, then palm up.']],
  };
  /* A demo for this exercise name, or nothing for one the climber made up. */
  function find(name) {
    const hit = of[String(name || '').trim().toLowerCase().replace(/, each (leg|arm|side)$/, '')];
    const loops = hit && hit[0].filter(id => versions[id]);
    return loops && loops.length ? { loops, cues: hit[1], work: WORK[hit[3]], real: hit[2] && { title: REAL[hit[2]][0], url: 'https://www.youtube.com/watch?v=' + REAL[hit[2]][1] } } : null;
  }
  const LABELS = { bigmove: 'Big move', board: 'Steep wall', easyclimb: 'Easy climbing', feet: 'Placing feet', feetonhang: 'Feet on the floor', hang: 'Whole body' };
  const label = id => LABELS[id] || (id.startsWith('grip') || id === 'halfcrimp' ? 'Close-up' : 'Whole body');
  const file = (id, ext) => `demos/${id}.${ext}?v=${versions[id].v}`;
  return { versions, of, find, file, label, files: Object.keys(versions).flatMap(id => [file(id, 'webp'), file(id, 'mp4')]) };
})();
