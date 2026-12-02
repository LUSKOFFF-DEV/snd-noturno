import {catalog as initialCatalog} from './catalog.mjs';
import {generate, validate, replaceMeal, days, mealNames, mealFields, familyNames, setCatalog} from './generator.mjs';
import {menuToOds} from './ods.mjs';

const $ = selector => document.querySelector(selector);
const stateKey = 'cardapio-snd:estado:1';
const escape = value => String(value).replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const icon = name => `<i class="icon ${name}" aria-hidden="true"></i>`;
const nonempty = value => typeof value === 'string' && value.trim().length > 0;

function catalogEntries(data) {
  if (data?.formato !== 'snd-cardapio-v1' || !Array.isArray(data.preparacoes) ||
      data.preparacoes.length < 56 || data.preparacoes.length > 1000) return null;
  const valid = data.preparacoes.every(row => {
    if (!row || !Object.hasOwn(mealFields, row.meal) || !Object.hasOwn(familyNames, row.ing) ||
        !Number.isInteger(row.day) || row.day < 0 || row.day >= days.length) return false;
    const preparationFields = mealFields[row.meal].flatMap(([, ...keys]) => keys);
    const identityFields = ['dishId', 'sideId', 'cutId', 'source', ...(row.meal === 'jantar' ? ['soupId'] : [])];
    if (row.meal === 'almoco' && row.soup != null) return false;
    return [...preparationFields, ...identityFields].every(key => nonempty(row[key]));
  });
  return valid ? data.preparacoes : null;
}

let activeCatalog = initialCatalog;

function readState() {
  try {
    return JSON.parse(localStorage.getItem(stateKey));
  } catch {
    return null;
  }
}

const savedState = readState();
const storedCatalog = catalogEntries(savedState?.catalog);
if (storedCatalog) {
  activeCatalog = storedCatalog;
  setCatalog(activeCatalog);
}

let menu = null;
try {
  if (activeCatalog.length && validate(savedState?.menu)) menu = savedState.menu;
} catch {
  // Rebuild the cycle if previously saved data can no longer be read.
}
menu ??= generate();
let previous = null;
let week = 0;
let view = 'all';
let selectedDay = 0;
let toastTimeout;
let openerDay = null;

function save() {
  try {
    localStorage.setItem(stateKey, JSON.stringify({
      menu,
      catalog: activeCatalog === initialCatalog ? null : {formato: 'snd-cardapio-v1', preparacoes: activeCatalog}
    }));
  } catch {
    return false;
  }
  return true;
}

function message(text) {
  clearTimeout(toastTimeout);
  const toast = $('#toast');
  toast.hidden = false;
  toast.textContent = text;
  toastTimeout = setTimeout(() => { toast.hidden = true; }, 4200);
}

function weekMeals(index) {
  return menu.slice(index * 14, (index + 1) * 14);
}

function displayValue(entry, keys) {
  return keys.map(key => `<span>${escape(entry[key])}</span>`).join('');
}

function weekTable(index, meals, {print = false, filter = 'all'} = {}) {
  const rows = weekMeals(index);
  const columnHead = days.map((day, i) => `<th scope="col">${print ? day :
    `<button type="button" data-open-day="${i}" title="Ver detalhes de ${day.toLowerCase()}">${day}</button>`}</th>`).join('');
  const sections = meals.map(meal => {
    const mealIndex = meal === 'almoco' ? 0 : 1;
    const group = `<tr class="group"><th colspan="8" scope="rowgroup">${mealNames[meal]}</th></tr>`;
    const cells = mealFields[meal].map(([label, ...keys]) => {
      const values = days.map((_, i) => `<td>${displayValue(rows[i * 2 + mealIndex], keys)}</td>`).join('');
      return `<tr class="${keys[0]}"><th class="row-label" scope="row">${label}</th>${values}</tr>`;
    }).join('');
    return `<tbody>${group}${cells}</tbody>`;
  }).join('');
  return `<div class="table-wrap"><table class="menu-grid" aria-label="Cardápio da semana ${index + 1}${filter === 'all' ? '' : ', ' + mealNames[filter]}">
    <colgroup><col class="label-col"><col span="7"></colgroup>
    <thead><tr><th scope="col">Preparação</th>${columnHead}</tr></thead>${sections}
  </table></div>`;
}

function sourceLine(label, filename, meal, day) {
  return `<li><strong>${label}</strong> — ${escape(filename)}, ${days[day].toLowerCase()} (${mealNames[meal].toLowerCase()})</li>`;
}

