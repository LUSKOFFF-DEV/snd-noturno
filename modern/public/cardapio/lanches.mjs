import {installEditingLock, saveInitialCycle} from './trava-edicao.mjs?v=1';
import {analyze, catalogFlags, days, defaultDiet, dietOptions, generate, readCycle, serializeCycle, weekEntries} from './lanches-analise.mjs?v=2';
import {weeklyTablesToOds} from './ods-daher.mjs?v=saladas-1';

const $ = selector => document.querySelector(selector);
const storageKey = 'cardapio-snd:lanche-da-tarde:1';
const allDays = days.map((_, index) => index);
const escape = value => value.replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[char]));
const option = (value, text = value) => `<option value="${escape(value)}">${escape(text)}</option>`;
let week = 0;
let cycle = readLocal() ?? generate();
let previous = null;
let statusTimeout;

function readLocal() {
  try {
    return readCycle(JSON.parse(localStorage.getItem(storageKey)));
  } catch {
    return null;
  }
}

function persist() {
  try {
    localStorage.setItem(storageKey, JSON.stringify(serializeCycle(cycle)));
    return true;
  } catch {
    return false;
  }
}

function inform(message) {
  const node = $('#snack-status');
  node.textContent = message;
  node.hidden = false;
  clearTimeout(statusTimeout);
  statusTimeout = setTimeout(() => { node.hidden = true; }, 5000);
}

function entryText(entry) {
  return entry.pending ? `Conferir · ${entry.pending}` : [entry.title, entry.portion, entry.note].filter(Boolean).join('\n');
}

const dietText = (diet, entry) => entry.check ? diet + '\nConferir ficha técnica' : diet;

function renderTable(week, indices, diet, printing = false) {
  const entries = weekEntries(cycle, week);
  const labels = diet === 'all' ? dietOptions : [diet];
  const printedIngredients = new Map();
  const printTitle = title => {
    if (!printing) return title;
    return title.replace(/\s*\(([^()]+)\)/g, (_, ingredients) => {
      if (!printedIngredients.has(ingredients)) printedIngredients.set(ingredients, printedIngredients.size + 1);
      return ` [${printedIngredients.get(ingredients)}]`;
    });
  };
  const rows = labels.map(label => {
    const checked = !printing && entries[0].entries.get(label).check;
    return `<tr><th scope="row">${escape(label)}${checked ? '<span class="snack-review">Conferir ficha técnica</span>' : ''}</th>
      ${indices.map(index => {
        const entry = entries[index].entries.get(label);
        return entry.pending ? `<td><strong class="snack-review">Conferir</strong><span>${escape(entry.pending)}</span></td>`
          : `<td><span>${escape(printTitle(entry.title))}</span>
            ${entry.portion ? `<span class="snack-portion">${escape(entry.portion)}</span>` : ''}
            ${entry.note && !printing ? `<span class="snack-note">${escape(entry.note)}</span>` : ''}</td>`;
      }).join('')}
    </tr>`;
  }).join('');
  const checkedLabels = labels.filter(label => entries[0].entries.get(label).check);
  const printNotes = printing ? [
    ...checkedLabels.length ? [`Conferir fichas técnicas: ${checkedLabels.join(', ')}.`] : [],
    ...[...printedIngredients].map(([ingredients, number]) => `[${number}] ${ingredients}.`),
    ...indices.flatMap(index => labels.flatMap(label => {
      const entry = entries[index].entries.get(label);
      return entry.note && !entry.pending ? [`${days[index]} · ${label}: ${entry.note}`] : [];
    })),
  ] : [];
  return `<section class="fruit-meal">
    <h3 class="fruit-section-title">Lanche da tarde · Semana ${week + 1}</h3>
    <div class="fruit-scroll${indices.length === 1 ? ' fruit-day' : ''}"
      ${printing ? '' : 'tabindex="0" role="region" aria-label="Tabela do lanche da tarde"'}>
      <table class="fruit-table" aria-label="Lanche da tarde da semana ${week + 1}">
        <colgroup><col class="fruit-diet-col"><col span="${indices.length}"></colgroup>
        <thead><tr><th scope="col">Dieta ou opção</th>${indices.map(index => `<th scope="col">${days[index]}</th>`).join('')}</tr></thead>
        <tbody>${rows}</tbody>
      </table>
    </div>
    ${printNotes.length ? `<div class="fruit-notes">${printNotes.map(note => `<p>${escape(note)}</p>`).join('')}</div>` : ''}
  </section>`;
}

