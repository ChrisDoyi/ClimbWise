/* What each exercise looks like: which animations, what to watch for, and a real video where detail matters.
   Loops live in demos/<id>.mp4 with a still in demos/<id>.webp. tools/figure/pack.py writes `versions`. */
globalThis.TrainingDemos = (() => {
  const versions = /*versions*/{"feet":{"v":"2b6ee256","w":600,"h":800},"hang":{"v":"1d5fbb68","w":600,"h":800},"lock120":{"v":"ef5cbba7","w":600,"h":800},"lock90":{"v":"f9fd9170","w":600,"h":800},"locktop":{"v":"36c4af6d","w":600,"h":800},"pullup":{"v":"dbea88ee","w":600,"h":800,"effort":{"phases":[["Hang",0.0],["Pull",0.149],["Top",0.351],["Lower",0.457]],"rows":[["Lats","main",[15,15,15,15,15,15,15,20,37,55,60,63,77,93,100,100,100,94,90,90,90,90,75,75,74,73,73,72,72,72,71,69,66,61,56,52,48,46,45,45,43,36,26,18,15,15,15,15]],["Lower traps","help",[15,15,15,16,26,50,78,99,100,100,97,86,72,65,65,64,61,60,60,60,60,60,60,60,60,60,59,59,58,58,57,57,56,56,55,55,55,55,55,54,50,45,40,36,35,35,35,35]],["Arms","main",[12,12,12,12,12,12,12,15,26,41,49,50,56,72,89,99,100,100,100,100,100,100,80,78,77,75,75,75,74,72,70,66,62,58,55,52,51,50,50,48,41,32,22,15,12,12,12,12]]]}},"halfcrimp":{"v":"8c6db6c6","w":600,"h":800,"effort":{"phases":[["Feet on",0.0],["Weight on",0.159],["Hold",0.349],["Feet back on",0.532]],"rows":[["Finger flexors","main",[12,12,12,12,12,12,12,12,13,18,28,37,52,66,73,80,82,82,84,87,90,94,97,99,100,100,100,98,96,92,88,86,83,82,82,78,70,62,47,32,24,16,12,12,12,12,12,12]],["Extensors","help",[12,12,12,12,12,12,12,12,13,19,30,40,57,72,80,88,90,90,91,93,94,97,98,99,100,100,100,99,98,96,93,92,91,90,90,86,76,67,51,35,26,16,12,12,12,12,12,12]]]}},"pulluparm":{"v":"88854c22","w":600,"h":800,"effort":{"phases":[["Hang",0.0],["Pull",0.149],["Top",0.351],["Lower",0.457]],"rows":[["Biceps","main",[12,12,12,12,12,12,12,15,26,41,49,50,56,72,89,99,100,100,100,100,100,100,80,78,77,75,75,75,74,72,70,66,62,58,55,52,51,50,50,48,41,32,22,15,12,12,12,12]],["Brachialis","main",[12,12,12,12,12,12,12,15,26,41,49,50,56,72,89,99,100,100,100,100,100,100,80,78,77,75,75,75,74,72,70,66,62,58,55,52,51,50,50,48,41,32,22,15,12,12,12,12]]]}}}/*end*/;
  const HANG = ['Pull your shoulder blades down before your weight comes on.', 'Elbows almost straight, never locked.', 'Take your feet off slowly, no jumping on.'];
  const REAL = {
    hang: ['Half crimp and open hand form', 'VOI2Xcbe45I'], feet: ['Feet-on fingerboard training', 'ONMdSa1MhzM'], shrug: ['Hanging shrugs', 'akgQbxhrhOc'],
    pinch: ['Pinch training with a block', 'Oc4E02AfQP8'], lock: ['Five lock-off exercises', '9DoSNxTya2c'], ladders: ['Feet-on campus board training', 'VGgUyWqNVEE'],
    dead: ['Deadpoint technique', '5bQmbYjA_40'], flag: ['Flagging', 'juPtjVgcQbg'], straight: ['A drill for straight arms', 'QTmDqm0jhXs'], quiet: ['Quiet feet for climbers', 'WbscmZDybdQ'],
    hollow: ['Hollow hold for climbers', 'nCjvY9lpc-Q'], hinge: ['Single-leg Romanian deadlift', '4tkQicREdUM'], wrist: ['Forearm training for climbers', 'eiOp3hxJVkw'], turn: ['Forearm rotations', 'kZu3e6_g1bs'],
  };
  const EASY = ['Look at a foothold until your foot is on it.', 'Move your hips over the new foot, then stand up.', 'Reach once you are standing, not before.'];
  const STEEP = ['Keep your hips close to the wall.', 'Push through both feet while you reach.', 'If a foot cuts loose, put it back before the next move.'];
  /* What works, when, and the one thing to think about. Main muscles do the lifting, helpers hold the position.
     When each muscle is at its hardest follows studies that measured it: tools/figure/shots.py names them. */
  const WORK = {
    pullup: { focus: 'Start with your shoulder blades, not your arms. Draw them down, then drive your elbows to your ribs.',
      main: [['Lats', 'Wide muscles of your back. Hardest in the top half.'], ['Biceps and brachialis', 'Front of your upper arms. They shorten and thicken as the elbow bends, hardest near the bar.']],
      help: [['Lower traps', 'Hold the shoulder blades down. Hardest right at the start.'], ['Backs of the shoulders and forearms', 'Work along the whole way.']],
      feel: 'You should feel it along the sides of your back. If you only feel your arms, slow down the first few centimetres.',
      basis: 'The order comes from a study that measured pull-ups.' },
    halfcrimp: { focus: 'Hold the shape of your hand. If the middle joints start to open, the set is over.',
      main: [['Finger flexors', 'Inside of your forearm. Hardest in the last seconds, as they tire.']],
      help: [['Extensors', 'Back of your forearm. Keep the wrist steady for the whole hang.']],
      feel: 'You should feel it in the thick part of your forearm. Stop if you feel anything sharp in a finger.',
      basis: 'Which muscles work comes from a study of climbers\' grips.' },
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
    'pull-ups': [['pullup', 'pulluparm'], ['Shoulder blades down first, then bend the elbows.', 'Chin over the bar without craning your neck.', 'Lower slower than you pulled, to straight arms.'], 'lock', 'pullup'],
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
  const LABELS = { pullup: 'From behind', pulluparm: 'Arm close-up', bigmove: 'Big move', board: 'Steep wall', easyclimb: 'Easy climbing', feet: 'Placing feet', feetonhang: 'Feet on the floor', hang: 'Whole body' };
  const label = id => LABELS[id] || (id.startsWith('grip') || id === 'halfcrimp' ? 'Close-up' : 'Whole body');
  const file = (id, ext) => `demos/${id}.${ext}?v=${versions[id].v}`;
  return { versions, of, find, file, label, files: Object.keys(versions).flatMap(id => [file(id, 'webp'), file(id, 'mp4')]) };
})();
