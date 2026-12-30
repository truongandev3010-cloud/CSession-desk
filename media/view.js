const vscode = acquireVsCodeApi();
const $ = (id) => document.getElementById(id);
const list = $('list');
const search = $('search');
const branchSel = $('branch');
const all = $('all');
const count = $('count');
const menu = $('menu');
const bulk = { resumeSkip: $('bulkSkip'), resume: $('bulkResume'), resumePlan: $('bulkPlan'), fork: $('bulkFork') };
const bulkDelete = $('bulkDelete');

let groups = [];
let claudeExt = false;
const selected = new Set();
let menuFor;
let lastJson = '';
let lastRender = 0;
// Cached reads answer in a few ms; keep the spinner up long enough to be seen.
const MIN_SPIN_MS = 400;
let loadingSince = 0;
search.value = vscode.getState()?.filter ?? '';
// '' all branches, CURRENT each folder's checked-out branch, anything else that branch name.
const CURRENT = '\u0000current';
let branch = vscode.getState()?.branch ?? '';
let launch = vscode.getState()?.launch;
const saveState = () => vscode.setState({ filter: search.value, branch, launch });

const ICONS = {
  logo:
    '<defs><linearGradient id="lg" gradientUnits="userSpaceOnUse" x1="2" y1="2" x2="22" y2="22"><stop offset="0" stop-color="#c4b5fd"/><stop offset="1" stop-color="#7c3aed"/></linearGradient></defs>' +
    '<g stroke="url(#lg)" stroke-width="2.2" stroke-linecap="round">' +
    [0, 30, 60, 90, 120, 150].map((a) => `<path d="M12 2.5v19" transform="rotate(${a} 12 12)"/>`).join('') +
    '</g>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  gear:
    '<path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/>',
  refresh: '<path d="M21 12a9 9 0 1 1-2.64-6.36L21 8"/><path d="M21 3v5h-5"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  play: '<path d="M7 4.5v15l12-7.5z" fill="currentColor"/>',
  skip: '<path d="M4 6.5v11l7-5.5zM12 6.5v11l7-5.5z" fill="currentColor"/>',
  calendar: '<rect x="3.5" y="5" width="17" height="15.5" rx="2"/><path d="M16 3v4M8 3v4M3.5 10h17"/>',
  fork: '<circle cx="12" cy="18" r="2.5"/><circle cx="6" cy="6" r="2.5"/><circle cx="18" cy="6" r="2.5"/><path d="M18 8.5v1.5a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V8.5M12 12v3.5"/>',
  branch: '<path d="M6 3v12"/><circle cx="18" cy="6" r="2.5"/><circle cx="6" cy="18" r="2.5"/><path d="M18 8.5a9 9 0 0 1-9 9"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  stop: '<rect x="6" y="6" width="12" height="12" rx="2"/>',
  trash: '<path d="M3 6h18M8 6V4h8v2M5.5 6l1 14h11l1-14M10 11v5M14 11v5"/>',
  more: '<circle cx="5" cy="12" r="1.6" fill="currentColor"/><circle cx="12" cy="12" r="1.6" fill="currentColor"/><circle cx="19" cy="12" r="1.6" fill="currentColor"/>',
  cube: '<path d="M21 7.5 12 3 3 7.5v9L12 21l9-4.5z"/><path d="m3 7.5 9 4.5 9-4.5M12 12v9"/>',
  layers: '<path d="m12 3 9 4.5-9 4.5-9-4.5z"/><path d="m3 12 9 4.5 9-4.5"/><path d="m3 16.5 9 4.5 9-4.5"/>',
  file: '<path d="M14 3H6.5A1.5 1.5 0 0 0 5 4.5v15A1.5 1.5 0 0 0 6.5 21h11a1.5 1.5 0 0 0 1.5-1.5V8z"/><path d="M14 3v5h5M9 13h6M9 17h6"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5.5A1.5 1.5 0 0 0 14.5 4h-9A1.5 1.5 0 0 0 4 5.5v9A1.5 1.5 0 0 0 5.5 16H8"/>',
  claude: '<path d="M12 3v18M3 12h18M5.6 5.6l12.8 12.8M18.4 5.6 5.6 18.4"/>',
  restore: '<path d="M3 12a9 9 0 1 0 2.64-6.36L3 8"/><path d="M3 3v5h5"/>',
  alert: '<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4M12 17h.01"/>',
  terminal: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="m7 9 3 3-3 3M13 15h4"/>',
  sliders: '<path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/>',
};

const MODES = { bypassPermissions: 'Skip permissions', plan: 'Plan mode', acceptEdits: 'Accept edits' };
const TILES = ['cube', 'layers', 'gear', 'file'];