function renderMenu() {
  $('#week-title').textContent = 'Semana ' + (week + 1);
  $('#undo').disabled = !previous;
  for (const button of document.querySelectorAll('[data-week]')) {
    button.setAttribute('aria-current', String(Number(button.dataset.week) === week));
  }
  const day = $('#menu-day').value;
  $('#snack-menu').innerHTML = renderTable(week, day === 'all' ? allDays : [Number(day)], $('#menu-diet').value);
}

function renderOverview() {
  const data = analyze(cycle, defaultDiet);

  const leader = data.types[0];
  $('#cycle-numbers').innerHTML = `<div class="fruit-overview-stat">
    <h3>${defaultDiet}</h3>
    <p><strong>${data.distinct} preparações diferentes</strong> em ${data.offered} dias, de ${data.types.length} tipos</p>
    <p>${data.adjacent.length} pares do mesmo tipo em dias seguidos · ${data.nearby.length} com intervalo de 2 a 3 dias</p>
    ${leader ? `<p>Maior frequência · ${escape(leader[0])} em ${leader[1]} dias</p>` : ''}
  </div><div class="fruit-overview-stat">
    <h3>Dietas e opções</h3>
    <p><strong>${dietOptions.length} linhas em todas as semanas</strong></p>
    <p>As opções de cada linha vêm do cadastro da própria dieta.</p>
  </div>`;
}

const details = (name, entries) => entries.length
  ? `<details><summary>${name} (${entries.length})</summary><ul>${entries.map(item => `<li>${escape(item)}</li>`).join('')}</ul></details>` : '';

function renderAnalysis() {
  const chosenPeriod = $('#analysis-period').value;
  const data = analyze(cycle, $('#analysis-diet').value, chosenPeriod === 'all' ? null : Number(chosenPeriod));
  const metric = (value, label) => `<div class="fruit-metric"><strong>${value}</strong><small>${label}</small></div>`;
  const chart = data.types.map(([name, count]) => `<div><span>${escape(name)}</span>
    <meter min="0" max="${data.offered}" value="${count}" aria-label="${escape(name)} em ${count} de ${data.offered} dias"></meter>
    <span>${count} de ${data.offered} · ${Math.round(100*count/data.offered)}%</span></div>`).join('');
  const pairLine = ({first, second, gap, type, recipe}) =>
    `${first} → ${second} (${gap} ${gap === 1 ? 'dia' : 'dias'}) · ${recipe ? 'Mesma preparação: ' + recipe : type}`;
  const repeated = data.repeated.map(([recipe, dates]) => `${recipe} · ${dates.join(' · ')}`);
  const detailsPending = data.pending.map(({where, title, reason}) => `${where} · ${title} · ${reason}`);
  const frequency = data.types[0];
  const alerts = [
    ...(data.missing ? [`<li><strong>${data.missing} dia(s) sem registro</strong> para a dieta neste período.</li>`] : []),
    ...(data.pending.length ? [`<li><strong>${data.pending.length} dia(s) pendente(s).</strong> Veja o motivo abaixo.</li>`] : []),
    ...(frequency && frequency[1] > data.offered / 2 && data.offered >= 4 ?
      [`<li><strong>${escape(frequency[0])} em mais da metade dos dias.</strong> ${frequency[1]} ofertas em ${data.offered} dias.</li>`] : []),
    ...(data.adjacent.length ? [`<li><strong>Mesmo tipo em dias seguidos.</strong> ${escape(pairLine(data.adjacent[0]))}.</li>`] : []),
    ...(data.nearby.length ? [`<li><strong>Mesmo tipo em 2 a 3 dias.</strong> ${escape(pairLine(data.nearby[0]))}.</li>`] : []),
    ...(data.checks.length ? ['<li><strong>Conferir ficha técnica.</strong> A linha da dieta foi transcrita do cardápio do SND.</li>'] : []),
  ];
  $('#snack-analysis').innerHTML = `<div class="fruit-analysis-main">
    <div class="fruit-metrics">
      ${metric(data.offered ? data.distinct + ' em ' + data.offered + ' dias' : '—', `Preparações diferentes · ${data.days} dias no período`)}
      ${metric(data.offered ? data.adjacent.length : '—', 'Pares do mesmo tipo em dias seguidos')}
      ${metric(data.offered ? data.nearby.length : '—', 'Pares do mesmo tipo em 2 a 3 dias')}
    </div>
    <div class="fruit-analysis-grid">
      <section class="fruit-report"><h3>Frequência por tipo de lanche</h3>
        <p>Bolos de sabores diferentes, por exemplo, entram no mesmo grupo. A lista de preparações repetidas considera o nome completo, sem a porção.</p>
        ${chart ? `<div class="fruit-chart snack-frequency">${chart}</div>` : '<p>Nenhuma preparação computada neste recorte.</p>'}
        ${details('Ver preparações que voltam no período', repeated)}
      </section>
      <div>
        <section class="fruit-report"><h3>Pontos para revisar</h3>
          ${alerts.length ? `<ul>${alerts.join('')}</ul>` : '<p>Nenhum alerta de cobertura ou frequência neste recorte.</p>'}
          ${details('Ver repetições em dias seguidos', data.adjacent.map(pairLine))}
          ${details('Ver repetições com 2 a 3 dias de intervalo', data.nearby.map(pairLine))}
          ${details('Ver dias pendentes', detailsPending)}
          ${details('Ver registros da base para conferência', catalogFlags)}
          <p>A análise inclui a virada da semana e considera somente dias com preparação identificada e sem pendência no cadastro.</p>
        </section>
        <section class="fruit-report fruit-week-chart"><h3>Variedade e cobertura por semana</h3>
          <ul class="fruit-week-list">${data.weeks.map(({number, distinct, offered}) =>
            `<li><strong>Semana ${number}</strong><span>${distinct} diferente(s) · ${offered} de 7 dias com registro</span></li>`).join('')}</ul>
        </section>
      </div>
    </div>
  </div>`;
}

