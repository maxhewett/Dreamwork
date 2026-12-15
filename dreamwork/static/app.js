const $ = (selector) => document.querySelector(selector);
const main = $('main'),
  modal = $('dialog');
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
const appearance = document.createElement('button');
appearance.id = 'appearance';
const systemDark = matchMedia('(prefers-color-scheme: dark)');
function applyAppearance() {
  document.documentElement.classList.toggle(
    'dark',
    appearance.value === 'Dark' || (appearance.value === 'System' && systemDark.matches),
  );
}
choice(
  appearance,
  'Appearance',
  { System: 'System', Light: 'Light', Dark: 'Dark' },
  localStorage.getItem('dreamwork.appearance') || 'System',
  () => {
    localStorage.setItem('dreamwork.appearance', appearance.value);
    applyAppearance();
  },
);
systemDark.addEventListener('change', applyAppearance);
applyAppearance();
const btn = (action, label, cls = '', id = '') =>
  `<button type="button" data-action="${action}" data-id="${id}" class="${cls}">${label}</button>`;
const link = (url, label) =>
  `<a target="_blank" rel="noopener noreferrer" href="${esc(url)}">${label}</a>`;
const labels = { active: 'In progress', handoff: 'Handoff', open: 'Open', done: 'Done' };
const pages = { overview: 'Overview', activity: 'Activity', members: 'Members' };
let key = sessionStorage.getItem('dreamwork') || localStorage.getItem('dreamwork.paired'),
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

let activeProject = sessionStorage.getItem('dreamwork.current') || null;
const projects = new Map(
  JSON.parse(sessionStorage.getItem('dreamwork.projects') || '[]').map((p) => [p.id, p]),
);
let inbox = [];
function saveSession() {
  const entries = [...projects.values()];
  sessionStorage.setItem('dreamwork.projects', JSON.stringify(entries));
  if (key) {
    sessionStorage.setItem('dreamwork', key);
    sessionStorage.setItem('dreamwork.current', activeProject);
  } else {
    sessionStorage.removeItem('dreamwork');
    sessionStorage.removeItem('dreamwork.current');
    localStorage.removeItem('dreamwork.paired');
  }
  window.webkit?.messageHandlers?.membership?.postMessage({
    entries,
    active: key || '',
    current: activeProject || '',
  });
}
function renderInbox() {
  const panel = $('#requests');
  const inline = $('#agentRequests');
  const first = inbox[0];
  panel.hidden = !first;
  if (!first) {
    panel.innerHTML = '';
    if (inline) inline.innerHTML = '';
    return;
  }
  const message = first.target
    ? 'wants to act as your agent on all team projects. Approving replaces any team agent with this name.'
    : first.existing
      ? 'wants another device to sign in as this existing member, including access to their claims and all team projects.'
      : 'wants to join all current and future team projects.';
  const html = `<section class="request panel"><div class="row"><img src="/mark.svg" width="26" height="26" alt=""><strong>${first.target ? 'Agent pairing' : 'Join request'}${inbox.length > 1 ? ' · ' + inbox.length + ' waiting' : ''}</strong></div>
    <p><strong>${esc(first.name)}</strong> ${message}</p>
    <p class="muted">Verify this code with the requester before approving.</p>
    <div class="row between"><strong class="match">${esc(first.code)}</strong><div class="row">${btn('deny', 'Deny', '', first.code)}${btn('allow', first.existing ? 'Link device' : 'Allow', 'primary', first.code)}</div></div></section>`;
  panel.innerHTML = html;
  if (inline) inline.innerHTML = html;
}
let teamQuery = 0;
async function syncTeam() {
  if (!data?.me.person) return;
  const token = key,
    query = ++teamQuery;
  const result = await api('workspace');
  if (key !== token || query !== teamQuery || !data?.me.person) return;
  let changed = false;
  for (const p of result.projects) {
    const entry = { ...p, member: data.me.name, team: true, key };
    if (JSON.stringify(entry) !== JSON.stringify(projects.get(p.id))) {
      projects.set(p.id, entry);
      changed = true;
    }
  }
  if (changed) {
    saveSession();
    if ($('.projectList')) projectList();
  }
  if (JSON.stringify(inbox) !== JSON.stringify(result.requests)) {
    inbox = result.requests;
    renderInbox();
  }
}
function pollTeam() {
  syncTeam().catch(() => {});
}
setInterval(pollTeam, 4000);
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) pollTeam();
});

