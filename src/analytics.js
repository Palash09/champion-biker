// Anonymous play analytics: a random visitor id in localStorage (no cookies, nothing personal), events sent to
// /api/track with sendBeacon so they survive the page closing. Off on localhost (add ?analytics to test), in the
// self-driving demo and under browser automation, so tests and demo captures don't count.
const Q = new URLSearchParams(location.search);
const ON = (location.hostname !== 'localhost' && location.hostname !== '127.0.0.1' || Q.has('analytics')) && !Q.has('demo') && !navigator.webdriver;

let vid = localStorage.getItem('cbVid'), fresh = false;
if (!vid) { vid = crypto.randomUUID?.() || String(Math.random()).slice(2); fresh = true; try { localStorage.setItem('cbVid', vid); } catch {} }

export function track(event, props = {}) {
  if (!ON) return;
  const body = JSON.stringify({ e: event, v: vid, ...props });
  if (!navigator.sendBeacon?.('/api/track', new Blob([body], { type: 'application/json' })))
    fetch('/api/track', { method: 'POST', body, headers: { 'content-type': 'application/json' }, keepalive: true }).catch(() => {});
}

// one visit per browser session (round reloads and Q-to-menu don't count again)
if (!sessionStorage.getItem('cbSeen')) { sessionStorage.setItem('cbSeen', '1'); track('visit', { new: fresh }); }
