// Championship: four rounds on one bike class, points per finish (Supercross scale for a 6-rider gate), saved in
// localStorage so a series survives reloads. A round's race loads with ?champ=1&go=1; points are given once per round.
import { ROSTER } from './race.js';

const KEY = 'cbChamp';
export const ROUNDS = ['sx1', 'sx2', 'sx3', 'mx1'];
export const POINTS = [25, 22, 20, 18, 16, 15];

export const loadChamp = () => JSON.parse(localStorage.getItem(KEY) || 'null');
const store = c => localStorage.setItem(KEY, JSON.stringify(c));

export function newChamp(cls) {
  const c = { cls, round: 0, done: false, points: Object.fromEntries(ROSTER.map(r => [r.num, 0])), results: [] };
  store(c); return c;
}
// order = rider numbers in finishing order; returns the updated state (no change if this round was already scored)
export function award(c, order) {
  if (c.results[c.round]) return c;
  c.results[c.round] = order;
  order.forEach((num, k) => c.points[num] += POINTS[k] ?? 0);
  store(c); return c;
}
export function advance(c) { if (c.round < ROUNDS.length - 1) c.round++; else c.done = true; store(c); return c; }
// standings: [{num, name, pts, last}] best first; ties go to the better result in the latest round
export function table(c) {
  const last = c.results[c.results.length - 1] || [];
  return ROSTER.map(r => ({ num: r.num, name: r.name, pts: c.points[r.num], last: last.indexOf(r.num) }))
    .sort((a, b) => b.pts - a.pts || a.last - b.last);
}
export const roundUrl = c => `?track=${ROUNDS[c.round]}&bike=${c.cls}&champ=1&go=1`;

// self-check: points add up and a round is only scored once
{
  const c = { cls: 'mx450', round: 0, points: Object.fromEntries(ROSTER.map(r => [r.num, 0])), results: [] }, s = localStorage.getItem(KEY);
  award(c, [7, 1, 12, 23, 33, 41]); award(c, [1, 7, 12, 23, 33, 41]);
  console.assert(c.points[7] === 25 && c.points[1] === 22 && table(c)[0].num === 7, 'champ points');
  s == null ? localStorage.removeItem(KEY) : localStorage.setItem(KEY, s);
}
