const $ = (selector) => document.querySelector(selector);
const main = $('main'),
  modal = $('dialog');
const appearance = document.createElement('select');
appearance.id = 'appearance';
appearance.setAttribute('aria-label', 'Appearance');
for (const choice of ['System', 'Light', 'Dark']) appearance.add(new Option(choice, choice));
appearance.value = localStorage.getItem('dreamwork.appearance') || 'System';
const systemDark = matchMedia('(prefers-color-scheme: dark)');
function applyAppearance() {
  document.documentElement.classList.toggle(
    'dark',
    appearance.value === 'Dark' || (appearance.value === 'System' && systemDark.matches),
  );
}
appearance.onchange = () => {
  localStorage.setItem('dreamwork.appearance', appearance.value);
  applyAppearance();
};
systemDark.addEventListener('change', applyAppearance);
applyAppearance();
modal.addEventListener('close', () => {
  if (!modal.open) {
    draftTask = null;
    modal.replaceChildren();
  }
});
const paths = {
  down: 'M6 9l6 6 6-6',
  search: 'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0m-2 5 6 6',
  overview: 'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
  activity: 'M2 12h5l3-9 4 18 3-9h5',
  members:
    'M15 21v-2a5 5 0 0 0-5-5H7a5 5 0 0 0-5 5v2 M12 7a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0 M16 4a3.5 3.5 0 0 1 0 7 M17 14q5 1 5 6',
  agent:
    'M5 7h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2M9 2h3v5M8.5 12v3M15.5 12v3M1 12v3M23 12v3',
  lock: 'M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3M12 15v2',
  github:
    'M9 22v-4c-4 1-4-2-6-2m12 6v-4q0-1-1-2c4-.5 7-2 7-7q0-2-2-4V2q-2 0-4 1a13 13 0 0 0-6 0Q7 2 5 2v3Q3 7 3 9c0 5 3 6.5 7 7q-1 1-1 2',
  plus: 'M5 12h14M12 5v14',
  close: 'M5 5l14 14M19 5 5 19',
  arrow: 'M4 12h16m-6-6 6 6-6 6',
  branch: 'M6 3v12m3 3a3 3 0 1 1-6 0 3 3 0 1 1 6 0M21 6a3 3 0 1 1-6 0 3 3 0 1 1 6 0M18 9q0 9-9 9',
  file: 'M5 2h9l5 5v15H5z M14 2v6h5',
  warn: 'M12 3 1 21h22zM12 10v4m0 3v.2',
  handoff: 'M3 8h17l-4-4M21 16H4l4 4',
  done: 'M4 12l5 5L20 6',
  active: 'M12 3a9 9 0 1 1-9 9M12 3v9l6 4M4 8l.2-.3M7 4.5l.2-.2',
  open: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0',
  pr: 'M5 8a2.5 2.5 0 1 1 0-5 2.5 2.5 0 1 1 0 5v8m0 5a2.5 2.5 0 1 1 0-5 2.5 2.5 0 1 1 0 5M19 16V9q0-4-4-4h-3l3-3m-3 3 3 3m4 13a2.5 2.5 0 1 1 0-5 2.5 2.5 0 1 1 0 5',
  out: 'M6 18 18 6H8m10 0v10',
};
function icon(key, size = 16) {
  return `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[key]}"/></svg>`;
}
function esc(s) {
  return String(s ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}
const btn = (action, label, cls = '', id = '') =>
  `<button type="button" data-action="${action}" data-id="${id}" class="${cls}">${label}</button>`;
const link = (url, label) =>
  `<a target="_blank" rel="noopener noreferrer" href="${esc(url)}">${label}</a>`;
const labels = { active: 'In progress', handoff: 'Handoff', open: 'Open', done: 'Done' };
const pages = { overview: 'Overview', activity: 'Activity', members: 'Members' };
let key = sessionStorage.getItem('dreamwork'),
  data,
  events = [],
  filter = 'all',
  timer,
  requestId = 0;
const page = () =>
  Object.hasOwn(pages, location.hash.slice(1)) ? location.hash.slice(1) : 'overview';
const task = (id) => data?.tasks.find((t) => t.id === Number(id));
const badge = (t) => `<span class="badge ${t.state}">${icon(t.state, 14)}${labels[t.state]}</span>`;
const agent = (a) =>
  a.agent ? `<span class="small">${agentFace(a.agent)}${esc(a.agent)}</span>` : '';
function avatar(a, big = false) {
  return `<span class="avatar ${big ? 'big' : ''}" aria-hidden="true">${portrait(a, big)}</span>`;
}
function elapsed(at) {
  const d = new Date(at),
    minutes = Math.floor((Date.now() - d) / 60000);
  const text =
    minutes < 1
      ? 'Just now'
      : minutes < 60
        ? `${minutes}m ago`
        : minutes < 1440
          ? `${Math.floor(minutes / 60)}h ago`
          : d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  return `<time datetime="${esc(at)}" title="${esc(d.toLocaleString())}">${text}</time>`;
}
function toast(text) {
  clearTimeout(timer);
  $('#toast').hidden = false;
  $('#toast').textContent = text;
  timer = setTimeout(() => ($('#toast').hidden = true), 4500);
}

// The server never lists other projects. Each entry is an independent member key.
const projects = new Map(
  JSON.parse(sessionStorage.getItem('dreamwork.projects') || '[]').map((p) => [p.id, p]),
);
function saveSession() {
  const entries = [...projects.values()];
  sessionStorage.setItem('dreamwork.projects', JSON.stringify(entries));
  if (key) sessionStorage.setItem('dreamwork', key);
  else sessionStorage.removeItem('dreamwork');
  window.webkit?.messageHandlers?.membership?.postMessage({ entries, active: key || '' });
}
function projectList() {
  const rows = [...projects.values()]
    .map(
      (
        p,
      ) => `<button class="projectOption ${p.id === data.project.id ? 'current' : ''}" data-action="switch" data-id="${esc(p.id)}">
    <span class="monogram">${esc(p.name.slice(0, 1).toUpperCase())}</span>
    <span><strong>${esc(p.name)}</strong><small>${esc(p.member)} · ${p.owner ? 'Owner' : 'Member'}${p.repository ? ' · ' + esc(p.repository) : ''}</small></span>
    ${icon(p.id === data.project.id ? 'done' : 'arrow', 18)}</button>`,
    )
    .join('');
  show(
    'Switch project',
    `<div class="projectList">${rows}</div>
  <div class="actions">${btn('join', 'Join with key')}${data.me.owner ? btn('createProject', icon('plus') + 'New project', 'primary') : ''}</div>`,
  );
}
async function openProject(candidate) {
  // Check the entire snapshot before dropping a working connection or clearing a draft.
  const oldKey = key;
  const next = await api('status', null, candidate);
  if (next.me.agent) throw new Error('Use a member key, not an agent key.');
  const since = Math.max(0, next.project.cursor - 50);
  const recent = await api('activity?since=' + since + '&limit=50', null, candidate);
  const pictures = next.members.some((m) => m.github)
    ? await api('portraits', null, candidate)
    : {};
  if (oldKey !== key) return;
  stopStream();
  requestId++;
  key = candidate;
  events = [];
  search = '';
  filter = 'all';
  previousPage = '';
  clearTimeout(timer);
  $('#toast').hidden = true;
  modal.close();
  history.replaceState(null, '', '#overview');
  loadSnapshot(next, recent, since, pictures);
}
function addProject(create) {
  const html = create
    ? field('name', 'Project name', '', true) +
      field('repository', 'GitHub owner/repository (optional)') +
      `<p class="muted">You’ll own this project as ${esc(data.me.name)}. Invite teammates separately in Members.</p>`
    : '<label>Member key<input name="key" type="password" placeholder="dw_…" autocomplete="off" required></label><p class="muted">Use the invitation from the project owner on this host.</p>';
  form(
    create ? 'New project' : 'Join project',
    html,
    create ? 'Create project' : 'Join project',
    async (values) => {
      if (!create) return openProject(values.key);
      const result = await api('projects', {
        name: values.name,
        repository: values.repository || null,
      });
      reveal(
        'Save your owner key',
        result.key,
        'Keep a private copy for signing in on another device.',
      );

      const done = $('dialog .actions [data-action=close]');
      done.textContent = 'Open project';
      done.removeAttribute('data-action');
      done.onclick = async () => {
        try {
          await openProject(result.key);
        } catch (error) {
          $('dialog p').textContent = error.message;
        }
      };
      // Keep newly issued access even when the key dialog is dismissed.
      projects.set(result.project_id, {
        id: result.project_id,
        name: values.name,
        member: data.me.name,
        owner: true,
        repository: values.repository,
        key: result.key,
      });
      saveSession();
    },
  );
}

async function api(route, body, credential = key) {
  const r = await fetch('/api/v1/' + route, {
    method: body ? 'POST' : 'GET',
    headers: { Authorization: `Bearer ${credential}`, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const result = await r.json();
  if (!r.ok) {
    if (r.status === 401 && credential === key) signOut();
    throw new Error(result.error);
  }
  return result;
}
function signOut() {
  stopStream();
  projects.clear();
  $('#switcher').innerHTML = '';
  portraits = {};
  search = '';
  previousPage = '';
  requestId++;
  key = data = null;
  events = [];
  filter = 'all';
  saveSession();
  modal.close();
  $('nav').innerHTML = $('#account').innerHTML = '';
  $('#account').append(appearance);
  document.title = 'Dreamwork';
  main.innerHTML = `<section class="login panel"><div class="hero"></div><form id="login">
    <h1>Sign in to Dreamwork</h1><p class="muted">Use the private member key from your project owner.</p>
    <label>Member key<input name="key" type="password" placeholder="dw_…" required autocomplete="current-password"></label>
    <div class="error" role="alert"></div><button class="primary">Open workspace ${icon('arrow')}</button></form></section>`;
  $('#login').onsubmit = async (e) => {
    e.preventDefault();
    key = e.target.elements.key.value.trim();
    try {
      await refresh(true);
    } catch (error) {
      signOut();
      $('.error').textContent = error.message;
    }
  };
}

let portraits = {},
  watch,
  liveState = 'Connecting',
  search = '',
  previousPage = '',
  draftTask;
let lastBuild;
async function checkBuild(session) {
  const response = await fetch('/ready', { signal: session.signal });
  const { build } = await response.json();
  if (watch !== session) return;
  if (lastBuild && build !== lastBuild) {
    // Keep the old page and unsaved edits until the dialog is dismissed.
    if (modal.open) modal.addEventListener('close', () => location.reload(), { once: true });
    else location.reload();
  }
  lastBuild = build;
}
const systemReduced = window.matchMedia('(prefers-reduced-motion: reduce)');
function motionMode() {
  return localStorage.getItem('dreamwork.motion') === 'off' || systemReduced.matches;
}
function applyMotion() {
  document.documentElement.classList.toggle('quiet', motionMode());
}
systemReduced.addEventListener('change', applyMotion);
applyMotion();

function stopStream() {
  watch?.abort();
  watch = null;
  liveState = 'Connecting';
}
function setLive(state) {
  liveState = state;
  const indicator = $('#live');
  if (indicator) {
    indicator.classList.toggle('online', state === 'Live');
    indicator.textContent = state;
  }
}
async function listen() {
  if (watch || !data) return;
  const session = (watch = new AbortController());
  while (watch === session) {
    const connection = new AbortController();
    const cancel = () => connection.abort();
    session.signal.addEventListener('abort', cancel);
    let timeout;
    function heartbeat() {
      clearTimeout(timeout);
      timeout = setTimeout(cancel, 28000);
    }
    try {
      heartbeat();
      const result = await fetch('/api/v1/changes', {
        headers: { Authorization: `Bearer ${key}` },
        signal: connection.signal,
      });
      if (watch !== session) return;
      if (result.status === 401) {
        signOut();
        return;
      }
      if (!result.ok) throw new Error('Stream unavailable');
      await checkBuild(session);
      const reader = result.body.pipeThrough(new TextDecoderStream()).getReader();
      let buffer = '';
      while (watch === session) {
        const { value, done } = await reader.read();
        if (done || watch !== session) break;
        buffer += value;
        const blocks = buffer.split('\n\n');
        buffer = blocks.pop();
        if (!blocks.length) continue;
        heartbeat();
        const cursor = Number(blocks.at(-1).slice(6));
        if (cursor !== data?.project.cursor) await refresh();
        if (watch === session) setLive('Live');
      }
    } catch (error) {
      if (watch !== session) return;
    } finally {
      clearTimeout(timeout);
      session.signal.removeEventListener('abort', cancel);
      cancel();
    }
    if (watch !== session) return;
    setLive('Reconnecting');
    await new Promise((resolve) => setTimeout(resolve, 2000));
  }
}

async function refresh(force = false) {
  if (!key) return;
  const id = ++requestId;
  const next = await api('status');
  if (id !== requestId) return;
  if (next.me.agent) throw new Error('Use your member key here. Agent keys are for MCP.');
  const before = data?.project.cursor;
  if (!force && before === next.project.cursor) return;
  const since = Math.max(0, next.project.cursor - 50);
  const recent = await api('activity?since=' + since + '&limit=50');
  if (id !== requestId) return;
  const changed = recent.events.some((e) => e.cursor > before && e.kind === 'changed_profile');
  if (!before || changed || before < since) {
    const pictures = next.members.some((m) => m.github) ? await api('portraits') : {};
    if (id !== requestId) return;
    portraits = pictures;
  }
  loadSnapshot(next, recent, since, portraits, before);
}
function loadSnapshot(next, recent, since, pictures, before) {
  portraits = pictures;
  data = next;
  events = recent.events
    .reverse()
    .concat(events.filter((e) => e.cursor <= since && events[0]?.cursor >= since));
  const { id, name, repository } = data.project;
  projects.set(id, { id, name, repository, member: data.me.name, owner: data.me.owner, key });
  saveSession();
  render(before);
  if (!watch) listen();
  if (modal.open && draftTask) {
    const latest = task(draftTask.id);
    if (latest?.cursor !== draftTask.cursor) {
      const notice = $('#revision');
      if (notice) {
        notice.hidden = false;
        notice.innerHTML = `This task changed while you were editing. Your draft is still here. ${btn('compare', 'Review changes', 'link', draftTask.id)}`;
      } else if (!modal.querySelector('form')) detail(latest);
    }
  }
  if (modal.open) preview();
}
function render(before) {
  if (!data) return;
  const { project: p, me, members } = data;
  const selected = page();
  const entering = previousPage !== selected;
  previousPage = selected;
  const focused = document.activeElement;
  const activeId = focused?.id;
  const start = focused?.selectionStart;
  const anchor = main.querySelector('.board');
  const position = anchor?.getBoundingClientRect().top;
  document.title = p.name + ' · Dreamwork';
  $('#switcher').innerHTML =
    `<button class="switchProject" data-action="projects" aria-label="Switch project, ${esc(p.name)}"><span>${esc(p.name)}</span>${icon('down', 16)}</button>`;
  $('nav').innerHTML = Object.entries(pages)
    .map(
      ([k, v]) =>
        `<a href="#${k}" ${selected === k ? 'class="on" aria-current="page"' : ''}>${icon(k, 17)}${v}</a>`,
    )
    .join('');
  $('#account').innerHTML =
    btn('connect', icon('agent', 18) + 'Connect agent') +
    `<button class="bare" data-action="profile" aria-label="Account for ${esc(me.name)}">${avatar(me, true)}</button>`;
  $('#account').prepend(appearance);
  $('#account [data-action=connect]').setAttribute('aria-label', 'Connect agent');
  const repo = p.repository
    ? link(
        'https://github.com/' + p.repository,
        icon('github', 18) + esc(p.repository) + icon('out', 14),
      )
    : me.owner
      ? btn('repo', icon('github') + 'Link repository', 'bare')
      : '';
  const summary = [
    ['active', 'in progress'],
    ['handoff', 'to pick up'],
    ['open', 'open'],
  ]
    .map(
      ([state, label]) =>
        `<button class="bare metric" data-action="filter" data-id="${state}"><i class="${state}"></i>${data.tasks.filter((t) => t.state === state).length} ${label}</button>`,
    )
    .join('');
  const hero = `<section class="hero"><div class="row"><h1>${esc(p.name)}</h1><span class="row private">${icon('lock', 13)} Private</span></div>
    <div class="meta">${repo}<a href="#members">${icon('members', 17)} ${members.length} member${members.length === 1 ? '' : 's'}</a></div>
    ${selected === 'overview' ? `<div class="stats">${summary}</div>` : ''}</section>`;

  if (!entering && selected === 'overview' && anchor) {
    // Keep the search field, pinned controls and unmodified task drawings mounted.
    if (main.querySelector('.hero').dataset.version !== JSON.stringify(presentation())) {
      main.querySelector('.hero').outerHTML = hero;
    }
    updateBoard(before);
    $('.rail').innerHTML = timeline();
  } else {
    main.innerHTML =
      hero + (selected === 'overview' ? overview() : selected === 'members' ? people() : archive());
    if (entering) window.scrollTo(0, 0);
    if ($('#search')) {
      $('#search').oninput = (e) => {
        search = e.target.value;
        updateBoard();
      };
      $('#filter').onchange = (e) => selectFilter(e.target.value);
    }
  }
  function presentation() {
    return [p.name, p.repository, members.length, summary];
  }
  main.querySelector('.hero').dataset.version = JSON.stringify(presentation());
  if (before) {
    document
      .querySelectorAll('.feed li')
      .forEach((el) => el.classList.toggle('arrive', Number(el.dataset.cursor) > before));
  }
  if (activeId && document.getElementById(activeId) && !modal.open && !entering) {
    const target = document.getElementById(activeId);
    if (target !== focused) {
      target.focus({ preventScroll: true });
      if (start != null) target.setSelectionRange(start, start);
    }
  }
  if (!entering && position < 0 && anchor?.isConnected && before) {
    const shift = anchor.getBoundingClientRect().top - position;
    if (shift) window.scrollBy(0, shift);
  }
}
function visibleTasks() {
  const q = search.trim().toLowerCase();
  const order = ['active', 'handoff', 'open', 'done'];
  return data.tasks
    .filter((t) => {
      if (
        filter === 'mine'
          ? t.assignee?.id !== data.me.id || t.state !== 'active'
          : filter !== 'all' && t.state !== filter
      )
        return false;
      return (
        !q ||
        [
          t.title,
          t.summary,
          t.branch,
          t.commit,
          t.assignee?.name,
          t.assignee?.agent,
          `#${t.id}`,
          ...t.paths,
        ].some((value) => value?.toLowerCase().includes(q))
      );
    })
    .sort((a, b) => order.indexOf(a.state) - order.indexOf(b.state) || b.cursor - a.cursor);
}
function selectFilter(value) {
  filter = value;
  search = '';
  $('#search').value = '';
  $('#filter').value = value;
  updateBoard();
  if ($('.board').getBoundingClientRect().top < 0)
    $('.board').scrollIntoView({ block: 'start', behavior: motionMode() ? 'instant' : 'smooth' });
}
function none() {
  return !data.tasks.length
    ? `<div class="panel empty">Create a task to start coordinating work.</div>`
    : `<div class="panel empty">No matching tasks. ${btn('filter', 'Clear filters', 'link', 'all')}</div>`;
}
function updateBoard(before) {
  const items = visibleTasks();
  $('#total').textContent = items.length;
  const list = $('#cards');
  const existing = new Map(
    [...list.querySelectorAll('article')].map((el) => [el.dataset.task, el]),
  );
  const positions = new Map([...existing].map(([id, el]) => [id, el.getBoundingClientRect().top]));
  if (!items.length) {
    list.innerHTML = none();
    return;
  }
  list.querySelector('.empty')?.remove();
  for (const [id, el] of existing) if (!items.some((t) => String(t.id) === id)) el.remove();
  items.forEach((t, i) => {
    let el = existing.get(String(t.id));
    const version = JSON.stringify([t.cursor, warning(t), data.members.map((m) => m.github)]);
    if (!el || version !== el.dataset.version) {
      const tpl = document.createElement('template');
      tpl.innerHTML = card(t);
      const replacement = tpl.content.firstElementChild;
      if (el) el.replaceWith(replacement);
      el = replacement;
      if (before && t.cursor > before) el.classList.add('fresh');
    }
    if (list.children[i] !== el) list.insertBefore(el, list.children[i] || null);
  });
  if (!motionMode())
    for (const el of list.children) {
      const delta = positions.get(el.dataset.task) - el.getBoundingClientRect().top;
      if (delta)
        el.animate([{ transform: `translateY(${delta}px)` }, { transform: 'translateY(0)' }], {
          duration: 380,
          easing: 'cubic-bezier(.2,.75,.2,1)',
        });
    }
}
function timeline() {
  return `<div class="row between"><h2>Activity</h2><span id="live" class="${liveState === 'Live' ? 'online' : ''}" role="status" title="Connection to project updates">${liveState}</span></div>${feed(events.slice(0, 5))}<a class="link view" href="#activity">View all activity ${icon('arrow')}</a>`;
}
function overview() {
  const items = visibleTasks();
  return `<div class="grid"><section class="board">
    <div class="row toolbar"><h2 class="row">Tasks <span id="total" class="count">${items.length}</span></h2>
    <div class="row controls"><label class="searchbox">${icon('search', 16)}<input type="search" aria-label="Search tasks" id="search" value="${esc(search)}" placeholder="Search tasks"></label>
    <select id="filter" aria-label="Filter tasks">${Object.entries({
      all: 'All tasks',
      mine: 'My work',
      ...labels,
    })
      .map(([k, v]) => `<option value="${k}" ${filter === k ? 'selected' : ''}>${v}</option>`)
      .join('')}</select>
    ${btn('new', icon('plus', 17) + 'New task', 'primary')}</div></div>
    <div id="cards">${items.map(card).join('') || none()}</div></section>
    <aside class="panel rail">${timeline()}</aside></div>`;
}

function warning(t) {
  return data.warnings
    .filter((w) => w.task_ids.includes(t.id))
    .map((w) => {
      const other = task(w.task_ids.find((id) => id !== t.id));
      return `<div class="warn">${icon('warn')}<span>Overlaps with #${other.id} · ${esc(other.assignee.name)} — ${esc(w.paths.join(', '))}</span></div>`;
    })
    .join('');
}
function files(t, limit = 40) {
  if (!t.paths?.length) return '';
  return `<div class="chips">${t.paths
    .slice(0, limit)
    .map((f) => `<span class="chip">${icon('file', 13)}${esc(f)}</span>`)
    .join(
      '',
    )}${t.paths.length > limit ? `<span class="chip">+${t.paths.length - limit}</span>` : ''}</div>`;
}

function card(t) {
  const a = t.assignee || (t.state === 'handoff' ? t.updated_by : null);
  const person = a
    ? `<div class="person">${avatar(a)}${t.state === 'handoff' ? 'From ' : ''}${esc(a.name)}${agent(a)}</div>`
    : '<span class="small">Unassigned</span>';
  const action = !t.assignee
    ? btn('claim', t.state === 'handoff' ? 'Pick up' : 'Claim task', 'compact', t.id)
    : '';
  const version = JSON.stringify([t.cursor, warning(t), data.members.map((m) => m.github)]);
  return `<article class="task ${t.state === 'active' || t.state === 'handoff' ? 'occupied' : ''}" data-task="${t.id}" data-version="${esc(version)}">
    <div class="row between"><div class="row">${badge(t)}<span class="muted">#${t.id}</span></div>${elapsed(t.updated_at)}</div>
    <div class="copy"><h3>${btn('detail', esc(t.title), 'bare', t.id)}</h3>
    ${t.summary ? `<p>${esc(t.summary)}</p>` : ''}
    ${files(t, 3)}${warning(t)}
    <div class="foot row">${person}<div class="small">${t.branch ? icon('branch', 15) + esc(t.branch) : ''}
    ${t.draft_pr ? link(t.draft_pr, icon('pr', 15) + ' Draft #' + t.draft_pr.split('/').filter(Boolean).pop()) : ''}${action}</div></div></div>${crew(t)}</article>`;
}

function details(t) {
  const commit =
    t.commit && data.project.repository
      ? link('https://github.com/' + data.project.repository + '/commit/' + t.commit, esc(t.commit))
      : esc(t.commit);
  const fields = [
    ['Branch', esc(t.branch)],
    ['Commit', commit],
    ['Draft PR', t.draft_pr && link(t.draft_pr, esc(t.draft_pr))],
    ['Tests', esc(t.tests)],
    ['Remaining work', esc(t.remaining)],
  ];
  return `<dl>${fields
    .filter(([, v]) => v)
    .map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`)
    .join('')}</dl>`;
}
function feed(list, full = false) {
  const verbs = {
    changed_profile: 'updated their profile',
    created: 'created',
    claimed: 'claimed',
    handed_off: 'handed off',
    checkpoint: 'posted a checkpoint on',
    completed: 'completed',
    created_project: 'created project',
    invited: 'invited',
    issued_agent_key: 'issued an agent key for',
    linked_repository: 'updated the repository link',
  };
  return `<ol class="feed">${list
    .map(
      (e) => `<li data-cursor="${e.cursor}">${avatar(e.actor)}<div>
    <div class="by"><strong>${esc(e.actor.name)}</strong>${agent(e.actor)}</div>
    <p>${verbs[e.kind]} ${e.task_id ? btn('detail', esc(e.title), 'bare', e.task_id) : esc(e.name || e.repository)}</p>
    ${full && e.posted ? `<div class="detail">${esc(e.posted.summary)}</div>${files(e.posted)}${details(e.posted)}` : ''}
    ${elapsed(e.at)}</div></li>`,
    )
    .join('')}</ol>`;
}
function archive() {
  return `<section class="panel archive"><h2>Activity</h2>${feed(events, true)}${events.at(-1)?.cursor > 1 ? btn('older', 'Load earlier activity') : ''}</section>`;
}
function people() {
  return `<section class="panel archive"><div class="row toolbar"><h2>Members</h2>${data.me.owner ? btn('invite', icon('plus') + 'Invite member', 'primary') : ''}</div>
    ${data.members.map((m) => `<div class="member row between"><div class="person">${avatar(m, true)}${esc(m.name)} ${m.id === data.me.id ? '(you)' : ''} ${m.github ? link('https://github.com/' + m.github, '@' + esc(m.github) + icon('out', 14)) : ''}${m.id === data.me.id ? btn('profile', 'Edit profile', 'link') : ''}</div><span class="tag">${m.owner ? 'Owner' : 'Member'}</span></div>`).join('')}
    ${data.me.owner ? btn('repo', icon('github') + 'Repository settings') : ''}</section>`;
}

function show(title, content) {
  draftTask = null;
  modal.scrollTop = 0;
  modal.innerHTML = `<div class="row toolbar"><h2 id="modalTitle">${esc(title)}</h2><button type="button" data-action="close" class="bare" aria-label="Close">${icon('close', 21)}</button></div>${content}`;
  if (!modal.open) modal.showModal();
}
function form(title, content, label, submit) {
  show(
    title,
    `<form>${content}<div class="error" role="alert"></div><div class="actions">${btn('close', 'Cancel')}<button class="primary" type="submit">${label}</button></div></form>`,
  );
  $('dialog form').onsubmit = async (e) => {
    e.preventDefault();
    const button = $('dialog [type=submit]');
    button.disabled = true;
    const values = Object.fromEntries([...new FormData(e.target)].map(([k, v]) => [k, v.trim()]));
    try {
      await submit(values);
    } catch (err) {
      if ($('dialog .error')) $('dialog .error').textContent = err.message;
      else toast(err.message);
    } finally {
      button.disabled = false;
    }
  };
}
function field(name, label, value = '', required = false, area = false, placeholder = '') {
  const attrs = `name="${name}" placeholder="${esc(placeholder)}" ${required ? 'required' : ''}`;
  return `<label>${label}${area ? `<textarea ${attrs}>${esc(value)}</textarea>` : `<input ${attrs} value="${esc(value)}">`}</label>`;
}
function reveal(title, key, help) {
  show(
    title,
    `<p>${help}</p><p class="muted">Copy this key now. You won’t be able to view it again here.</p><code id="secret">${esc(key)}</code><div class="actions">${btn('close', 'Done')}${btn('copy', 'Copy key', 'primary')}</div>`,
  );
}
function credentials(invite) {
  const info = invite
    ? 'A member key gives access to this project. Share it privately with the person you invite.'
    : `Use Streamable HTTP with a bearer token.<code>${esc(location.origin)}/mcp</code>Posts will be attributed to ${esc(data.me.name)} and this agent. Reusing a name replaces its previous key.`;
  form(
    invite ? 'Invite member' : 'Connect agent',
    `<p>${info}</p>` +
      field(
        'name',
        invite ? 'Member name' : 'Agent name',
        '',
        true,
        false,
        invite ? 'Member’s display name' : 'e.g. Codex',
      ),
    invite ? 'Create invitation' : 'Create agent key',
    async (values) => {
      const result = await api(invite ? 'members' : 'agents', values);
      reveal(
        invite ? 'Member key for ' + values.name : 'Agent key for ' + values.name,
        result.key,
        invite
          ? 'Send the member this key and your local connection instructions.'
          : `Use this key as the bearer token at ${esc(location.origin)}/mcp.`,
      );
      await refresh(true);
    },
  );
}
function detail(t) {
  const mine = t.assignee?.id === data.me.id && t.state === 'active';
  const actions = mine
    ? btn('complete', 'Complete', '', t.id) +
      btn('handoff', 'Hand off', '', t.id) +
      btn('checkpoint', 'Post checkpoint', 'primary', t.id)
    : !t.assignee
      ? btn('claim', t.state === 'handoff' ? 'Pick up handoff' : 'Claim task', 'primary', t.id)
      : '';
  show(
    `#${t.id} · ${t.title}`,
    `${badge(t)}<p class="small">${t.state === 'active' ? 'Assigned to' : 'Last updated by'} ${esc(t.updated_by.name)} ${agent(t.assignee || t.updated_by)} ${elapsed(t.updated_at)}</p>
    <p>${esc(t.summary)}</p>${files(t)}${warning(t)}${details(t)}<div class="actions">${actions}</div>`,
  );
  draftTask = t;
}
function edit(action, t) {
  const creating = action === 'new',
    claiming = action === 'claim',
    updating = !creating && !claiming;
  const [title, route] = {
    new: ['New task', 'tasks'],
    claim: ['Claim task', 'claims'],
    checkpoint: ['Post checkpoint', 'checkpoints'],
    handoff: ['Hand off task', 'handoffs'],
    complete: ['Complete task', 'completions'],
  }[action];
  const intro = creating
    ? field('title', 'Task title', '', true)
    : `<strong>${esc(t.title)}</strong>`;
  const context = claiming
    ? `<p>${esc(t.summary)}</p>${details(t)}`
    : field('summary', creating ? 'Description' : 'Summary', '', updating, true);
  const partner =
    claiming && data.me.agents?.length
      ? `<label>Work with<select name="partner"><option value="">Just me</option>${data.me.agents.map((name) => `<option>${esc(name)}</option>`).join('')}</select></label><p class="muted">Shows your planned pairing. This won’t start an agent.</p>`
      : '';
  const plan =
    field(
      'paths',
      'Planned files or folders · one per line',
      t?.paths.join('\n'),
      false,
      true,
      'Sources/Network/Socket.swift',
    ) +
    '<div id="preview" role="status"></div>' +
    field('branch', 'Branch', t?.branch) +
    field(
      'draft_pr',
      'Draft PR link',
      t?.draft_pr,
      false,
      false,
      'https://github.com/owner/repository/pull/42',
    );
  const extra = updating
    ? field('commit', 'Commit SHA', t.commit) +
      field('tests', 'Test results', t.tests, false, true) +
      field('remaining', 'Remaining work', t.remaining, false, true)
    : '';
  const note =
    action === 'handoff'
      ? 'This releases your claim so another member can pick it up.'
      : 'Only share details intended for all project members.';
  form(
    title,
    intro +
      '<div id="revision" role="status" hidden></div>' +
      context +
      partner +
      plan +
      extra +
      `<p class="muted">${note}</p>`,
    creating ? 'Create task' : title,
    async (values) => {
      values.paths = values.paths
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean);
      if (t) {
        t = draftTask;
        values.task_id = t.id;
        values.expected_cursor = t.cursor;
      }
      for (const name of Object.keys(values)) {
        if (values[name] === '' && t?.[name]) values[name] = null;
        else if (
          values[name] === '' ||
          (t && name !== 'summary' && JSON.stringify(values[name]) === JSON.stringify(t[name]))
        )
          delete values[name];
      }
      const result = await api(route, values);
      modal.close();
      await refresh(true);
      selectFilterAfterWrite(result.task);
      if (result.warnings.length) detail(result.task);
      else
        toast(
          {
            new: 'Task created',
            claim: 'Task claimed',
            checkpoint: 'Checkpoint posted',
            handoff: 'Ready for pickup',
            complete: 'Task completed',
          }[action],
        );
    },
  );
  draftTask = t;
  $('dialog textarea[name=paths]').oninput = preview;
  preview();
}
function selectFilterAfterWrite(updated) {
  if (!$('#filter') || visibleTasks().some((t) => t.id === updated.id)) return;
  if (filter !== 'all' || search) selectFilter('all');
}
document.addEventListener('click', async (e) => {
  if (e.target.closest('a')) return;
  const button = e.target.closest('[data-action]'),
    card = e.target.closest('[data-task]');
  if (!button && !card) return;
  const action = button?.dataset.action || 'detail',
    t = task(button?.dataset.id || card?.dataset.task);
  try {
    switch (action) {
      case 'close':
        return modal.close();
      case 'projects':
        return projectList();
      case 'switch': {
        const project = projects.get(button.dataset.id);
        if (project?.id === data.project.id) return modal.close();
        try {
          await openProject(project.key);
        } catch (e) {
          modal.close();
          toast(e.message);
        }
        return;
      }
      case 'join':
        return addProject(false);
      case 'createProject':
        return addProject(true);
      case 'signout':
        return signOut();
      case 'profile':
        return profile();
      case 'filter':
        return selectFilter(button.dataset.id);
      case 'compare':
        return compare(t);
      case 'detail':
        return detail(t);
      case 'invite':
      case 'connect':
        return credentials(action === 'invite');
      case 'copy':
        await navigator.clipboard.writeText($('#secret').textContent);
        button.textContent = 'Copied';
        return;
      case 'repo':
        return form(
          'GitHub repository',
          field(
            'repository',
            'Owner/repository',
            data.project.repository,
            false,
            false,
            'example/SwiftBot',
          ) +
            '<p class="muted">Leave blank to unlink. Dreamwork only stores the link and never reads repository content.</p>',
          'Save link',
          async (values) => {
            await api('repository', { repository: values.repository || null });
            modal.close();
            await refresh(true);
          },
        );
      case 'older': {
        const previous = data.project.id;
        const since = Math.max(0, events.at(-1).cursor - 51);
        const earlier = await api('activity?since=' + since + '&limit=50');
        if (previous !== data?.project.id) return;
        events.push(...earlier.events.reverse().filter((e) => e.cursor < events.at(-1).cursor));
        return render();
      }
      default:
        return edit(action, t);
    }
  } catch (error) {
    toast(error.message);
  }
});
main.addEventListener('animationend', (e) => {
  if (e.animationName === 'flash') e.target.classList.remove('fresh');
});
window.addEventListener('hashchange', () => {
  modal.close();
  render();
});
setInterval(
  () =>
    document.querySelectorAll('time').forEach((el) => {
      el.outerHTML = elapsed(el.dateTime);
    }),
  60000,
);

