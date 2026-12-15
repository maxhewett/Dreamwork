// A shared, keyboard-operated listbox. Use the top layer so sticky toolbars and
// scrolling dialogs never clip the menu in Safari.
function choice(button, label, options, current, change) {
  button.type = 'button';
  button.classList.add('choice');
  button.setAttribute('aria-haspopup', 'listbox');
  button.setAttribute('aria-expanded', 'false');
  const keys = Object.keys(options);
  const values = Object.values(options);
  function set(value) {
    button.value = value;
    button.setAttribute('aria-label', label + ', ' + options[value]);
    button.innerHTML = '<span>' + esc(options[value]) + '</span>' + icon('down', 15);
  }
  set(current);
  button.onchange = () => {
    set(button.value);
    change(button.value);
  };
  function open() {
    const list = document.createElement('div');
    list.className = 'choices';
    list.popover = 'manual';
    list.id = button.id + '-list';
    list.setAttribute('role', 'listbox');
    list.setAttribute('aria-label', label);
    list.innerHTML = keys
      .map(
        (value, i) =>
          `<div role="option" tabindex="-1" aria-selected="${value === button.value}"><span>${esc(values[i])}</span>${icon('done', 16)}</div>`,
      )
      .join('');
    const controller = new AbortController();
    const { signal } = controller;
    function close(restore = true) {
      if (signal.aborted) return;
      controller.abort();
      button.setAttribute('aria-expanded', 'false');
      button.removeAttribute('aria-controls');
      list.remove();
      if (restore) button.focus({ preventScroll: true });
    }
    const host = button.closest('dialog') || document.body;
    host.append(list);
    list.showPopover();
    const box = button.getBoundingClientRect();
    list.style.minWidth = Math.max(box.width, 158) + 'px';
    list.style.left =
      Math.max(8, Math.min(innerWidth - list.offsetWidth - 8, box.right - list.offsetWidth)) + 'px';
    const below = innerHeight - box.bottom - 10,
      above = box.top - 10;
    const flip = below < list.offsetHeight && above > below;
    list.style.maxHeight = Math.max(50, flip ? above : below) + 'px';
    list.style.top = (flip ? box.top - list.offsetHeight - 5 : box.bottom + 5) + 'px';
    button.setAttribute('aria-expanded', 'true');
    button.setAttribute('aria-controls', list.id);
    const focus = (i) => {
      const option = list.children[(i + keys.length) % keys.length];
      option.focus({ preventScroll: true });
      option.scrollIntoView({ block: 'nearest' });
    };
    function choose(i) {
      close();
      button.value = keys[i];
      button.dispatchEvent(new Event('change'));
    }
    list.onclick = (e) => {
      const item = e.target.closest('[role=option]');
      if (item) choose([...list.children].indexOf(item));
    };
    list.onkeydown = (e) => {
      const i = [...list.children].indexOf(document.activeElement);
      if (e.key === 'Tab') return close();
      e.preventDefault();
      e.stopPropagation();
      if (e.key === 'Escape') close();
      else if (e.key === 'ArrowDown') focus(i + 1);
      else if (e.key === 'ArrowUp') focus(i - 1);
      else if (e.key === 'Home') focus(0);
      else if (e.key === 'End') focus(keys.length - 1);
      else if (e.key === 'Enter' || e.key === ' ') choose(i);
      else if (e.key.length === 1) {
        const match = values.findIndex((v) => v.toLowerCase().startsWith(e.key.toLowerCase()));
        if (match >= 0) focus(match);
      }
    };
    document.addEventListener(
      'pointerdown',
      (e) => {
        if (!list.contains(e.target) && !button.contains(e.target)) close(false);
      },
      { signal, capture: true },
    );
    document.addEventListener(
      'scroll',
      (e) => {
        if (e.target !== list) close(false);
      },
      { signal, capture: true },
    );
    window.addEventListener('resize', () => close(false), { signal });
    host.addEventListener('close', () => close(false), { signal });
    signal.addEventListener('abort', () => {
      button.onclick = open;
    });
    button.onclick = () => close();
    focus(keys.indexOf(button.value));
  }
  button.onclick = open;
  button.onkeydown = (e) => {
    if (['ArrowDown', 'ArrowUp'].includes(e.key)) {
      e.preventDefault();
      open();
    }
  };
}