const send = (type, extra = {}) => vscode.postMessage({ type, ...extra });

function icon(name) {
  const t = document.createElement('template');
  t.innerHTML = `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name]}</svg>`;
  return t.content.firstChild;
}

function el(tag, cls, text, iconName) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (iconName) e.append(icon(iconName));
  if (text !== undefined) e.append(document.createTextNode(text));
  return e;
}

function button(label, cls, iconName, title, onClick) {
  const b = el('button', cls, label, iconName);
  b.title = title;
  b.addEventListener('click', (e) => {
    e.stopPropagation();
    onClick(e);
  });
  return b;
}

function ago(ms) {
  const m = Math.round((Date.now() - ms) / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60);
  return h < 24 ? `${h}h ago` : `${Math.round(h / 24)}d ago`;
}

function tileIcon(s) {
  if (/\(Branch( \d+)?\)$/.test(s.title)) return 'branch';
  let h = 0;
  for (const ch of s.id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return TILES[h % TILES.length];
}

function shown() {
  const f = search.value.trim().toLowerCase();
  const onBranch = (g, s) => !branch || s.branch === (branch === CURRENT ? g.head : branch);
  return groups.map((g) => ({
    ...g,
    sessions: g.sessions.filter((s) => onBranch(g, s) && (!f || s.title.toLowerCase().includes(f))),
  }));
}

function setBranch(value) {
  branch = value;
  saveState();
  render();
}

// Rebuilt on every render: the branches come and go with the sessions and the checkout.
function branchOptions() {
  const counts = new Map();
  for (const s of groups.flatMap((g) => g.sessions)) if (s.branch) counts.set(s.branch, (counts.get(s.branch) ?? 0) + 1);
  const heads = [...new Set(groups.map((g) => g.head).filter(Boolean))];
  if (branch === CURRENT ? !heads.length : branch && !counts.has(branch)) branch = '';
  const option = (value, label) => {
    const o = el('option', '', label);
    o.value = value;
    return o;
  };
  branchSel.replaceChildren(
    option('', 'All branches'),
    ...(heads.length ? [option(CURRENT, `Current branch · ${heads.join(', ')}`)] : []),
    ...[...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([b, n]) => option(b, `${b} (${n})`)),
  );
  branchSel.value = branch;
  branchSel.disabled = !counts.size;
}

// Bulk actions touch only what is on screen, so a filter never hides a selected session.
const visible = () => shown().flatMap((g) => g.sessions);
const picked = () => visible().filter((s) => selected.has(s.id)).map((s) => s.id);

function toggle(id, on) {
  if (on) selected.add(id);
  else selected.delete(id);
  render();
}

function openMenu(s, anchor) {
  const act = (type) => () => {
    closeMenu();
    send(type, { id: s.id });
  };
  const items = [
    button('Resume with preset…', 'menu-item', 'sliders', 'Resume with a preset from settings', act('resumeWith')),
    button('Copy session ID', 'menu-item', 'copy', s.id, act('copyId')),
    button('Open transcript', 'menu-item', 'file', 'Open the .jsonl transcript', act('openTranscript')),
    button('Delete', 'menu-item danger', 'trash', 'Delete this session', () => {
      closeMenu();
      send('delete', { ids: [s.id] });
    }),
  ];
  items[3].disabled = !!s.running;
  if (s.running) items[3].title = 'Running sessions cannot be deleted';
  menu.replaceChildren(...items);
  menu.hidden = false;
  menuFor = s.id;
  placeMenu(anchor);
  items[0].focus();
}

function placeMenu(anchor) {
  const r = anchor.getBoundingClientRect();
  menu.style.top = `${r.bottom + window.scrollY + 4}px`;
  menu.style.left = `${Math.max(8, r.right - menu.offsetWidth)}px`;
}

// A redraw replaces the cards; keep an open menu on its session's new button, or close it if the session is gone.
function keepMenu() {
  if (menu.hidden) return;
  const anchor = list.querySelector(`[data-id="${CSS.escape(menuFor)}"] .more`);
  if (anchor) placeMenu(anchor);
  else closeMenu();
}

function closeMenu() {
  menu.hidden = true;
  menuFor = undefined;
}

function card(s) {
  const sel = selected.has(s.id);
  const state = s.running ? ` running ${s.running}` : s.interrupted ? ' interrupted' : '';
  const c = el('article', `card${sel ? ' selected' : ''}${state}`);
  c.dataset.id = s.id;
  c.title = [`ID: ${s.id}`, s.version && `Claude Code ${s.version}`, `Updated ${new Date(s.mtime).toLocaleString()}`]
    .filter(Boolean)
    .join('\n');
  c.addEventListener('click', (e) => {
    if (e.target === c || e.target.closest('.title, .tile')) toggle(s.id, !sel);
  });

  const box = el('input', 'check');
  box.type = 'checkbox';
  box.checked = sel;
  box.setAttribute('aria-label', `Select ${s.title}`);
  box.addEventListener('change', () => toggle(s.id, box.checked));

  const tile = el('div', 'tile', undefined, tileIcon(s));

  const head = el('div', 'card-head');
  head.append(el('div', 'title', s.title));
  if (claudeExt && !(s.running && s.attached)) {
    head.append(button('', 'icon-btn ghost claude-btn', 'claude', 'Open in Claude Code for VS Code', () => send('openInPanel', { id: s.id })));
  }
  head.append(button('', 'icon-btn ghost more', 'more', 'More actions', (e) => openMenu(s, e.currentTarget)));

  const meta = el('div', 'meta');
  meta.append(
    s.running
      ? el('span', 'status', s.running === 'busy' ? 'Working' : 'Waiting for input')
      : s.interrupted
        ? el('span', 'status stopped', s.interrupted === 'busy' ? 'Interrupted mid-task' : 'Interrupted', 'alert')
        : el('span', 'time', ago(s.mtime), 'clock'),
  );
  if (s.branch) {
    const chip = el('span', s.offBranch ? 'chip off' : 'chip', s.branch, s.offBranch ? 'alert' : 'branch');
    chip.title = `${s.offBranch ? `This session ran on ${s.branch}; the workspace is on ${s.offBranch} now. ` : ''}Click to show only this branch`;
    chip.classList.add('clickable');
    chip.addEventListener('click', (e) => {
      e.stopPropagation();
      setBranch(s.branch);
    });
    meta.append(chip);
  }
  if (MODES[s.permissionMode]) meta.append(el('span', `mode mode-${s.permissionMode}`, MODES[s.permissionMode], 'gear'));

  const act = (type) => () => send(type, { id: s.id });
  const elsewhere = s.running ? ' (running in another terminal)' : '';
  const skip = button('Skip', 'btn skip-btn', 'skip', `Resume with --dangerously-skip-permissions${elsewhere}`, act('resumeSkip'));
  const resume = button('Resume', 'btn solid', 'play', `claude --resume${elsewhere}`, act('resume'));
  const plan = button('Plan', 'btn', 'calendar', 'Resume in plan mode', act('resumePlan'));
  const fork = button('Fork', 'btn', 'fork', 'Resume as a new branch (--fork-session)', act('fork'));
  const actions = el('div', 'actions');
  const stop = button('Stop', 'btn danger', 'stop', 'Stop the Claude process of this session', act('stop'));
  if (s.running && s.attached) {
    // Every resume flavour of a session running in its own terminal just shows that terminal; only Fork differs.
    actions.append(button('Open', 'btn running-btn', 'terminal', 'Show the terminal this session runs in', act('resume')), fork, stop);
  } else if (s.running) {
    // Running elsewhere: resuming it means a second copy, so Stop leads; Plan comes back once it is stopped.
    actions.append(stop, skip, resume, fork);
  } else if (s.interrupted) {
    const busy = s.interrupted === 'busy';
    const where = s.inPanel
      ? `Reopen in the Claude Code panel${busy ? ', with the continue prompt typed in for you to send' : ''}`
      : `Reopen in its last permission mode${busy ? ' and send the continue prompt' : ''}`;
    actions.append(button('Restore', 'btn restore-btn', 'restore', where, act('restore')), skip, plan, fork);
  } else {
    actions.append(skip, resume, plan, fork);
  }

  const body = el('div', 'body');
  body.append(head, meta, actions);
  c.append(box, tile, body);
  return c;
}

function banner(stopped) {
  const unfinished = stopped.filter((s) => s.interrupted === 'busy').length;
  const b = el('div', 'banner', undefined, 'alert');
  const text = el('div', 'banner-text');
  text.append(
    el('strong', '', `${stopped.length} session${stopped.length > 1 ? 's' : ''} stopped when VS Code closed`),
    el('span', '', unfinished ? `${unfinished} in the middle of a task` : 'None was in the middle of a task'),
  );
  const row = el('div', 'actions');
  row.append(
    button('Restore all', 'btn restore-btn', 'restore', 'Reopen each and continue unfinished work', () => send('restoreAll')),
    button('Dismiss', 'btn', undefined, 'Forget them', () => send('dismissInterrupted')),
  );
  text.append(row);
  b.append(text);
  return b;
}

function empty(filtered, folder) {
  const e = el('div', 'empty');
  e.append(el('p', '', filtered ? 'No session matches the filter.' : 'No Claude session for this folder yet.'));
  if (!filtered) e.append(button('New session', 'btn primary', 'plus', 'Start Claude here', () => send('new', { folder })));
  return e;
}

function render() {
  const ids = new Set(groups.flatMap((g) => g.sessions.map((s) => s.id)));
  for (const id of selected) if (!ids.has(id)) selected.delete(id);

  branchOptions();
  const filtered = !!search.value.trim() || !!branch;
  list.replaceChildren();
  const stopped = groups.flatMap((g) => g.sessions).filter((s) => s.interrupted);
  if (stopped.length) list.append(banner(stopped));
  for (const g of shown()) {
    if (groups.length > 1) {
      const h = el('h2', 'group', g.name);
      h.append(button('', 'icon-btn ghost', 'plus', `New session in ${g.name}`, () => send('new', { folder: g.index })));
      list.append(h);
    }
    if (g.sessions.length) list.append(...g.sessions.map(card));
    else list.append(empty(filtered, g.index));
  }

  const candidates = visible();
  const n = picked().length;
  all.disabled = !candidates.length;
  all.checked = n > 0 && n === candidates.length;
  all.indeterminate = n > 0 && n < candidates.length;
  count.textContent = n ? `${n} selected` : 'Select all';
  for (const b of [...Object.values(bulk), bulkDelete]) b.disabled = !n;
}

let stopTimer;
function setLoading(on) {
  clearTimeout(stopTimer);
  const apply = (value) => {
    $('progress').hidden = !value;
    $('refresh').classList.toggle('spinning', value);
    $('refresh').disabled = value;
  };
  if (on) {
    loadingSince = Date.now();
    apply(true);
  } else {
    stopTimer = setTimeout(() => apply(false), Math.max(0, MIN_SPIN_MS - (Date.now() - loadingSince)));
  }
}

function skeleton() {
  const c = el('div', 'card skeleton');
  c.setAttribute('aria-hidden', 'true');
  const body = el('div', 'body');
  body.append(el('div', 'bone title-bone'), el('div', 'bone meta-bone'), el('div', 'bone actions-bone'));
  c.append(el('div', 'bone check-bone'), el('div', 'bone tile-bone'), body);
  return c;
}

function decorate() {
  for (const e of document.querySelectorAll('[data-icon]')) e.prepend(icon(e.dataset.icon));
  bulkDelete.append(icon('trash'));
  $('kbd').textContent = /Mac/.test(navigator.userAgent) ? '⌘K' : 'Ctrl K';
}

decorate();
$('new').addEventListener('click', () => send('new'));
$('settings').addEventListener('click', () => send('settings'));
$('refresh').addEventListener('click', () => {
  setLoading(true);
  send('refresh');
});
all.addEventListener('change', () => {
  for (const s of visible()) {
    if (all.checked) selected.add(s.id);
    else selected.delete(s.id);
  }
  render();
});
for (const [action, b] of Object.entries(bulk)) b.addEventListener('click', () => send('bulk', { action, ids: picked() }));
bulkDelete.addEventListener('click', () => send('delete', { ids: picked() }));
search.addEventListener('input', () => {
  saveState();
  render();
});
branchSel.addEventListener('change', () => setBranch(branchSel.value));
document.addEventListener('click', (e) => {
  if (!menu.hidden && !menu.contains(e.target)) closeMenu();
});
window.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    search.focus();
    search.select();
  } else if (e.key === 'Escape') {
    if (!menu.hidden) closeMenu();
    else if (selected.size) {
      selected.clear();
      render();
    }
  }
});
window.addEventListener('message', (e) => {
  if (e.data.type === 'error') {
    setLoading(false);
    if (!groups.length) list.replaceChildren(el('div', 'empty error', `Could not read the sessions: ${e.data.message}`));
    return;
  }
  if (e.data.type !== 'state') return;
  if (e.data.launch !== launch) {
    launch = e.data.launch;
    branch = '';
    lastJson = '';
    saveState();
  }
  // Busy sessions rewrite their status every second; redraw on a real change, or to age the "5m ago" labels.
  const json = JSON.stringify([e.data.groups, e.data.claudeExt]);
  if (json !== lastJson || Date.now() - lastRender > 25_000) {
    lastJson = json;
    groups = e.data.groups;
    claudeExt = e.data.claudeExt;
    render();
    keepMenu();
    lastRender = Date.now();
  }
  setLoading(false);
});
list.replaceChildren(skeleton(), skeleton(), skeleton());
setLoading(true);
send('ready');