function renderPrint() {
  const weeks = $('#print-period').value === 'week' ? [week] : [0, 1, 2, 3];
  $('#snack-print').innerHTML = weeks.map(index => {
    return `<section class="fruit-print-page snack-dense">
      ${renderTable(index, allDays, 'all', true)}
    </section>`;
  }).join('');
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
      $('#analysis-diet').value = diet === 'all' ? defaultDiet : diet;
    }
    renderAnalysis();
  }
  window.scrollTo({top: 0, behavior: 'instant'});
  if (fromSummary) $('[data-mode="analysis"]').focus({preventScroll: true});
}

function refresh(message) {
  inform(persist() ? message : message + ' O navegador não conseguiu salvar o ciclo.');
  renderOverview();
  renderMenu();
  renderAnalysis();
  renderPrint();
}

function update(next, message) {
  if (!next || next.every((column, day) => column.id === cycle[day].id &&
      [...column.entries].every(([diet, entry]) => entry.id === cycle[day].entries.get(diet).id))) {
    inform('Nenhuma outra combinação disponível para esta troca.');
    return;
  }
  previous = cycle;
  cycle = next;
  refresh(message);
}

$('#menu-day').innerHTML = option('all', 'Todos') + days.map((day, index) => option(String(index), day)).join('');
$('#menu-diet').innerHTML = option('all', 'Todas') + dietOptions.map(diet => option(diet)).join('');
$('#analysis-diet').innerHTML = dietOptions.map(diet => option(diet)).join('');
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
  if (canEdit()) update(generate(cycle), 'Novo ciclo de lanches gerado.');
});
$('#replace-week').addEventListener('click', () => {
  if (canEdit()) update(generate(cycle, week), `Semana ${week + 1} atualizada.`);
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
  const weeks = [0, 1, 2, 3].map(index => {
    const entries = weekEntries(cycle, index);
    return {
      week: index + 1,
      sections: [{
        title: 'Lanche da tarde', notes: [],
        rows: dietOptions.map(diet => [
          dietText(diet, entries[0].entries.get(diet)), entries.map(column => entryText(column.entries.get(diet))),
        ]),
      }],
    };
  });
  const url = URL.createObjectURL(weeklyTablesToOds(weeks, days, 'LANCHE DA TARDE'));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'Cardapio_Lanche_da_Tarde_SND.ods';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 3000);
});

const canEdit = installEditingLock();
saveInitialCycle(storageKey, serializeCycle(cycle));
renderOverview();
renderMenu();
renderAnalysis();
renderPrint();
