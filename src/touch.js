// Touch controls for phones and tablets: a floating thumb stick on the left half (x steers, y leans), throttle and
// brake pads on the right, and small reset / camera / pause buttons. Buttons send the same key events as the
// keyboard, so every rule in main.js (respawn only while racing, pause, next round…) applies unchanged.
export const isTouch = () => new URLSearchParams(location.search).has('touch') || matchMedia('(pointer: coarse)').matches;

const key = (code, down) => dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { code, key: code, bubbles: true }));
const ICON = {
  reset: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/>',
  camera: '<path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z"/><circle cx="12" cy="13" r="3"/>',
  pause: '<rect x="6" y="4" width="4" height="16" rx="1"/><rect x="14" y="4" width="4" height="16" rx="1"/>',
};
const svg = p => `<svg viewBox="0 0 24 24">${p}</svg>`;

export function makeTouch() {
  const state = { steer: 0, lean: 0, active: false };
  if (!isTouch()) return state;
  document.body.classList.add('touch');
  const el = document.createElement('div'); el.id = 'touch';
  el.innerHTML = `
    <div class="t-stick"><div class="t-base"><div class="t-knob"></div></div></div>
    <button class="t-pad t-brake" data-key="KeyS">Brake</button>
    <button class="t-pad t-gas" data-key="KeyW">Gas</button>
    <div class="t-top">
      <button class="t-btn" data-tap="KeyR" aria-label="Reset bike">${svg(ICON.reset)}</button>
      <button class="t-btn" data-tap="KeyC" aria-label="Camera">${svg(ICON.camera)}</button>
      <button class="t-btn" data-tap="Escape" aria-label="Pause">${svg(ICON.pause)}</button>
    </div>
    <button class="t-next" data-tap="Enter">Continue</button>`;
  document.body.appendChild(el);

  // hold buttons: key down while a finger is on them (pointer capture keeps it if the thumb slides a little)
  for (const b of el.querySelectorAll('[data-key]')) {
    const code = b.dataset.key, up = e => { if (b.classList.contains('on')) { b.classList.remove('on'); key(code, false); } };
    b.addEventListener('pointerdown', e => { e.preventDefault(); b.setPointerCapture(e.pointerId); b.classList.add('on'); key(code, true); });
    b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up); b.addEventListener('lostpointercapture', up);
  }
  for (const b of document.querySelectorAll('[data-tap]')) b.addEventListener('pointerdown', e => { e.preventDefault(); key(b.dataset.tap, true); key(b.dataset.tap, false); });

  // stick: appears where the thumb lands in the left zone; x = steer, y = lean (push up = lean forward)
  const zone = el.querySelector('.t-stick'), base = el.querySelector('.t-base'), knob = el.querySelector('.t-knob'), R = 56;
  let id = null, ox = 0, oy = 0;
  const curve = v => Math.sign(v) * Math.min(1, Math.max(0, Math.abs(v) - 0.08) / 0.92) ** 1.4;   // dead zone, softer near centre
  zone.addEventListener('pointerdown', e => {
    if (id !== null) return; e.preventDefault(); id = e.pointerId; zone.setPointerCapture(id);
    const r = zone.getBoundingClientRect(); ox = e.clientX - r.left; oy = e.clientY - r.top;
    base.style.left = ox + 'px'; base.style.top = oy + 'px'; base.classList.add('on'); state.active = true;
  });
  zone.addEventListener('pointermove', e => {
    if (e.pointerId !== id) return;
    const r = zone.getBoundingClientRect(); let dx = e.clientX - r.left - ox, dy = e.clientY - r.top - oy;
    const d = Math.hypot(dx, dy); if (d > R) { dx *= R / d; dy *= R / d; }
    knob.style.transform = `translate(${dx}px, ${dy}px)`;
    state.steer = -curve(dx / R); state.lean = -curve(dy / R);
  });
  const release = e => { if (e.pointerId !== id) return; id = null; state.steer = state.lean = 0; state.active = false; knob.style.transform = ''; base.classList.remove('on'); };
  zone.addEventListener('pointerup', release); zone.addEventListener('pointercancel', release);
  addEventListener('contextmenu', e => e.preventDefault());
  return state;
}

// self-check of the stick curve: centre dead zone, full deflection reaches 1, direction kept
{ const curve = v => Math.sign(v) * Math.min(1, Math.max(0, Math.abs(v) - 0.08) / 0.92) ** 1.4;
  console.assert(curve(0.05) === 0 && curve(1) === 1 && curve(-1) === -1 && curve(0.5) > 0, 'touch stick curve'); }