function mealDetail(entry, slot, origin = false) {
  const rows = mealFields[entry.meal].map(([label, ...keys]) =>
    `<div class="${keys[0]}"><dt>${label}</dt><dd>${displayValue(entry, keys)}</dd></div>`).join('');
  let sources = '';
  if (origin) {
    sources = `<details class="sources"><summary>Origem nas planilhas</summary><ul>
      ${sourceLine('Prato e retirada', entry.source, entry.meal, entry.day)}
      ${sourceLine('Guarnição', entry.sideSource, entry.sideMeal, entry.sideDay)}
      ${entry.soup ? sourceLine('Sopa', entry.soupSource, 'jantar', entry.soupDay) : ''}
    </ul></details>`;
  }
  return `<section class="day-detail">
    <div class="detail-head"><h3>${mealNames[entry.meal]}</h3><button class="quiet" type="button" data-replace="${slot}"
      aria-label="Trocar ${mealNames[entry.meal].toLowerCase()}">${icon('refresh')} Trocar</button></div>
    <dl>${rows}</dl><p class="day-status" data-slot-status="${slot}" hidden></p>${sources}
  </section>`;
}

function mobileMenu(index, meals, openDays) {
  return `<div class="mobile-menu">${days.map((day, dayIndex) => {
    const absolute = index * 14 + dayIndex * 2;
    const details = meals.map(meal => {
      const slot = absolute + Number(meal === 'jantar');
      return mealDetail(menu[slot], slot);
    }).join('');
    return `<details class="mobile-day" data-mobile-day="${dayIndex}" ${openDays.has(dayIndex) ? 'open' : ''}>
      <summary>${day}</summary><div class="mobile-day-grid">${details}</div>
    </details>`;
  }).join('')}</div>`;
}

function render({keepOpen = false} = {}) {
  $('#catalog-panel').hidden = Boolean(menu);
  $('#planner').hidden = !menu;
  $('#export-note').hidden = !menu;
  $('#import').hidden = !menu;
  $('#generate').hidden = !menu;
  $('#export').hidden = !menu;
  for (const button of $('#weeks').children) button.setAttribute('aria-current', String(Number(button.dataset.week) === week));
  for (const button of $('#filters').children) button.setAttribute('aria-pressed', String(button.dataset.filter === view));
  $('#week-heading').textContent = `Cardápio · ${week + 1}ª semana`;
  $('#week-info').textContent = view === 'all' ? 'De segunda a domingo · Almoço e jantar' : `De segunda a domingo · ${mealNames[view]}`;
  $('#undo').hidden = !previous;
  $('#export').disabled = !menu;
  $('#print').disabled = !menu;
  if (!menu) {
    $('#menu').innerHTML = '<p class="empty">Nenhum ciclo disponível. Use Gerar novo ciclo para tentar novamente.</p>';
    $('#cycle-summary').hidden = true;
    return;
  }
  const openDays = keepOpen
    ? new Set([...document.querySelectorAll('.mobile-day[open]')].map(element => Number(element.dataset.mobileDay)))
    : new Set([0]);
  const meals = view === 'all' ? ['almoco', 'jantar'] : [view];
  $('#menu').innerHTML = weekTable(week, meals, {filter: view}) + mobileMenu(week, meals, openDays);
  $('#cycle-summary').hidden = false;
  $('#cycle-summary').innerHTML = `${icon('check')} <span>56 pratos principais, 56 guarnições e 28 sopas diferentes no ciclo.</span>`;
}

function renderDay(focusSlot) {
  const slot = week * 14 + selectedDay * 2;
  const meals = view === 'all' ? [slot, slot + 1] : [slot + Number(view === 'jantar')];
  $('#day-week').textContent = `Semana ${week + 1}`;
  $('#day-heading').textContent = days[selectedDay];
  $('#day-content').innerHTML = meals.map(index => mealDetail(menu[index], index, true)).join('');
  if (focusSlot !== undefined) $('#day-content').querySelector(`[data-replace="${focusSlot}"]`)?.focus();
}

$('#weeks').innerHTML = [0, 1, 2, 3].map(index => `<button type="button" data-week="${index}">Semana ${index + 1}</button>`).join('');
$('#filters').innerHTML = [['all', 'Todos'], ['almoco', 'Almoço'], ['jantar', 'Jantar']]
  .map(([value, label]) => `<button type="button" data-filter="${value}">${label}</button>`).join('');

$('#weeks').addEventListener('click', event => {
  const button = event.target.closest('[data-week]');
  if (!button) return;
  week = Number(button.dataset.week);
  render();
});
$('#filters').addEventListener('click', event => {
  const button = event.target.closest('[data-filter]');
  if (!button) return;
  view = button.dataset.filter;
  render({keepOpen: true});
});

