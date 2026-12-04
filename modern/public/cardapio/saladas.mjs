import {installEditingLock, saveInitialCycle} from './trava-edicao.mjs?v=1';
import {analyze, days, diets, generateSalads, readCycle} from './saladas-analise.mjs?v=1';
import {weeklyTablesToOds} from './ods-daher.mjs?v=saladas-1';

const $ = selector => document.querySelector(selector);
const storageKey = 'cardapio-snd:saladas:1';
const allDays = days.map((_, index) => index);
const allDiets = diets.map((_, index) => index);
const escape = value => value.replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[char]));
const weekDays = (cycle, week) => cycle.slice(week * days.length, (week + 1) * days.length);
let week = 0;
let cycle = restore() ?? generateSalads();
let previous = null;
let statusTimeout;

function restore() {
  try {
    return readCycle(JSON.parse(localStorage.getItem(storageKey)));
  } catch {
    return null;
  }
}

function inform(message) {
  const node = $('#salad-status');
  node.textContent = message;
  node.hidden = false;
  clearTimeout(statusTimeout);
  statusTimeout = setTimeout(() => { node.hidden = true; }, 5000);
}

function persist() {
  try {
    localStorage.setItem(storageKey, JSON.stringify(cycle.map(pair => pair.id)));
    return true;
  } catch {
    return false;
  }
}

function renderTable(week, indices, selectedDiets, printing = false) {
  const entries = weekDays(cycle, week);
  const cells = selectedDiets.map(diet => `<tr>
    <th scope="row">${diets[diet]}</th>
    ${indices.map(index => {
      const pair = entries[index];
      return `<td><span>${escape(pair.names[diet])}</span>${diet === 1 && pair.review
        ? '<span class="salad-review">Conferir preparo</span>' : ''}</td>`;
    }).join('')}
  </tr>`).join('');
  return `<section class="fruit-meal">
    <h3 class="fruit-section-title">Saladas · Semana ${week + 1}</h3>
    <div class="fruit-scroll${indices.length === 1 ? ' fruit-day' : ''}"
      ${printing ? '' : 'tabindex="0" role="region" aria-label="Tabela de saladas"'}>
      <table class="fruit-table" aria-label="Saladas da semana ${week + 1}">
        <colgroup><col class="fruit-diet-col"><col span="${indices.length}"></colgroup>
        <thead><tr><th scope="col">Dieta</th>${indices.map(index => `<th scope="col">${days[index]}</th>`).join('')}</tr></thead>
        <tbody>${cells}</tbody>
      </table>
    </div>
  </section>`;
}

const countLabel = (count, singular, plural) => `${count} ${count === 1 ? singular : plural}`;
const times = count => countLabel(count, 'dia', 'dias');

function renderOverview() {
  $('#cycle-numbers').classList.add('salad-numbers');
  $('#cycle-numbers').innerHTML = allDiets.map(diet => {
    const data = analyze(cycle, diet);
    const leaders = data.ingredientCounts.filter(([, count]) => count === data.ingredientCounts[0][1]);
    return `<div class="fruit-overview-stat">
      <h3>${diets[diet]}</h3>
      <p><strong>${data.distinct} preparações diferentes</strong> em ${times(data.offers)}</p>
      <p><strong class="${data.adjacent.length ? 'fruit-alert' : ''}">${data.adjacent.length}</strong> pares com repetição em dias seguidos ·
        <strong class="${data.nearby.length ? 'fruit-alert' : ''}">${data.nearby.length}</strong> com intervalo de 2 a 3 dias</p>
      <p>Maior incidência · ${escape(leaders.map(([name]) => name).join(', '))} em ${times(leaders[0][1])}</p>
    </div>`;
  }).join('');
}

function renderMenu() {
  $('#week-title').textContent = 'Semana ' + (week + 1);
  $('#undo').disabled = !previous;
  document.querySelectorAll('[data-week]').forEach(button =>
    button.setAttribute('aria-current', String(Number(button.dataset.week) === week)));
  const day = $('#menu-day').value;
  const diet = $('#menu-diet').value;
  $('#salad-menu').innerHTML = renderTable(week,
    day === 'all' ? allDays : [Number(day)], diet === 'all' ? allDiets : [Number(diet)]);
}

