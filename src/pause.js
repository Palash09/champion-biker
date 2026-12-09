// Pause menu: resume / restart / main menu, sound volume and a controls reference (keyboard, gamepad, touch).
// Works with the mouse, touch, the keyboard (↑ ↓ Enter, ← → for the controls tabs) and a gamepad (d-pad, A, B, LB/RB).
import { SETTINGS, save } from './settings.js';

const CONTROLS = {
  keyboard: [['Throttle', ['W']], ['Brake', ['S', 'Space']], ['Steer', ['A', 'D'], ['←', '→']], ['Lean forward / back, also in the air', ['↑', '↓']],
    ['Reset the bike', ['R']], ['Change camera', ['C']], ['Mute', ['M']], ['Pause', ['Esc']], ['Restart the race', ['Enter']],
    ['Change bike, at the gate', ['B']], ['Main menu', ['Q']]],
  gamepad: [['Throttle', ['RT']], ['Brake', ['LT']], ['Steer', ['Left stick']], ['Lean forward / back', ['Right stick']],
    ['Change camera', ['Y']], ['Reset the bike', ['Back']], ['Pause', ['Start']]],
  touch: [['Steer', ['Left thumb stick, sideways']], ['Lean forward / back', ['Left thumb stick, up and down']], ['Throttle', ['Gas pad']],
    ['Brake', ['Brake pad']], ['Reset the bike, camera, pause', ['Buttons at the top']]],
};
const TABS = { keyboard: 'Keyboard', gamepad: 'Gamepad', touch: 'Touch' };

export function makePauseMenu({ onResume, onRestart, onMenu, audio }) {
  const el = document.getElementById('pause'), $ = s => el.querySelector(s);
  const acts = [...el.querySelectorAll('.p-act')], tabsEl = $('.p-tabs'), list = $('.p-list'), vol = $('#p-vsound');
  const run = { resume: onResume, restart: onRestart, menu: onMenu };
  let sel = 0, tab = 'keyboard';

  const tabNames = Object.keys(TABS);
  tabsEl.innerHTML = tabNames.map(k => `<button role="tab" data-tab="${k}">${TABS[k]}</button>`).join('');
  const showTab = k => {
    tab = k;
    for (const b of tabsEl.children) { const on = b.dataset.tab === k; b.classList.toggle('on', on); b.setAttribute('aria-selected', on); }
    list.innerHTML = CONTROLS[k].map(([what, ...alts]) => `<dt>${what}</dt><dd>${alts.map(keys => keys.map(c => `<kbd>${c}</kbd>`).join('')).join('<span class="p-or">or</span>')}</dd>`).join('');
  };
  const select = i => { sel = (i + acts.length) % acts.length; acts.forEach((b, k) => b.classList.toggle('on', k === sel)); acts[sel].focus({ preventScroll: true }); };

  acts.forEach((b, i) => { b.onclick = () => run[b.dataset.act](); b.onpointerenter = () => select(i); });
  tabsEl.onclick = e => e.target.dataset.tab && showTab(e.target.dataset.tab);
  vol.oninput = () => { audio.setVolume ? audio.setVolume(+vol.value) : (SETTINGS.sound = +vol.value); save(); };

  return {
    open(status) {
      $('.p-kicker').textContent = status;
      vol.value = SETTINGS.sound;
      // the controls you are most likely using right now
      showTab(document.body.classList.contains('touch') ? 'touch' : navigator.getGamepads?.()[0] ? 'gamepad' : 'keyboard');
      el.style.display = 'flex'; select(0);
    },
    close() { el.style.display = 'none'; document.activeElement?.blur?.(); },
    // keyboard while paused; true if handled (main.js then ignores the key)
    key(e) {
      const t = tabNames.indexOf(tab);
      if (e.code === 'ArrowUp' || e.code === 'KeyW') select(sel - 1);
      else if (e.code === 'ArrowDown' || e.code === 'KeyS') select(sel + 1);
      else if (e.code === 'ArrowLeft' || e.code === 'KeyA') showTab(tabNames[(t + tabNames.length - 1) % tabNames.length]);
      else if (e.code === 'ArrowRight' || e.code === 'KeyD') showTab(tabNames[(t + 1) % tabNames.length]);
      else if (e.code === 'Enter' || e.code === 'Space') { if (e.target === vol) return true; run[acts[sel].dataset.act](); }
      else if (e.code === 'Escape') onResume();
      else if (e.code === 'KeyQ') onMenu();
      else return e.code !== 'KeyM' && e.code !== 'Tab';   // M (mute) and Tab (focus) keep working; nothing else reaches the race
      e.preventDefault();
      return true;
    },
    // gamepad buttons pressed this frame (standard mapping)
    pad(pressed) {
      const t = tabNames.indexOf(tab);
      if (pressed[12]) select(sel - 1);
      if (pressed[13]) select(sel + 1);
      if (pressed[4]) showTab(tabNames[(t + tabNames.length - 1) % tabNames.length]);
      if (pressed[5]) showTab(tabNames[(t + 1) % tabNames.length]);
      if (pressed[0]) run[acts[sel].dataset.act]();
      else if (pressed[1] || pressed[9]) onResume();
    },
  };
}
