const presentationParam = 'consulta';

export function saveInitialCycle(key, snapshot) {
  try {
    if (localStorage.getItem(key) === null) localStorage.setItem(key, JSON.stringify(snapshot));
  } catch {
    // A consulta continua disponível se o navegador bloquear o armazenamento.
  }
}

export function installEditingLock() {
  let editing = false;
  let presenting = new URL(location.href).searchParams.get(presentationParam) === '1';
  const toolbar = document.createElement('div');
  toolbar.className = 'cardapio-lock';
  toolbar.innerHTML = `
    <p role="status" class="cardapio-lock-status"></p>
    <div class="cardapio-lock-actions">
      <button type="button" class="quiet" data-lock-present>Modo apresentação</button>
      <button type="button" class="secondary" data-lock-toggle>Desbloquear edição</button>
    </div>`;
  const nav = document.querySelector('main .mode-switch');
  const stickyToolbar = nav.closest('.fruit-toolbar');
  if (stickyToolbar) stickyToolbar.prepend(toolbar);
  else nav.before(toolbar);

  const status = toolbar.querySelector('.cardapio-lock-status');
  const toggle = toolbar.querySelector('[data-lock-toggle]');
  const presentation = toolbar.querySelector('[data-lock-present]');
  const dialog = document.createElement('dialog');
  dialog.className = 'cardapio-lock-dialog';
  dialog.setAttribute('aria-labelledby', 'cardapio-lock-heading');
  dialog.innerHTML = `
    <form method="dialog">
      <h2 id="cardapio-lock-heading">Desbloquear edição</h2>
      <p>Gerar ou trocar preparações pode deixar o cardápio diferente da versão impressa.</p>
      <label for="cardapio-lock-code">Digite EDITAR para continuar</label>
      <input id="cardapio-lock-code" autocomplete="off" spellcheck="false">
      <div class="cardapio-lock-actions">
        <button class="secondary" value="cancel" autofocus>Cancelar</button>
        <button class="primary" value="edit" disabled>Confirmar desbloqueio</button>
      </div>
    </form>`;
  document.body.append(dialog);
  const input = dialog.querySelector('input');
  const confirm = dialog.querySelector('[value="edit"]');
  const hasConfirmation = () => input.value.trim().toUpperCase() === 'EDITAR';

  function render() {
    document.documentElement.toggleAttribute('data-cardapio-editing', editing && !presenting);
    status.textContent = presenting ? 'Apresentação · Somente consulta' :
      editing ? 'Edição desbloqueada' : 'Cardápio bloqueado para edição';
    toggle.textContent = editing ? 'Bloquear edição' : 'Desbloquear edição';
    toggle.hidden = presenting;
    presentation.hidden = presenting;
  }

  function setPresentationLinks() {
    const base = new URL('./', location.href);
    for (const link of document.querySelectorAll('a[href]')) {
      const url = new URL(link.href);
      if (url.origin !== base.origin || !url.pathname.startsWith(base.pathname)) continue;
      const file = url.pathname.slice(base.pathname.length);
      if (!['', 'index.html', 'frutas.html', 'saladas.html', 'lanches.html'].includes(file)) continue;
      url.searchParams.set(presentationParam, '1');
      link.href = url.href;
    }
  }

  toggle.addEventListener('click', () => {
    if (presenting) return;
    if (editing) {
      editing = false;
      render();
      return;
    }
    input.value = '';
    confirm.disabled = true;
    dialog.returnValue = '';
    dialog.showModal();
  });

  input.addEventListener('input', () => { confirm.disabled = !hasConfirmation(); });
  dialog.addEventListener('close', () => {
    if (dialog.returnValue === 'edit' && hasConfirmation() && !presenting) editing = true;
    render();
  });

  presentation.addEventListener('click', () => {
    editing = false;
    presenting = true;
    const url = new URL(location.href);
    url.searchParams.set(presentationParam, '1');
    history.replaceState(history.state, '', url);
    setPresentationLinks();
    render();
  });

  window.addEventListener('pagehide', () => {
    editing = false;
    if (dialog.open) dialog.close('cancel');
    render();
  });
  if (presenting) setPresentationLinks();
  render();
  return () => editing && !presenting;
}