const details = (name, entries) => entries.length
  ? `<details><summary>${name} (${entries.length})</summary><ul>${entries.map(item => `<li>${escape(item)}</li>`).join('')}</ul></details>` : '';

function renderAnalysis() {
  const selectedPeriod = $('#analysis-period').value;
  const data = analyze(cycle, Number($('#analysis-diet').value), selectedPeriod === 'all' ? null : Number(selectedPeriod));
  const formatPair = ({first, second, gap, common, recipe}) =>
    `${first} → ${second} (${times(gap)}) · ${recipe ? 'Mesma preparação: ' + recipe : common.join(', ')}`;
  const formatRecipe = ([recipe, dates]) => `${recipe} · ${dates.join(' · ')}`;
  const metric = (value, label) => `<div class="fruit-metric"><strong>${value}</strong><small>${label}</small></div>`;
  const chart = data.ingredientCounts.map(([name, count]) => `<div><span>${escape(name)}</span>
      <meter min="0" max="${data.offers}" value="${count}" aria-label="${escape(name)} em ${count} de ${data.offers} dias"></meter>
      <span>${count} de ${data.offers} · ${Math.round(count * 100 / data.offers)}%</span></div>`).join('');
  const alerts = [
    ...data.ingredientCounts.filter(([, count]) => count > data.offers / 2).map(([name, count]) =>
      `<li><strong>${escape(name)} em mais da metade dos dias.</strong> Aparece em ${count} de ${data.offers} dias.</li>`),
    ...(data.adjacent.length ? [`<li><strong>Dias seguidos.</strong> ${escape(formatPair(data.adjacent[0]))}.</li>`] : []),
    ...(data.nearby.length ? [`<li><strong>Intervalo de 2 a 3 dias.</strong> ${escape(formatPair(data.nearby[0]))}.</li>`] : []),
    ...(data.reviews.length ? ['<li><strong>Preparo a conferir.</strong> Veja as opções com descrição incompleta e consulte a ficha técnica.</li>'] : []),
  ];
  $('#salad-analysis').innerHTML = `<div class="fruit-analysis-main">
    <div class="fruit-metrics">
      ${metric(data.distinct + ' de ' + data.offers, 'Preparações diferentes')}
      ${metric(data.adjacent.length, 'Pares com repetição em dias seguidos')}
      ${metric(data.nearby.length, 'Pares com repetição em 2 a 3 dias')}
    </div>
    <div class="fruit-analysis-grid">
      <section class="fruit-report"><h3>Incidência por ingrediente</h3>
        <p>O gráfico conta ingredientes principais citados no nome. As variedades de alface, tomate e repolho entram no mesmo grupo. Temperos e ervas ficam fora da contagem.</p>
        <div class="fruit-chart salad-frequency">${chart}</div>
      </section>
      <div>
        <section class="fruit-report"><h3>Pontos para revisar</h3>
          ${alerts.length ? `<ul>${alerts.join('')}</ul>` : '<p>Nenhum ingrediente ou preparo se repete em até três dias neste recorte.</p>'}
          ${details('Ver repetições em dias seguidos', data.adjacent.map(formatPair))}
          ${details('Ver repetições em 2 a 3 dias', data.nearby.map(formatPair))}
          ${details('Ver preparações que voltam no período', data.repeatRecipes.map(formatRecipe))}
          ${details('Ver dias com preparo a conferir', data.reviews)}
          <p>Um par conta uma vez quando os dois dias têm algum ingrediente principal em comum ou a mesma preparação. A análise do ciclo inclui a virada de domingo para segunda.</p>
        </section>
        <section class="fruit-report fruit-week-chart"><h3>Variedade por semana</h3>
          <ul class="fruit-week-list">${data.weeks.map(([number, distinct]) =>
            `<li><strong>Semana ${number}</strong><span>${distinct} de 7 preparações diferentes</span></li>`).join('')}</ul>
        </section>
      </div>
    </div>
  </div>`;
}