$('#generate').addEventListener('click', () => {
  const button = $('#generate');
  button.disabled = true;
  setTimeout(() => {
    const next = generate();
    if (next) {
      previous = {menu, week};
      menu = next;
      week = 0;
      render();
      message(save() ? 'Novo ciclo gerado.' : 'Novo ciclo gerado. O navegador não conseguiu salvá-lo.');
    } else {
      message('Não foi possível montar um ciclo com os critérios atuais. Tente gerar novamente.');
    }
    button.disabled = false;
  }, 0);
});

$('#undo').addEventListener('click', () => {
  if (!previous) return;
  ({menu, week} = previous);
  previous = null;
  const saved = save();
  render({keepOpen: true});
  $('#generate').focus();
  message(saved ? 'Alteração desfeita.' : 'Alteração desfeita. O navegador não conseguiu salvá-la.');
});

$('#menu').addEventListener('click', event => {
  const day = event.target.closest('[data-open-day]');
  if (!day) return;
  selectedDay = Number(day.dataset.openDay);
  openerDay = selectedDay;
  renderDay();
  $('#day-dialog').showModal();
});

document.addEventListener('click', event => {
  const button = event.target.closest('[data-replace]');
  if (!button) return;
  const slot = Number(button.dataset.replace);
  const next = replaceMeal(menu, slot);
  if (!next || !validate(next)) {
    const status = button.closest('.day-detail').querySelector('[data-slot-status]');
    status.hidden = false;
    status.setAttribute('role', 'status');
    status.textContent = 'Não há outra combinação disponível sem repetição neste ciclo.';
    return;
  }
  previous = {menu, week};
  menu = next;
  const saved = save();
  render({keepOpen: true});
  if ($('#day-dialog').open) renderDay(slot);
  else $('#menu').querySelector(`[data-replace="${slot}"]`)?.focus();
  message(saved ? 'Refeição atualizada.' : 'Refeição atualizada. O navegador não conseguiu salvá-la.');
});

$('#open-guide').addEventListener('click', () => $('#guide').showModal());
for (const dialog of document.querySelectorAll('dialog')) {
  dialog.querySelector('.close').addEventListener('click', () => dialog.close());
}
$('#day-dialog').addEventListener('close', () => {
  if (openerDay !== null) $('#menu').querySelector(`[data-open-day="${openerDay}"]`)?.focus();
});

$('#export').addEventListener('click', () => {
  const url = URL.createObjectURL(menuToOds(menu));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'Cardapio_Almoco_e_Jantar_4_semanas.ods';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
  message('Planilha com quatro abas preparada.');
});

function preparePrint() {
  if (!menu) return;
  $('#print-menu').innerHTML = [0, 1, 2, 3].map(index => `<section class="print-week">
    <h2>Cardápio almoço e jantar · ${index + 1}ª semana</h2>
    ${weekTable(index, ['almoco', 'jantar'], {print: true})}
  </section>`).join('');
}

$('#print').addEventListener('click', () => {
  preparePrint();
  window.print();
});
window.addEventListener('beforeprint', preparePrint);

for (const id of ['#select-catalog', '#import']) {
  $(id).addEventListener('click', () => $('#catalog-file').click());
}
$('#catalog-file').addEventListener('change', async event => {
  const input = event.currentTarget;
  const file = input.files[0];
  if (!file) return;
  const status = $('#catalog-status');
  status.hidden = false;
  status.textContent = 'Lendo o catálogo…';
  try {
    if (file.size > 2_000_000) throw new Error('Selecione o arquivo JSON do catálogo de cardápio.');
    const data = JSON.parse(await file.text());
    const items = catalogEntries(data);
    if (!items) throw new Error('Selecione o arquivo JSON do catálogo de cardápio.');
    const oldCatalog = activeCatalog;
    setCatalog(items);
    const next = generate();
    if (!next) {
      setCatalog(oldCatalog);
      throw new Error('O catálogo não tem combinações suficientes para montar quatro semanas.');
    }
    activeCatalog = items;
    menu = next;
    week = 0;
    view = 'all';
    previous = null;
    const stored = save();
    status.hidden = true;
    render();
    message(stored ? 'Catálogo importado. Seu ciclo está pronto.' :
      'Catálogo importado para esta sessão. O navegador não conseguiu gravá-lo.');
  } catch (error) {
    status.textContent = error instanceof SyntaxError ? 'Selecione o arquivo JSON do catálogo de cardápio.' : error.message;
    if (menu) message(status.textContent);
  } finally {
    input.value = '';
  }
});

if (menu) save();
render();