function projectList() {
  const rows = [...projects.values()]
    .map(
      (
        p,
      ) => `<button class="projectOption ${p.id === data.project.id ? 'current' : ''}" data-action="switch" data-id="${esc(p.id)}">
    <span class="monogram">${esc(p.name.slice(0, 1).toUpperCase())}</span>
    <span><strong>${esc(p.name)}</strong><small>${p.team ? 'Team' : 'Private'} · ${esc(p.member)}${p.repository ? ' · ' + esc(p.repository) : ''}</small></span>
    ${icon(p.id === data.project.id ? 'done' : 'arrow', 18)}</button>`,
    )
    .join('');
  show(
    'Switch project',
    `<div class="projectList">${rows}</div>
  <div class="actions">${btn('join', 'Join with key', 'link')}${data.me.person || data.me.owner ? btn('createProject', icon('plus') + 'New project', 'primary') : ''}</div>`,
  );
}
async function openProject(candidate, selector = null) {
  const oldKey = key,
    previous = activeProject;
  const next = await api('status', null, candidate, selector);
  if (next.me.agent) throw new Error('Use a member key, not an agent key.');
  const since = Math.max(0, next.project.cursor - 50);
  const recent = await api('activity?since=' + since + '&limit=50', null, candidate, selector);
  const pictures = next.members.some((m) => m.github)
    ? await api('portraits', null, candidate, selector)
    : {};
  if (oldKey !== key || previous !== activeProject) return;
  stopStream();
  requestId++;
  teamQuery++;
  inbox = [];
  renderInbox();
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
function sharedProject() {
  form(
    'New team project',
    field('repository', 'GitHub repository', '', false, false, 'owner/repo or GitHub URL') +
      field('name', 'Project name', '', true) +
      '<p class="muted">Everyone on your team and their paired agents will have access. You can leave the repository blank.</p>',
    'Create project',
    async (values) => {
      const repository = values.repository
        .replace(/^https:\/\/github\.com\//i, '')
        .replace(/\/$/, '')
        .replace(/\.git$/, '');
      const { project_id } = await api('shared-projects', {
        name: values.name,
        repository: repository || null,
      });
      await openProject(key, project_id);
    },
  );
  const name = $('dialog [name=name]');
  let proposed = '';
  $('dialog [name=repository]').oninput = (e) => {
    if (name.value && name.value !== proposed) return;
    proposed = e.target.value
      .trim()
      .replace(/\/$/, '')
      .split('/')
      .at(-1)
      .replace(/\.git$/, '');
    name.value = proposed;
  };
}
function addProject(create) {
  if (create && data.me.person) return sharedProject();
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

function auth(credential, selector) {
  return {
    ...(credential ? { Authorization: 'Bearer ' + credential } : {}),
    ...(selector ? { 'X-Dreamwork-Project': selector } : {}),
  };
}
async function api(route, body, credential = key, selector = activeProject) {
  const r = await fetch('/api/v1/' + route, {
    method: body ? 'POST' : 'GET',
    headers: { ...auth(credential, selector), 'Content-Type': 'application/json' },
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
  activeProject = null;
  teamQuery++;
  inbox = [];
  renderInbox();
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
  loginForm();
}
function loginForm(legacy = false, notice = '') {
  main.innerHTML = `<section class="login panel"><div class="hero"></div><form id="login">
    <h1>${legacy ? 'Sign in with a key' : 'Join your team'}</h1>
    <p class="muted">${legacy ? 'Use your existing private invitation.' : 'Enter your name and confirm the matching code with your host. You’ll get access to the team’s shared projects.'}</p>
    ${legacy ? '<label>Member key<input name="key" type="password" placeholder="dw_…" required autocomplete="current-password"></label>' : field('name', 'Your name', '', true)}
    ${!window.webkit?.messageHandlers?.membership ? '<label><input id="remember" type="checkbox"> Remember this browser</label>' : ''}
    <div class="error" role="alert">${esc(notice)}</div><button class="primary">${legacy ? 'Open workspace' : 'Request access'} ${icon('arrow')}</button>
    <button type="button" id="loginMode" class="link">${legacy ? 'Request team access' : 'I have a member key'}</button></form></section>`;
  $('#loginMode').onclick = () => loginForm(!legacy);
  const form = $('#login');
  form.onsubmit = async (e) => {
    e.preventDefault();
    const remember = $('#remember')?.checked;
    const value = form.elements[legacy ? 'key' : 'name'].value.trim();
    form.querySelector('.primary').disabled = true;
    try {
      let token = value;
      if (!legacy) {
        const pair = await api('pair', { name: value }, null, null);
        if (!form.isConnected) return;
        form.innerHTML = `<h1>Waiting for approval</h1><p class="muted">Tell the host your name and compare this code. It expires in five minutes.</p><strong class="pairCode">${esc(pair.code)}</strong><p role="status" id="pairStatus">Waiting for the host…</p>`;
        token = pair.key;
        while (form.isConnected) {
          await new Promise((resolve) => setTimeout(resolve, 1800));
          if (!form.isConnected) return;
          let response;
          try {
            response = await api('pair', null, token, null);
          } catch (error) {
            if (Date.now() < pair.expires * 1000) continue;
            throw error;
          }
          if (response.state === 'approved') break;
          if (response.state !== 'pending')
            throw new Error(
              response.state === 'denied'
                ? 'Your request was declined.'
                : 'Request expired. Please try again.',
            );
        }
      }
      if (!form.isConnected) return;
      await openProject(token);
      if (remember) localStorage.setItem('dreamwork.paired', token);
    } catch (error) {
      if (form.isConnected) loginForm(legacy, error.message);
    }
  };
}
async function setupAgent() {
  const { instance } = await (await fetch('/ready')).json();
  const host =
    location.protocol === 'https:'
      ? '--host ' + location.hostname
      : '--port ' + (location.port || 80);
  const args =
    host + ' --instance ' + instance + ' --member ' + data.me.person + ' --name AGENT_NAME';
  const prompt = `Use Dreamwork for all my shared projects. Find the dreamwork-service executable in Dreamwork.app/Contents/MacOS (or use python -m dreamwork in a Dreamwork checkout). Replace AGENT_NAME with your short name. Run the helper with:
pair-agent ${args}
Show me its pairing code so I can approve you in Dreamwork. Then register a user-wide stdio MCP server named dreamwork using the same helper with:
agent ${args}
For Codex use codex mcp add dreamwork -- <helper> agent ... with those arguments. Never print or copy saved credentials. Verify project_status(). For future work, match the GitHub remote to a listed repository, pass that project ID to each call, read status and claim before edits. Ask if ambiguous. Only post approved progress and handoffs.`;
  show(
    'Connect your agent',
    `<p>Copy this message to your AI once. Approve the matching code here to connect it to all current and future team projects.</p>
  <div id="agentRequests"></div><details><summary>Preview setup message</summary><code id="secret">${esc(prompt)}</code></details>
  <div class="actions">${btn('singleAgent', 'Only this project', 'link')}${btn('copy', icon('agent') + 'Copy setup message', 'primary')}</div>`,
  );
  renderInbox();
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
        headers: auth(key, activeProject),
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
  activeProject = id;
  projects.set(id, {
    id,
    name,
    repository,
    member: data.me.name,
    owner: data.me.owner,
    team: !!data.me.person,
    key,
  });
  pollTeam();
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
  const hero = `<section class="hero"><div class="row"><h1>${esc(p.name)}</h1><span class="row private">${icon('lock', 13)} ${me.person ? 'Team' : 'Private'}</span></div>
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
      choice(
        $('#filter'),
        'Filter tasks',
        { all: 'All tasks', mine: 'My work', ...labels },
        filter,
        selectFilter,
      );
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
  if ($('#filter').value !== value)
    choice(
      $('#filter'),
      'Filter tasks',
      { all: 'All tasks', mine: 'My work', ...labels },
      value,
      selectFilter,
    );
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
const macIcon =
  '<svg viewBox="0 0 36 36" width="36" height="36" aria-hidden="true"><rect x="2" y="7" width="32" height="22" rx="7" fill="currentColor" opacity=".13"/><rect x="2" y="7" width="32" height="22" rx="7" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M3 20h30M9 24.5h5" fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="1.7"/><circle cx="27" cy="24.5" r="1.7" fill="#23b983"/></svg>';
function machines() {
  const rows = (data.macs || [])
    .map((m) => {
      const free = m.state === 'free';
      const canSend = free && m.sender === data.me.id;
      const person = data.members.find((u) => u.id === m.sender);
      return `<div class="machineRow">${macIcon}<div><strong>${esc(m.label)}</strong>
      <small>${esc(m.name)} · Codex</small></div><span class="availability ${free ? 'free' : ''}">${free ? 'Free' : 'Busy'}</span></div>
      <div class="macAction"><span>${free ? 'One task for ' + esc(person?.name) : 'Working on #' + m.task_id}</span>
      ${canSend ? btn('sendTask', 'Send task ' + icon('arrow', 14), 'primary', m.id) : !free ? btn('detail', 'View task', 'link', m.task_id) : ''}</div>`;
    })
    .join('');
  const local = !!window.webkit?.messageHandlers?.work;
  const button =
    local && !data.macs?.some((m) => m.receiver === data.me.id)
      ? btn('freeMac', 'Mark this Mac free', 'link')
      : '';
  if (!rows && !local) return '';
  return `<div class="macList"><div class="row between"><h2>Build Macs</h2>${button}</div>${rows || '<p class="muted">No Macs available</p>'}</div>`;
}
function offerMac() {
  if (!data.project.repository) {
    return show(
      'Link a repository',
      '<p>Link a GitHub repository in Members before offering a Mac.</p>',
    );
  }
  form(
    'Mark this Mac free',
    field('label', 'Name on the board', 'Build Mac', true) +
      '<label for="trusted">Accept one task from</label><button type="button" id="trusted"></button><input type="hidden" name="sender">' +
      '<p class="muted">Choose a trusted teammate. They or their agents can start one Codex run in the next 15 minutes using your account. You’ll confirm the local repository on this Mac.</p>',
    'Choose repository…',
    async (values) => {
      if (!values.sender) throw new Error('Select a teammate first.');
      const member = data.members.find((m) => m.id === values.sender);
      window.webkit.messageHandlers.work.postMessage({
        ...values,
        person: member.name,
        project: data.project.id,
        repository: data.project.repository,
      });
      modal.close();
    },
  );
  choice(
    $('#trusted'),
    'Trusted teammate',
    Object.fromEntries([
      ['', 'Choose a teammate'],
      ...data.members.map((m) => [m.id, m.name + (m.id === data.me.id ? ' (you)' : '')]),
    ]),
    '',
    (value) => {
      $('input[name=sender]').value = value;
    },
  );
}
function sendTask(id) {
  const mac = data.macs.find((m) => m.id === id);
  if (!mac) throw new Error('This Mac is no longer free.');
  form(
    'Send to ' + mac.label,
    '<div class="machineRow">' +
      macIcon +
      '<div><strong>' +
      esc(mac.name) +
      ' · Codex</strong><small>Starting at ' +
      esc(mac.revision.slice(0, 8)) +
      '</small></div><span class="availability free">Free</span></div>' +
      field('title', 'Task title', '', true) +
      field('summary', 'What should the agent do?', '', true, true) +
      field('paths', 'Planned files or folders · one per line', '', false, true) +
      '<div id="preview"></div><p class="muted">Uses one run on the receiving Mac. The owner reviews changes locally before sharing them.</p>',
    'Send task',
    async (values) => {
      const result = await api('dispatch', {
        ...values,
        mac: id,
        paths: values.paths
          .split('\n')
          .map((p) => p.trim())
          .filter(Boolean),
      });
      modal.close();
      await refresh(true);
      if (result.warnings.length) detail(result.task);
      else toast('Sent to ' + mac.label);
    },
  );
  $('dialog [name=paths]').oninput = preview;
}
function delegated(t) {
  const d = t.delegation;
  if (!d) return '';
  const label = {
    queued: 'Queued',
    running: 'Running',
    review: 'Ready for local review',
    failed: 'Run failed',
    expired: 'Connection lost',
    stopped: 'Stopped',
  }[d.state];
  return `<p class="runInfo">${icon('agent')} ${esc(d.label)} · ${label} · from ${esc(d.sender.name)}</p>`;
}

function timeline() {
  return `${machines()}<div class="row between"><h2>Activity</h2><span id="live" class="${liveState === 'Live' ? 'online' : ''}" role="status" title="Connection to project updates">${liveState}</span></div>${feed(events.slice(0, 5))}<a class="link view" href="#activity">View all activity ${icon('arrow')}</a>`;
}
function overview() {
  const items = visibleTasks();
  return `<div class="grid"><section class="board">
    <div class="row toolbar"><h2 class="row">Tasks <span id="total" class="count">${items.length}</span></h2>
    <div class="row controls"><label class="searchbox">${icon('search', 16)}<input type="search" aria-label="Search tasks" id="search" value="${esc(search)}" placeholder="Search tasks"></label>
    <button id="filter" type="button"></button>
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
    ${delegated(t)}${files(t, 3)}${warning(t)}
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
    delegated: 'sent a task to a Mac',
    mac_free: 'made available',
    mac_closed: 'stopped offering',
    mac_running: 'started',
    mac_expired: 'lost contact on',
    mac_review: 'finished a run for local review on',
    mac_failed: 'reported a failed run on',
    mac_stopped: 'stopped the run on',
    claimed: 'claimed',
    handed_off: 'handed off',
    checkpoint: 'posted a checkpoint on',
    completed: 'completed',
    created_project: 'created project',
    invited: 'invited',
    paired_member: 'welcomed',
    linked_device: 'linked another device for',
    paired_agent: 'paired with',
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
  return `<section class="panel archive"><div class="row toolbar"><h2>Members</h2>${data.me.owner ? btn('invite', icon('plus') + 'Project invitation') : ''}</div>
    ${data.me.person ? `<p class="muted">${data.me.admin ? 'To add a teammate, have them open Dreamwork and request access. Verify the code before approving. A project invitation grants access here only.' : 'Paired teammates can work on all team projects.'}</p>` : ''}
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
  const mine =
    t.assignee?.id === data.me.id &&
    t.state === 'active' &&
    !['queued', 'running'].includes(t.delegation?.state);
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
    ${delegated(t)}<p>${esc(t.summary)}</p>${files(t)}${warning(t)}${details(t)}<div class="actions">${actions}</div>`,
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
      ? `<label for="partner">Work with</label><button type="button" id="partner"></button><input type="hidden" name="partner"><p class="muted">Shows your planned pairing. This won’t start an agent.</p>`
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
  if ($('#partner'))
    choice(
      $('#partner'),
      'Work with',
      Object.fromEntries([['', 'Just me'], ...data.me.agents.map((n) => [n, n])]),
      '',
      (value) => {
        $('input[name=partner]').value = value;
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
      case 'allow':
      case 'deny':
        await api('decisions', {
          code: button.dataset.id,
          allow: action === 'allow',
          existing: inbox.find((r) => r.code === button.dataset.id)?.existing,
        });
        await syncTeam();
        if ($('#agentRequests')) modal.close();
        await refresh(true);
        return toast(action === 'allow' ? 'Connection approved' : 'Request declined');
      case 'freeMac':
        return offerMac();
      case 'sendTask':
        return sendTask(button.dataset.id);
      case 'projects':
        if (data.me.person) await syncTeam();
        return projectList();
      case 'switch': {
        const project = projects.get(button.dataset.id);
        if (project?.id === data.project.id) return modal.close();
        try {
          await openProject(project.key, project.id);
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
      case 'singleAgent':
        return credentials(action === 'invite');
      case 'connect':
        return data.me.person ? setupAgent() : credentials(false);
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
