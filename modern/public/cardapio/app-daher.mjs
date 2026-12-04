import {installEditingLock, saveInitialCycle} from './trava-edicao.mjs?v=1';
import {generate, validate, replaceMeal, days, mealNames, mealFields} from './generator.mjs?v=molhos-1';
import {menuToOds} from './ods-daher.mjs?v=molhos-1';
import {normalizeMeal} from './preparacoes.mjs?v=molhos-1';
import {sauceList, sauceNote, useLabel} from './molhos.mjs';
import {auditMenu, analysisMarkup, catalogMarkup} from './analysis.mjs?v=molhos-1';

const $ = selector => document.querySelector(selector);
const storageKey = 'cardapio-snd:ciclo:1';
const escape = value => String(value).replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const icon = name => `<i class="icon ${name}" aria-hidden="true"></i>`;

function readMenu() {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey));
    const cleaned = Array.isArray(saved) ? saved.map(normalizeMeal) : null;
    return validate(cleaned) ? cleaned : null;
  } catch {
    return null;
  }
}

let menu = readMenu() || generate();
let previous = null;
let week = 0;
let view = 'all';
let mode = window.location.hash === '#analise' ? 'analysis' : 'menu';
let selectedDay = 0;
let toastTimeout;
let openerDay = null;

