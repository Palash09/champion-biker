// Everything the announcer can say: clip id → text. Each clip is assets/voice/<id>.mp3 (record them with ElevenLabs;
// docs/announcer-script.md lists them). The game picks clips by id; missing files are simply skipped.
import { ROSTER } from './roster.js';

const AI = ROSTER.filter(r => r.num !== 1);
const who = r => `Number ${r.num}, ${r.name.split(' ').pop()}`;
export const CLIPS = {
  gate_intro: 'Riders are on the gate! Six of the fastest riders in the world!',
  gate_drop_1: 'And the gate drops!',
  gate_drop_2: "They're away! Here we go!",
  ...Object.fromEntries(ROSTER.map(r => [`holeshot_${r.num}`, r.num === 1 ? 'Holeshot goes to number one! That is you out front!' : `Holeshot goes to ${who(r)}!`])),
  ...Object.fromEntries(ROSTER.map(r => [`lead_${r.num}`, r.num === 1 ? 'Number one takes the lead! You are out front!' : `${who(r)} takes the lead!`])),
  ...Object.fromEntries(AI.map(r => [`you_pass_${r.num}`, `Number one goes right by ${who(r)}!`])),
  ...Object.fromEntries(AI.map(r => [`passed_by_${r.num}`, `${who(r)} makes the pass on number one!`])),
  ...Object.fromEntries(AI.map(r => [`down_${r.num}`, `Oh! ${who(r)} goes down!`])),
  crash_you_1: 'Ooh! Down goes number one!',
  crash_you_2: 'Big crash for number one!',
  crash_you_3: 'Number one is down! Get back up!',
  air_1: 'Huge air from number one!',
  air_2: 'Look at that jump!',
  air_3: 'Sending it!',
  lap_2: 'Lap two, and the pace is heating up!',
  white_flag: 'White flag! Final lap!',
  win_you: 'Checkered flag! Number one takes the win! What a ride!',
  ...Object.fromEntries(AI.map(r => [`wins_${r.num}`, `Checkered flag! ${who(r)} wins it!`])),
  ...Object.fromEntries([2, 3, 4, 5, 6].map(p => [`you_finish_p${p}`, p <= 3 ? `And you're on the box, bringing it home in P ${p}!` : `And you bring it home in P ${p}.`])),
  idle_1: 'What a night of racing here!',
  idle_2: 'Listen to this crowd!',
  idle_3: 'Tight racing through the whoops tonight.',
  idle_4: 'This main event is brought to you by palasharma dot com.',
  idle_5: 'Product builder, scalable A I tools. Check out palasharma dot com.',
  idle_6: 'The track is getting rough out there.',
  idle_7: 'Watch the lines through the sand section.',
  idle_8: 'Make some noise!',
};

const pick = (...ids) => ids;   // the announcer chooses among the ones that are recorded
export const LINES = {
  gate: () => 'gate_intro',
  drop: () => pick('gate_drop_1', 'gate_drop_2'),
  holeshot: r => `holeshot_${r.num}`,
  lead: r => `lead_${r.num}`,
  youPass: r => `you_pass_${r.num}`,
  passedBy: r => `passed_by_${r.num}`,
  down: r => `down_${r.num}`,
  lap2: () => 'lap_2',
  whiteFlag: () => 'white_flag',
  youWin: () => 'win_you',
  wins: r => `wins_${r.num}`,
  youFinish: p => `you_finish_p${p}`,
  crash: () => pick('crash_you_1', 'crash_you_2', 'crash_you_3'),
  air: () => pick('air_1', 'air_2', 'air_3'),
  idle: () => pick(...Object.keys(CLIPS).filter(k => k.startsWith('idle_'))),
};
