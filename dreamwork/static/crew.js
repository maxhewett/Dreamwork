// All drawings use their own local coordinate systems. The card rim is at y=100.
function portrait(member, large = false) {
  const photo = portraits[member.id];
  const alt = data.members.findIndex((m) => m.id === member.id) % 2 === 1;
  const colors = ['#ffda8b', '#cae3de', '#e6daf7', '#ffcec0'];
  const index = data.members.findIndex((m) => m.id === member.id);
  const background = colors[Math.max(index, 0) % colors.length];
  if (photo) return `<img class="photo" alt="" src="${photo}">`;
  const hair = alt ? '#774331' : '#473229';
  const skin = alt ? '#b96749' : '#ffbc89';
  const face = `<circle cx="24" cy="24" r="24" fill="${background}"/>
    <g stroke="#352e29" stroke-width="1.45" stroke-linejoin="round" stroke-linecap="round">
    ${alt ? `<path fill="${hair}" d="M11 42Q4 41 7 32C4 29 5 22 9 21Q6 17 11 14C11 5 20 4 23 7Q28 2 33 9Q40 7 40 18L43 31Q46 43 37 43Z"/>` : ''}
    <path fill="${skin}" d="M16 39V34C8 36 6 24 13 26Q12 11 26 11T39 27Q40 38 30 39V45H17z"/>
    <path fill="${hair}" d="${alt ? 'M12 26C5 15 11 7 18 9Q29 3 37 11L41 19Q33 21 29 14Q24 22 16 20L15 29Z' : 'M13 27Q8 25 10 19L7 19Q7 14 12 13L9 10Q13 9 17 10C19 3 30 4 33 10Q40 9 41 17L39 22Q36 15 31 17Q25 21 19 18L17 27Z'}"/>
    <path d="M23 26v1m11-1v1m-4 1 1 2h-2m-4 3q3 3 6 0" fill="none" stroke-width="1.9"/>
    ${alt ? '<path d="M11 21Q8 12 13 9T33 8L40 16H24z" fill="#266457"/><path fill="#4b957a" d="M11 15Q25 10 40 14L41 20Q34 17 11 22Z"/><circle cx="11" cy="32" r="2" fill="#ffcd60"/>' : '<g fill="none"><circle cx="22" cy="26" r="5.1"/><circle cx="35" cy="26" r="5.1"/><path d="M27 25h3M17 25l-5-1"/></g>'}
    <path d="M7 48Q11 39 17 38Q25 44 30 39Q39 41 41 48" fill="${alt ? '#f9db96' : '#558b7a'}"/>
    </g>`;
  return `<svg class="portrait${large ? ' big' : ''}" aria-hidden="true" viewBox="0 0 48 48">${face}</svg>`;
}
function agentStyle(name) {
  if (/claude|anthropic/i.test(name)) return 'claude';
  if (/codex|openai|gpt/i.test(name)) return 'codex';
  return 'other';
}
function agentFace(name) {
  const type = agentStyle(name);
  const rays = Array.from(
    { length: 14 },
    (_, i) =>
      `<path transform="rotate(${(i * 360) / 14} 24 24)" d="M24 3V13" stroke-width="${i % 2 ? 4 : 5}"/>`,
  ).join('');
  return `<svg aria-hidden="true" class="botface ${type}" viewBox="0 0 48 48">
    ${
      type === 'claude'
        ? `<g stroke-linecap="round" stroke="#d96943">${rays}</g><circle cx="24" cy="24" r="15" fill="#dc7147"/>`
        : type === 'codex'
          ? `<path d="M14 41C1 41-3 19 8 15Q10 4 22 4Q36 2 40 15C53 21 46 41 35 41Z" fill="#4287ec" stroke="#2454ac" stroke-width="1.7"/>
      <path d="M12 14Q16 8 23 9" stroke="#a6ebff" stroke-width="3" fill="none" stroke-linecap="round"/>`
          : `<g fill="#9d87eb" stroke="#3b325b" stroke-width="2"><path d="M24 17V5"/><circle cx="24" cy="5" r="3"/><rect x="3" y="12" width="42" height="30" rx="12"/></g>`
    }
    ${
      type === 'claude'
        ? '<g class="blink" fill="#38231f"><ellipse cx="20" cy="23" rx="1.9" ry="3.4"/><ellipse cx="30" cy="23" rx="1.9" ry="3.4"/></g><path d="M23 30q3 3 6 0" stroke="#402b23" stroke-width="2" fill="none"/>'
        : '<rect x="11" y="17" width="30" height="18" rx="8" fill="#172f50"/><path class="blink" d="m18 22 4 4-4 4m9-1h6" fill="none" stroke="#cbf8ff" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/>'
    }
  </svg>`;
}
function seated(a) {
  return `<div class="sitter">
    <svg aria-hidden="true" viewBox="0 0 80 126">
    <g class="limbs">
      <path class="leg" d="M34 98q-12-1-12 8l-1 11-6 1"/>
      <path class="leg second" d="M36 98q12-2 12 7v12l5 2"/>
      <path d="M28 77Q13 80 14 97L9 98"/>
      <path fill="#75b49a" d="M26 71Q36 67 43 73L45 95Q33 102 24 96Z"/>
      <path d="M41 78Q47 89 57 82"/>
    </g>
    <g class="mug">
      <path d="M66 75q10-1 6 6l-6 1M54 73h13v12q-6 3-12 0Z" fill="#ffbc52" stroke="#49372b" stroke-width="2"/>
      <path class="steam" d="M60 69q-3-2 0-5t0-5m5 8q-3-2 0-5" stroke="#aaa99a" stroke-linecap="round" fill="none" stroke-width="1.6"/>
    </g></svg>
    <span class="crew-head">${portrait(a, true)}</span></div>`;
}
function builder(name) {
  return `<div class="builder ${agentStyle(name)}">
    <svg aria-hidden="true" viewBox="0 0 110 126">
    <ellipse cx="60" cy="98" rx="46" ry="3" fill="#e4e8d9"/>
    <g stroke="#714c31" stroke-width="1.8" stroke-linejoin="round">
     <g fill="#f5b569"><rect x="59" y="86" width="22" height="13" rx="2"/><rect x="81" y="86" width="21" height="13" rx="2"/></g>
     <rect x="69" y="73" width="23" height="13" rx="2" fill="#dc8859"/>
     <path d="M63 90h9m3-13h10m0 13h9" stroke="#ffdf91" stroke-linecap="round"/>
     <path d="M80 73v-6m-3 0h6" stroke="#52483f" stroke-linecap="round"/>
    </g>
    <g class="limbs">
      <path d="m29 79-9 17 4 2m6-19 10 17h5"/>
      <g class="torso">
      <path d="M27 59Q13 62 14 76"/>
      <path fill="var(--shirt)" d="M20 57L34 55 39 79Q32 84 20 81Z"/>
      <path d="M35 61Q42 73 54 67"/>
      </g>
    </g>
    <g class="tool" stroke="#283e39" stroke-width="2" stroke-linejoin="round">
      <rect x="48" y="64" width="32" height="5" rx="2" fill="#d89c57" transform="rotate(-12 54 66)"/>
      <path d="M73 53 82 51 87 65 77 68Z" fill="#607985"/><path d="M75 56l6-2" stroke="#b6d6cf"/>
      <circle cx="54" cy="67" r="3" fill="#263834"/>
    </g>
    <path class="sparks" d="m91 60 5-7m1 14 8-1M69 58l-4-5" stroke="#e9a226" stroke-width="3" stroke-linecap="round"/>
    </svg><span class="machine">${agentFace(name)}</span></div>`;
}
function crew(t) {
  if (t.state !== 'active' && t.state !== 'handoff') return '';
  const a = t.assignee || t.updated_by;
  const handoff = t.state === 'handoff';
  return `<div aria-hidden="true" class="crew ${handoff ? 'passing' : !a.agent ? 'solo' : ''}">
    ${seated(a)}
    ${handoff ? `<svg class="plane" viewBox="0 0 110 100"><path d="M1 86Q38 60 34 79T62 60" stroke="#b7a683" stroke-width="2" stroke-dasharray="4 5" fill="none"/><g stroke-linejoin="round" stroke="#715234" stroke-width="2"><path fill="#ffd585" d="m47 45 51-14-17 40-13-12-7 9-1-15Z"/><path d="M61 68L78 48l-10 11 30-28-38 22z" fill="#e5a348"/></g></svg>` : a.agent ? builder(a.agent) : ''}
  </div>`;
}
