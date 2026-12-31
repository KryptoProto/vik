// Signs in, then draws the three rankings the server sends:
// { handle, updatedAt, method (optional), sample (true for made-up posts), posts: [...], photos: [ids], videos: [ids], overall: [ids] }, each list best first.
{
  const GATE = 'https://vik-gate.page-gate.workers.dev', SERVER = 'https://vik-posts.page-gate.workers.dev';
  const STEP = 20;
  const METHOD = 'By points: 1 for each like and reply, 2 for each repost, quote and bookmark. Ties go to the post with more views. X only counts views since late 2022, so older posts show none.';
  const $ = (id) => document.getElementById(id);
  const ICON = {
    photo: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="9" cy="10" r="1.8"/><path d="m4 18 5-4 3 2 4-4 5 4"/></svg>',
    video: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="3"/><path d="m10 9 5 3-5 3z"/></svg>',
  };
  const NUMS = [['views', 'views'], ['likes', 'likes'], ['reposts', 'reposts'], ['bookmarks', 'bookmarks']];
  let data, posts, list = 'overall', shown = STEP;

  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const short = (n) => n < 10000 ? n.toLocaleString('en-US') : new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 }).format(n);
  const day = (iso) => new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'America/Denver' });
  const clock = (ms) => { const s = Math.round(ms / 1000); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };

  function picture(post, big) {
    const pic = el('div', 'pic');
    pic.innerHTML = ICON[post.type];
    if (/^https:\/\/pbs\.twimg\.com\//.test(post.thumbnail || '')) {
      const img = el('img');
      img.alt = ''; img.decoding = 'async';
      if (!big) img.loading = 'lazy';
      img.onerror = () => img.remove(); // the icon behind it stays
      img.src = post.thumbnail;
      pic.append(img);
    }
    if (post.type === 'video' && post.durationMs) pic.append(el('span', 'len', clock(post.durationMs)));
    else if (post.count > 1) pic.append(el('span', 'len', post.count + (big ? ' photos' : '')));
    return pic;
  }

  function row(post, i) {
    const li = el('li', i ? '' : 'first'), a = el('a'), words = el('div');
    a.href = `https://x.com/${encodeURIComponent(data.handle)}` + (data.sample ? '' : `/status/${encodeURIComponent(post.id)}`);
    a.target = '_blank'; a.rel = 'noopener noreferrer';
    const pic = picture(post, !i), rank = el('span', 'rank', i ? i + 1 : list === 'overall' ? '#1 overall' : list === 'photos' ? '#1 photo' : '#1 video');
    if (i) a.append(rank); else pic.append(rank);
    words.append(el('p', 'text', post.text || (post.type === 'video' ? 'Video with no caption' : 'Photo with no caption')));
    words.append(el('p', 'when', `${post.type === 'video' ? 'Video' : 'Photo'}, ${day(post.createdAt)}`));
    const nums = el('p', 'nums');
    if (post.points != null) { const s = el('span', 'points'); s.append(el('b', '', short(post.points)), ' points'); nums.append(s); }
    for (const [key, name] of NUMS) if (post.metrics[key] != null) {
      const s = el('span'); s.append(el('b', '', short(post.metrics[key])), ' ' + name); nums.append(s);
    }
    words.append(nums); a.append(pic, words); li.append(a);
    return li;
  }

  function draw() {
    const all = data[list].map((id) => posts.get(id)).filter(Boolean);
    $('list').replaceChildren(...all.slice(0, shown).map(row));
    for (const b of $('tabs').children) b.setAttribute('aria-pressed', b.dataset.list === list);
    const left = all.length - shown;
    $('more').hidden = left <= 0;
    $('more').textContent = `Show ${Math.min(STEP, left)} more of ${all.length}`;
    $('note').hidden = all.length > 0;
    if (!all.length) $('note').textContent = 'No posts in this ranking yet.';
  }

  $('tabs').onclick = (e) => {
    const next = e.target.dataset.list;
    if (!next || !data) return;
    list = next; shown = STEP; draw();
    const top = document.querySelector('header').offsetHeight; // the tabs stick, so their own position moves
    if (scrollY > top) scrollTo(0, top);
  };
  $('more').onclick = () => { shown += STEP; draw(); };

  // ---------- signing in ----------
  // The sign-in is kept in this browser until it runs out, the login changes or Sign out is tapped.
  const KEY = 'vik-sign-in';
  let token = null;
  try { token = localStorage.getItem(KEY); } catch {}
  function keep(value) {
    token = value;
    try { if (value) localStorage.setItem(KEY, value); else localStorage.removeItem(KEY); } catch {}
  }
  const ask = (path, init = {}) => fetch(path, { cache: 'no-store', ...init });
  const wait = (ms) => ms < 90e3 ? 'a minute' : ms < 90 * 60e3 ? Math.ceil(ms / 60e3) + ' minutes' : Math.ceil(ms / 3600e3) + ' hours';
  const LOST = "The page couldn't reach its server. Check your connection and try again.";

  function show(what) { // 'login', 'list' or 'note'
    $('login').hidden = what !== 'login';
    document.querySelector('nav').hidden = $('sub').hidden = $('how').hidden = what !== 'list';
    $('note').hidden = what !== 'note';
    if (what !== 'list') { $('list').replaceChildren(); $('more').hidden = $('sample').hidden = true; }
  }
  function say(message) { $('wrong').hidden = !message; $('wrong').textContent = message || ''; }

  $('login').onsubmit = async (e) => {
    e.preventDefault();
    $('enter').disabled = true; say('');
    try {
      const res = await ask(GATE + '/signin', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: $('username').value, password: $('password').value }) });
      const r = await res.json();
      if (r.token) { keep(r.token); $('password').value = ''; await start(); }
      else if (r.waitMs) say(`Too many wrong tries. Try again in ${wait(r.waitMs)}.`);
      else if (res.status === 401) say(`That username or password isn't right. ${r.triesLeft === 1 ? '1 try' : r.triesLeft + ' tries'} left.`);
      else say(r.error === 'not_ready' ? "The logins for this page haven't been set yet." : 'Something went wrong. Try again in a moment.');
    } catch { say(LOST); }
    $('enter').disabled = false;
  };
  $('out').onclick = () => { keep(null); data = null; posts = null; show('login'); scrollTo(0, 0); };

  async function start() {
    if (!token) return show('login');
    show('note'); $('note').textContent = 'Loading the rankings.';
    try {
      const res = await ask(SERVER + '/rankings', { headers: { Authorization: 'Bearer ' + token } });
      if (res.status === 401) { keep(null); return show('login'); }
      if (!res.ok) { $('note').textContent = "The rankings aren't available right now. Try again in a moment."; return; }
      data = await res.json();
    } catch { $('note').textContent = LOST; return; }
    posts = new Map(data.posts.map((p) => [p.id, p]));
    show('list');
    $('sample').hidden = !data.sample;
    $('method').textContent = data.method || METHOD;
    $('updated').textContent = data.updatedAt ? `Numbers from ${day(data.updatedAt)}.` : '';
    draw();
  }

  // ---------- checking for updates ----------
  // Compares this page's stamp with version.json, and reloads into the new version if there is one.
  // The note left before a reload keeps a page that comes back old from reloading again.
  const NOTE = 'site-update', LATE = 'Update is still on its way. Try again in a few minutes.';
  // "2026-12-31.2": the number at the end can pass 9, so it can't be compared as text.
  const newer = (a, b) => { const [d, n] = a.split('.'), [d2, n2] = b.split('.'); return d > d2 || (d === d2 && +n > +n2); };
  const get = (url, cache) => fetch(url, { cache, signal: AbortSignal.timeout(15000) }).then((res) => { if (!res.ok) throw new Error(`${url}: ${res.status}`); return res; });
  async function outdated() {
    const { version } = await (await get('version.json?t=' + Date.now(), 'no-store')).json();
    if (!/^\d{4}-\d\d-\d\d\.\d+$/.test(version)) throw new Error('Unreadable stamp');
    return newer(version, document.querySelector('meta[name="site-version"]').content);
  }
  let hush = 0;
  function tell(message, stay) {
    clearTimeout(hush);
    $('found').textContent = message;
    if (!stay) hush = setTimeout(() => { $('found').textContent = ''; }, 4000);
  }
  $('update').onclick = async () => {
    $('update').disabled = true; tell('Checking…', true);
    try {
      if (!await outdated()) tell('Up to date');
      else {
        tell('Updating…', true);
        await Promise.all([location.pathname, 'page.js'].map(async (url) => (await get(url, 'reload')).arrayBuffer()));
        sessionStorage.setItem(NOTE, Date.now()); // if this fails, so does the update, rather than risk a loop
        return location.reload();
      }
    } catch { tell("Couldn't check. Try again when you're online."); }
    $('update').disabled = false;
  };
  async function afterUpdate() {
    let left = 0;
    try { left = Number(sessionStorage.getItem(NOTE)); sessionStorage.removeItem(NOTE); } catch {}
    if (Date.now() - left > 120e3 || !await outdated().catch(() => false)) return;
    tell(LATE); $('update').scrollIntoView({ block: 'center' });
  }
  start().then(afterUpdate);
}
