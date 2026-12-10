// Player settings, kept in localStorage. Volumes apply live; AI difficulty is read when the race loads.
const KEY = 'cbSettings';
export const SETTINGS = { music: 0.7, sound: 0.8, diff: 'normal', ...JSON.parse(localStorage.getItem(KEY) || '{}') };
export const LOADED_DIFF = SETTINGS.diff;
export const ttBestKey = (track, cls) => `cbTT_${track}_${cls}`;   // time trial: best lap per track and bike
export const save = () => localStorage.setItem(KEY, JSON.stringify(SETTINGS));
// AI: share of the speed plan ridden on the straights, and of tyre grip used in corners (normal = the trained values)
export const DIFFICULTY = {
  easy: { label: 'Easy', skill: [0.86, 0.92], corner: 0.8 },
  normal: { label: 'Normal', skill: [0.96, 1.0], corner: 0.85 },
  hard: { label: 'Hard', skill: [0.99, 1.01], corner: 0.88 },
};