function save() {
  try {
    localStorage.setItem(storageKey, JSON.stringify(menu));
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
  return keys.map(key => `<span>${escape(entry[key]).replace(/(\d) g\b/g, '$1&nbsp;g')}</span>`).join('');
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

function sauceTable(index, print = false) {
  const sauces = sauceList(weekMeals(index));
  const items = sauces.map(({name, products, dishes}) => `<tr>
    <th scope="row">${escape(name)}</th>
    <td>${escape(products)}</td>
    <td><ul>${dishes.map(dish => `<li>${escape(useLabel(dish))}</li>`).join('')}</ul></td>
  </tr>`).join('');
  return `<section class="sauces-section" aria-label="Molhos da semana ${index + 1}">
    <${print ? 'h3' : 'h2'} class="sauces-heading">Molhos da semana</${print ? 'h3' : 'h2'}>
    <p class="sauces-note">${sauceNote} <span>A = almoço · J = jantar.</span></p>
    ${sauces.length ? `<table class="sauces-table">
      <thead><tr><th scope="col">Molho</th><th scope="col">Ingredientes</th><th scope="col">Onde usar</th></tr></thead>
      <tbody>${items}</tbody>
    </table>` : '<p class="empty">Nenhum molho identificado nas preparações desta semana.</p>'}
  </section>`;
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
    <div class="detail-head"><h3>${mealNames[entry.meal]}</h3>${origin ? '' : replaceButton(slot, 'quiet', 'Trocar')}</div>
    <dl>${rows}</dl><p class="day-status" data-slot-status="${slot}" hidden></p>${sources}
  </section>`;
}

function replaceButton(slot, style, label) {
  const action = `Trocar ${mealNames[menu[slot].meal].toLowerCase()}`;
  return `<button class="${style}" type="button" data-cardapio-edit data-replace="${slot}" aria-label="${action}">${icon('refresh')} ${label ?? action}</button>`;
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

function renderAnalysis() {
  const period = $('#analysis-period').value;
  const meal = $('#analysis-meal').value;
  const week = period === 'all' ? null : Number(period);
  const data = auditMenu(menu ?? [], {week, meal});
  const periodText = week === null ? 'Ciclo completo' : `Semana ${week + 1}`;
  const mealText = meal === 'all' ? 'Almoço e jantar' : mealNames[meal];
  $('#analysis-scope').textContent = `${periodText} · ${mealText} · ${data.meals} refeições`;
  $('#analysis-data').innerHTML = analysisMarkup(data);
  $('#print-analysis').disabled = !data.meals;
}

function render({keepOpen = false} = {}) {
  const analyzing = mode === 'analysis';
  $('#planner').hidden = analyzing;
  $('#analysis').hidden = !analyzing;
  $('#export-note').hidden = analyzing;
  document.body.classList.toggle('analysis-mode', analyzing);
  for (const button of document.querySelectorAll('[data-mode]')) {
    button.setAttribute('aria-pressed', String(button.dataset.mode === mode));
  }
  if (analyzing) renderAnalysis();
  for (const button of $('#weeks').children) button.setAttribute('aria-current', String(Number(button.dataset.week) === week));
  for (const button of $('#filters').children) button.setAttribute('aria-pressed', String(button.dataset.filter === view));
  $('#week-heading').textContent = `Cardápio · ${week + 1}ª semana`;
  $('#week-info').textContent = view === 'molhos' ? 'Molhos do almoço e do jantar' : view === 'all' ? 'De segunda a domingo · Almoço e jantar' : `De segunda a domingo · ${mealNames[view]}`;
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
  $('#menu').innerHTML = view === 'molhos' ? sauceTable(week) : weekTable(week, meals, {filter: view}) + mobileMenu(week, meals, openDays);
  $('#cycle-summary').hidden = false;
  $('#cycle-summary').innerHTML = `${icon('check')} <span>56 pratos principais, 56 guarnições e 28 sopas diferentes no ciclo.</span>`;
}

function renderDay(opening = false) {
  const slot = week * 14 + selectedDay * 2;
  const meals = view === 'all' ? [slot, slot + 1] : [slot + Number(view === 'jantar')];
  const content = $('#day-content');
  const scrollTop = opening ? 0 : content.scrollTop;
  if (opening) {
    $('#day-week').textContent = `Semana ${week + 1}`;
    $('#day-heading').textContent = days[selectedDay];
    $('#day-actions').innerHTML = meals.map(index => replaceButton(index, 'secondary')).join('');
    $('#day-feedback').textContent = '';
  }
  content.innerHTML = meals.map(index => mealDetail(menu[index], index, true)).join('');
  content.scrollTop = scrollTop;
}

$('#weeks').innerHTML = [0, 1, 2, 3].map(index => `<button type="button" data-week="${index}">Semana ${index + 1}</button>`).join('');
$('#filters').innerHTML = [['all', 'Todos'], ['almoco', 'Almoço'], ['jantar', 'Jantar'], ['molhos', 'Molhos']]
  .map(([value, label]) => `<button type="button" data-filter="${value}">${label}</button>`).join('');

$('#analysis-catalog').innerHTML = catalogMarkup();
$('.mode-switch').addEventListener('click', event => {
  const button = event.target.closest('[data-mode]');
  if (!button) return;
  mode = button.dataset.mode;
  const hash = mode === 'analysis' ? '#analise' : window.location.pathname + window.location.search;
  window.history.replaceState(null, '', hash);
  render({keepOpen: true});
});
window.addEventListener('hashchange', () => {
  mode = window.location.hash === '#analise' ? 'analysis' : 'menu';
  render({keepOpen: true});
});
$('#analysis-period').addEventListener('change', renderAnalysis);
$('#analysis-meal').addEventListener('change', renderAnalysis);
$('#print-analysis').addEventListener('click', () => window.print());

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
  if (!canEdit()) return;
  const button = $('#generate');
  button.disabled = true;
  setTimeout(() => {
    const next = canEdit() ? generate() : null;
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
  if (!canEdit() || !previous) return;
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
  renderDay(true);
  $('#day-dialog').showModal();
});

document.addEventListener('click', event => {
  const button = event.target.closest('[data-replace]');
  if (!button || !canEdit()) return;
  const slot = Number(button.dataset.replace);
  const dialogOpen = $('#day-dialog').open;
  const oldTop = button.getBoundingClientRect().top;
  const next = replaceMeal(menu, slot);
  if (!next || !validate(next)) {
    const status = dialogOpen ? $('#day-feedback') : button.closest('.day-detail').querySelector('[data-slot-status]');
    status.hidden = false;
    status.setAttribute('role', 'status');
    status.textContent = 'Sem outra combinação disponível dentro dos critérios do ciclo.';
    return;
  }
  previous = {menu, week};
  menu = next;
  const saved = save();
  render({keepOpen: true});
  const feedback = saved ? 'Refeição atualizada.' : 'Refeição atualizada. O navegador não conseguiu salvá-la.';
  if (dialogOpen) {
    renderDay();
    $('#day-feedback').textContent = feedback;
  } else {
    const updated = $('#menu').querySelector(`[data-replace="${slot}"]`);
    updated?.focus({preventScroll: true});
    if (updated) window.scrollBy({top: updated.getBoundingClientRect().top - oldTop, behavior: 'instant'});
    message(feedback);
  }
});

$('#open-guide').addEventListener('click', () => $('#guide').showModal());
for (const dialog of document.querySelectorAll('dialog')) {
  dialog.querySelector('.close').addEventListener('click', () => dialog.close());
}
$('#day-dialog').addEventListener('close', () => {
  if (openerDay !== null) $('#menu').querySelector(`[data-open-day="${openerDay}"]`)?.focus({preventScroll: true});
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
  $('#print-menu').innerHTML = [0, 1, 2, 3].flatMap(index => [
    ...Object.keys(mealNames).map(meal => weekTable(index, [meal], {print: true, filter: meal})),
    sauceTable(index, true)
  ].map(body => `<section class="print-week">
    <h2>Cardápio SND · ${index + 1}ª semana</h2>
    ${body}
  </section>`)).join('');
}

$('#print').addEventListener('click', () => {
  preparePrint();
  window.print();
});
window.addEventListener('beforeprint', preparePrint);

const canEdit = installEditingLock();
if (menu) saveInitialCycle(storageKey, menu);
render();