function profile() {
  const me = data.members.find((m) => m.id === data.me.id);
  form(
    'Your profile',
    `<div class="member row">${avatar(me, true)}<strong>${esc(me.name)}</strong><span class="tag">${me.owner ? 'Owner' : 'Member'}</span></div>
  ${field('github', 'Public GitHub username', me.github || '', false, false, 'Optional')}
  <p class="muted">Save to import your public avatar from GitHub. Your team will see your username and photo. This doesn’t verify ownership. Clear the field to return to your illustrated avatar.</p>
  <label><input id="motion" type="checkbox" ${motionMode() ? '' : 'checked'} ${systemReduced.matches ? 'disabled' : ''}> Animate this workspace</label>
  <p class="muted">${systemReduced.matches ? 'Reduced motion is enabled on this device.' : 'Builders illustrate assigned work. Only posts and task changes are tracked.'}</p>
  ${btn('signout', 'Sign out of all projects', 'link')}`,
    'Save profile',
    async (values) => {
      const github = values.github.replace(/^@/, '') || null;
      if (github !== me.github) await api('profile', { github });
      if (!systemReduced.matches)
        localStorage.setItem('dreamwork.motion', $('#motion').checked ? 'on' : 'off');
      applyMotion();
      modal.close();
      await refresh(true);
      toast('Profile saved');
    },
  );
}
function preview() {
  const area = $('dialog textarea[name=paths]'),
    target = $('#preview');
  if (!area || !target) return;
  const clean = (path) =>
    path
      .trim()
      .normalize('NFC')
      .toLowerCase()
      .replaceAll('\\', '/')
      .split('/')
      .filter((p) => p && p !== '.')
      .join('/') + '/';
  const plans = area.value
    .split('\n')
    .filter((p) => p.trim())
    .map(clean);
  const warnings = [];
  for (const t of data.tasks) {
    if (t.id === draftTask?.id || t.state !== 'active') continue;
    const conflicts = t.paths.filter((p) =>
      plans.some((q) => q.startsWith(clean(p)) || clean(p).startsWith(q)),
    );
    if (conflicts.length)
      warnings.push(
        `<div class="warn">${icon('warn')}<span>${esc(t.assignee.name)} is working on ${esc(conflicts.join(', '))} in #${t.id}. Coordinate before editing.</span></div>`,
      );
  }
  target.innerHTML = warnings.join('');
}
function compare(t) {
  const notice = $('#revision');
  notice.innerHTML = `<strong>Latest from ${esc(t.updated_by.name)}</strong> · ${labels[t.state]}<p>${esc(t.summary)}</p>${files(t)}${details(t)}`;
  const canContinue = t.state === draftTask.state && t.assignee?.id === draftTask.assignee?.id;
  if (canContinue) {
    // Carry forward the latest values for inputs the author has not touched.
    for (const input of modal.querySelectorAll('input[name],textarea[name]')) {
      const field = input.name;
      if (field === 'summary' || input.value !== input.defaultValue) continue;
      const value = field === 'paths' ? t.paths.join('\n') : t[field] || '';
      input.value = input.defaultValue = value;
    }
    draftTask = t;
    notice.insertAdjacentHTML(
      'beforeend',
      '<p>Unchanged fields now reflect this update. Check your draft before submitting.</p>',
    );
    preview();
  } else {
    notice.insertAdjacentHTML(
      'beforeend',
      '<p>The claim has changed. Copy anything you need before closing.</p>',
    );
    $('dialog [type=submit]').disabled = true;
  }
}

async function resume() {
  try {
    await refresh(true);
  } catch (error) {
    if (!key) {
      $('.error').textContent = error.message;
      return;
    }
    // A temporary network failure must not erase the saved invitations.
    main.innerHTML = `<section class="login panel"><div class="hero"></div><div>
      <h1>Reconnecting to Dreamwork</h1><p class="muted">${esc(error.message)}</p>
      ${btn('signout', 'Sign out of all projects', 'link')}</div></section>`;
    const current = key;
    setTimeout(() => {
      if (key === current && !data) resume();
    }, 3000);
  }
}
if (key) resume();
else signOut();