function renderPrint() {
  const weeks = $('#print-period').value === 'week' ? [week] : [0, 1, 2, 3];
  $('#salad-print').innerHTML = weeks.map(index =>
    `<section class="fruit-print-page">${renderTable(index, allDays, allDiets, true)}</section>`).join('');
}

function showMode(analyzing, fromSummary = false) {
  for (const id of ['planner', 'menu-controls', 'cycle-overview']) $(`#${id}`).hidden = analyzing;
  $('#analysis').hidden = !analyzing;
  document.querySelectorAll('[data-mode]').forEach(button => button.setAttribute('aria-pressed',
    String(button.dataset.mode === (analyzing ? 'analysis' : 'menu'))));
  if (analyzing) {
    if (fromSummary) {
      $('#analysis-period').value = 'all';
      const diet = $('#menu-diet').value;
      $('#analysis-diet').value = diet === 'all' ? '0' : diet;
    }
    renderAnalysis();
  }
  window.scrollTo({top: 0, behavior: 'instant'});
  if (fromSummary) $('[data-mode="analysis"]').focus({preventScroll: true});
}

function update(next, message) {
  if (!next) {
    inform('Nenhuma combinação disponível para esta troca.');
    return;
  }
  previous = cycle;
  cycle = next;
  refresh(message);
}

function refresh(message) {
  inform(persist() ? message : message + ' O navegador não conseguiu salvar o ciclo.');
  renderOverview();
  renderMenu();
  renderAnalysis();
  renderPrint();
}

$('#menu-day').innerHTML = '<option value="all">Todos</option>' +
  days.map((day, index) => `<option value="${index}">${day}</option>`).join('');
$('#weeks').addEventListener('click', event => {
  const target = event.target.closest('[data-week]');
  if (!target) return;
  week = Number(target.dataset.week);
  renderMenu();
  renderPrint();
});
for (const id of ['menu-diet', 'menu-day']) $(`#${id}`).addEventListener('change', renderMenu);
for (const id of ['analysis-period', 'analysis-diet']) $(`#${id}`).addEventListener('change', renderAnalysis);
document.querySelector('.mode-switch').addEventListener('click', event => {
  const button = event.target.closest('[data-mode]');
  if (button) showMode(button.dataset.mode === 'analysis');
});
$('#open-analysis').addEventListener('click', () => showMode(true, true));
$('#generate').addEventListener('click', () => {
  if (canEdit()) update(generateSalads(cycle), 'Novo ciclo de saladas gerado.');
});
$('#replace-week').addEventListener('click', () => {
  if (canEdit()) update(generateSalads(cycle, week), `Semana ${week + 1} atualizada.`);
});
$('#undo').addEventListener('click', () => {
  if (!canEdit() || !previous) return;
  cycle = previous;
  previous = null;
  refresh('Alteração desfeita.');
  $('#generate').focus({preventScroll: true});
});
$('#print').addEventListener('click', () => window.print());
$('#print-period').addEventListener('change', renderPrint);
$('#export').addEventListener('click', () => {
  const weeks = [0, 1, 2, 3].map(index => ({
    week: index + 1,
    sections: [{
      title: 'Saladas',
      notes: [],
      rows: diets.map((diet, id) => [diet, weekDays(cycle, index).map(pair =>
        pair.names[id] + (id === 1 && pair.review ? '\nConferir preparo' : ''))]),
    }],
  }));
  const url = URL.createObjectURL(weeklyTablesToOds(weeks, days, 'CARDÁPIO DE SALADAS'));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'Cardapio_Saladas_SND.ods';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 3000);
});

const canEdit = installEditingLock();
saveInitialCycle(storageKey, cycle.map(pair => pair.id));
renderOverview();
renderMenu();
renderAnalysis();
renderPrint();
