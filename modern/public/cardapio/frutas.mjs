import {installEditingLock, saveInitialCycle} from './trava-edicao.mjs?v=1';
import {analyze, createCycle, days, mealNames, menuRows, normal, optionsByWeek, replaceWeek, sameDayMatches} from './frutas-analise.mjs?v=4';
import {fruitCycleToOds} from './ods-daher.mjs?v=frutas-2';

const $ = selector => document.querySelector(selector);
const storageKey = 'cardapio-snd:frutas:1';
const escape = value => value.replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const sectionRows = (plan, selected) => selected === 'all'
  ? mealNames.map((_, index) => index).filter(index => menuRows(plan, index).length)
  : [Number(selected)];
const choice = (value, text = value) => `<option value="${escape(value)}">${escape(text)}</option>`;
const everyDay = days.map((_, index) => index);
let activeWeek = 0;
let cycle = restore() ?? createCycle();
let previous;
let statusTimeout;

function restore() {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey));
    if (!Array.isArray(saved) || saved.length !== 4) return null;
    const plans = saved.map((source, index) => optionsByWeek[index].find(plan => plan.source === source));
    return plans.every(Boolean) ? plans : null;
  } catch {
    return null;
  }
}

function message(text) {
  const status = $('#fruit-status');
  status.textContent = text;
  status.hidden = false;
  clearTimeout(statusTimeout);
  statusTimeout = setTimeout(() => { status.hidden = true; }, 5000);
}

function save(text) {
  try {
    localStorage.setItem(storageKey, JSON.stringify(cycle.map(plan => plan.source)));
  } catch {
    text += ' O navegador não conseguiu salvar este ciclo.';
  }
  message(text);
}

function setOptions(input, values, first = null, preferred = '') {
  const current = input.value;
  const markup = (first ? choice('all', first) : '') + values.map(value => choice(value)).join('');
  const allowed = first ? ['all', ...values] : values;
  if (input.innerHTML !== markup) input.innerHTML = markup;
  input.value = allowed.includes(current) ? current : allowed.includes(preferred) ? preferred : allowed[0] ?? '';
  input.disabled = !allowed.length;
}

function renderMeal(title, rows, notes, visibleDays = everyDay, print = false) {
  if (!rows.length) return '';
  const label = title === mealNames[2] ? 'Opção' : 'Dieta';
  const content = rows.map(([diet, offers, review]) => `<tr>
    <th scope="row">${escape(diet)}</th>
    ${visibleDays.map(day => {
      const value = offers[day];
      return value
        ? `<td>${value.split('\n').map(line => `<span>${escape(line)}</span>`).join('')}</td>`
        : `<td class="fruit-missing">${review ? 'Conferir' : 'Sem registro'}</td>`;
    }).join('')}
  </tr>`).join('');
  const reviews = rows.filter(row => row[2]).map(([diet, , reason, read]) =>
    `<p><strong>${escape(diet)}.</strong> ${escape(reason)}${!print && read?.length
      ? ` Ofertas sem dia confirmado: ${read.map(value => escape(value.replaceAll('\n', ' / '))).join(' · ')}.` : ''}</p>`);
  const foot = [...notes.map(note => `<p>${escape(note)}</p>`), ...reviews];
  return `<section class="fruit-meal">
    <h3 class="fruit-section-title">${escape(title)}</h3>
    <div class="fruit-scroll${visibleDays.length === 1 ? ' fruit-day' : ''}" ${print ? '' : `tabindex="0" role="region" aria-label="${escape(title)}"`}>
      <table class="fruit-table" aria-label="${escape(title)}">
        <colgroup><col class="fruit-diet-col"><col span="${visibleDays.length}"></colgroup>
        <thead><tr><th scope="col">${label}</th>${visibleDays.map(day => `<th scope="col">${days[day]}</th>`).join('')}</tr></thead>
        <tbody>${content}</tbody>
      </table>
    </div>
    ${foot.length ? `<div class="fruit-notes">${foot.join('')}</div>` : ''}
  </section>`;
}

function renderMenu() {
  const plan = cycle[activeWeek];
  $('#week-title').textContent = `Semana ${plan.week}`;
  $('#undo').disabled = !previous;
  document.querySelectorAll('[data-week]').forEach(button =>
    button.setAttribute('aria-current', String(Number(button.dataset.week) === activeWeek)));
  const meal = $('#menu-meal').value;
  const availableDiets = [...new Set(cycle.flatMap(week =>
    sectionRows(week, meal).flatMap(index => menuRows(week, index).map(row => row[0]))))];
  setOptions($('#menu-diet'), availableDiets, 'Todas');
  const diet = $('#menu-diet').value;
  const day = $('#menu-day').value;
  const visibleDays = day === 'all' ? everyDay : [days.indexOf(day)];
  $('#fruit-menu').innerHTML = sectionRows(plan, meal).map(index => renderMeal(mealNames[index],
    menuRows(plan, index).filter(row => diet === 'all' || diet === row[0]), plan.notes[index] ?? [], visibleDays)).join('') ||
    '<p class="empty">Sem oferta registrada nesta semana para a refeição e a dieta selecionadas.</p>';
  renderOverview(diet, meal);
}

function relevantMeals(diet, meal) {
  if (meal !== 'all') return [Number(meal)];
  return mealNames.map((_, index) => index)
    .filter(index => cycle.some(plan => menuRows(plan, index).some(row => row[0] === diet)));
}

function renderOverview(diet, meal) {
  const label = diet === 'all' ? normal : diet;
  const metrics = relevantMeals(label, meal);
  $('#cycle-scope').textContent = `${label} · Dias seguidos e intervalos de 2 a 3 dias`;
  $('#cycle-numbers').innerHTML = metrics.map(index => {
    const {counts, repeats, comparisons, offered} = analyze(cycle, label, index);
    const adjacent = repeats.filter(pair => pair.gap === 1).length;
    const nearby = repeats.length - adjacent;
    const name = index === 2 ? 'Almoço/colação' : index === 1 ? 'Jantar' : 'Café da manhã';
    const variety = `${counts.length} ${counts.length === 1 ? 'tipo de fruta' : 'tipos de fruta'} em ${offered} de 28 dias`;
    const leaders = offered ? counts.filter(([, count]) => count === counts[0][1]).map(([fruit]) => fruit) : [];
    const incidence = offered ? `${leaders.join(', ')} · ${counts[0][1]} de ${offered} dias` : '';
    return `<div class="fruit-overview-stat">
      <h3>${name}</h3><p>${offered ? variety : 'Sem oferta identificada neste recorte'}</p>
      ${offered ? `<p><strong ${adjacent ? 'class="fruit-alert"' : ''}>${comparisons.adjacent ? adjacent : '—'}</strong> em dias seguidos ·
        <strong ${nearby ? 'class="fruit-alert"' : ''}>${comparisons.nearby ? nearby : '—'}</strong> com 2 a 3 dias de intervalo</p>
      <p>Maior incidência · ${incidence}</p>` : ''}
    </div>`;
  }).join('');
}

function renderPrint() {
  const weeks = $('#print-period').value === 'week' ? [cycle[activeWeek]] : cycle;
  $('#fruit-print').innerHTML = weeks.flatMap(plan => sectionRows(plan, 'all').map(index => `
    <section class="fruit-print-page">
      <h2>Cardápio de frutas · ${plan.week}ª semana</h2>
      ${renderMeal(mealNames[index], menuRows(plan, index), plan.notes[index] ?? [], everyDay, true)}
    </section>`)).join('');
}

const details = (title, values) => values.length
  ? `<details><summary>${title} (${values.length})</summary><ul>${values.map(value => `<li>${escape(value)}</li>`).join('')}</ul></details>` : '';

function renderAnalysis(preferred) {
  const period = $('#analysis-period').value;
  const weeks = period === 'all' ? cycle : [cycle[Number(period)]];
  const meal = Number($('#analysis-meal').value);
  const diets = [...new Set(cycle.flatMap(plan => menuRows(plan, meal).map(row => row[0])))];
  setOptions($('#analysis-diet'), diets, null, normal);
  if (diets.includes(preferred)) $('#analysis-diet').value = preferred;
  const diet = $('#analysis-diet').value;
  const hasOptions = weeks.some(plan => menuRows(plan, meal).find(row => row[0] === diet)?.[1]
    .some(value => value.startsWith('Laxante:') || value.startsWith('Constipante:')));
  $('#option-label').hidden = !hasOptions;
  if (!hasOptions) $('#analysis-option').value = '';
  if (!diet) {
    $('#fruit-analysis').innerHTML = '<p class="empty">Sem oferta registrada neste ciclo para a refeição selecionada.</p>';
    return;
  }

  const option = $('#analysis-option').value;
  const {offered, counts, occurrences, weekly, repeats, comparisons, missing, prep} = analyze(weeks, diet, meal, option);
  const total = weeks.length * days.length;
  const adjacent = repeats.filter(pair => pair.gap === 1);
  const nearby = repeats.filter(pair => pair.gap > 1);
  const sameDay = meal === 2 || option ? [] : sameDayMatches(weeks, diet);
  const pct = count => Math.round(count * 100 / offered);
  const formatPair = ({where, before, shared, gap}) =>
    `${before} → ${where} · ${shared.join(', ')} (${gap} ${gap === 1 ? 'dia' : 'dias'})`;
  const metric = (value, explanation) => `<div class="fruit-metric"><strong>${value}</strong><small>${explanation}</small></div>`;
  const chart = counts.map(([name, count]) => `<div><span>${name}</span>
    <meter min="0" max="${offered}" value="${count}" aria-label="${name} em ${count} de ${offered} dias"></meter>
    <span>${count} de ${offered} · ${pct(count)}%</span></div>`).join('');
  const issues = [
    ...(adjacent.length ? [`<li><strong>Dias seguidos.</strong> ${escape(formatPair(adjacent[0]))}.</li>`] : []),
    ...(nearby.length ? [`<li><strong>Intervalo de 2 a 3 dias.</strong> ${escape(formatPair(nearby[0]))}.</li>`] : []),
    ...(sameDay.length ? [`<li><strong>Mesma fruta no café e no jantar.</strong> ${sameDay.length} dia(s) no período.</li>`] : []),
    ...(offered >= 4 && counts[0][1] * 2 > offered ? [`<li><strong>Frequência acima da metade.</strong> ${counts[0][0]} em ${counts[0][1]} de ${offered} dias com fruta.</li>`] : []),
    ...(missing.length ? [`<li><strong>Dias sem oferta confirmada.</strong> ${missing.length} de ${total}. Veja os dias abaixo.</li>`] : []),
    ...(prep.length ? [`<li><strong>Preparo a conferir.</strong> Consulte a ficha técnica para ${prep.length} dia(s).</li>`] : [])
  ];
  $('#fruit-analysis').innerHTML = `<div class="fruit-analysis-main">
    <div class="fruit-metrics">
      ${metric(offered ? counts.length : '—', `Tipos de fruta · ${offered} de ${total} dias com fruta`)}
      ${metric(comparisons.adjacent ? `${adjacent.length} de ${comparisons.adjacent}` : '—', 'Pares com repetição em dias seguidos')}
      ${metric(comparisons.nearby ? `${nearby.length} de ${comparisons.nearby}` : '—', 'Pares com repetição após 2 a 3 dias')}
    </div>
    <div class="fruit-analysis-grid">
      <div>
        <section class="fruit-report"><h3>Incidência por fruta</h3>
          <p>Cada barra mostra em quantos dias a fruta aparece. Variedades como banana-maçã e banana-prata entram no mesmo grupo. Uma papa pode contar para mais de uma fruta.</p>
          ${chart ? `<div class="fruit-chart">${chart}</div>` : '<p>Nenhuma fruta identificada nesta seleção.</p>'}
          ${details('Ver dias de oferta por fruta', [...occurrences].map(([name, dates]) => `${name} · ${dates.join(' · ')}`))}
        </section>
        <section class="fruit-report fruit-week-chart"><h3>Variedade por semana</h3>
          <ul class="fruit-week-list">${weekly.map(row =>
            `<li><strong>Semana ${row.week}</strong><span>${row.kinds} tipo(s) em ${row.offered} dia(s)</span></li>`).join('')}</ul>
        </section>
      </div>
      <section class="fruit-report"><h3>Pontos para revisar</h3>
        ${issues.length ? `<ul>${issues.join('')}</ul>` : '<p>Sem alertas neste recorte.</p>'}
        ${details('Ver repetições em dias seguidos', adjacent.map(formatPair))}
        ${details('Ver repetições em 2 a 3 dias', nearby.map(formatPair))}
        ${details('Ver coincidências no café e no jantar', sameDay.map(({where, shared}) => `${where} · ${shared.join(', ')}`))}
        ${details('Ver dias sem oferta confirmada', missing.map(({where, reason}) => `${where} · ${reason}`))}
        ${details('Ver dias com preparo a conferir', prep)}
        <p>A análise compara a mesma refeição e dieta, inclusive na virada da semana. Só compara datas com fruta identificada. Se o par tiver mais de uma fruta em comum, o par conta uma vez.</p>
        ${hasOptions && !option ? '<p>Selecione a opção laxante ou constipante para acompanhar uma papa por vez.</p>' : ''}
      </section>
    </div>
  </div>`;
}

function showMode(mode, fromMenu = false) {
  const analyzing = mode === 'analysis';
  for (const selector of ['#planner', '#menu-controls', '#cycle-overview']) $(selector).hidden = analyzing;
  $('#analysis').hidden = !analyzing;
  document.querySelectorAll('[data-mode]').forEach(button =>
    button.setAttribute('aria-pressed', String(button.dataset.mode === mode)));
  if (analyzing) {
    const selected = $('#menu-diet').value;
    const diet = selected === 'all' ? normal : selected;
    if (fromMenu) {
      $('#analysis-meal').value = String(relevantMeals(diet, $('#menu-meal').value)[0] ?? 0);
      $('#analysis-period').value = 'all';
    }
    renderAnalysis(fromMenu ? diet : undefined);
  }
  window.scrollTo({top: 0, behavior: 'instant'});
  if (fromMenu) $('[data-mode="analysis"]').focus({preventScroll: true});
}

function updateCycle(next, text) {
  if (!next) {
    message('Não há outra combinação para esta semana.');
    return;
  }
  previous = cycle;
  cycle = next;
  save(text);
  renderMenu();
  renderAnalysis();
  renderPrint();
}

$('#menu-day').innerHTML = choice('all', 'Todos') + days.map(day => choice(day)).join('');
$('#weeks').addEventListener('click', event => {
  const target = event.target.closest('[data-week]');
  if (!target) return;
  activeWeek = Number(target.dataset.week);
  renderMenu();
  renderPrint();
});
document.querySelector('.mode-switch').addEventListener('click', event => {
  const target = event.target.closest('[data-mode]');
  if (target) showMode(target.dataset.mode, target.dataset.mode === 'analysis' && $('#analysis').hidden);
});
$('#open-analysis').addEventListener('click', () => showMode('analysis', true));
for (const id of ['menu-meal', 'menu-diet', 'menu-day']) $(`#${id}`).addEventListener('change', renderMenu);
for (const id of ['analysis-period', 'analysis-meal', 'analysis-diet', 'analysis-option'])
  $(`#${id}`).addEventListener('change', () => renderAnalysis());
$('#generate').addEventListener('click', () => {
  if (canEdit()) updateCycle(createCycle(cycle), 'Novo ciclo de frutas gerado.');
});
$('#replace-week').addEventListener('click', () => {
  if (canEdit()) updateCycle(replaceWeek(cycle, activeWeek), `Semana ${activeWeek + 1} atualizada.`);
});
$('#undo').addEventListener('click', () => {
  if (!canEdit() || !previous) return;
  cycle = previous;
  previous = null;
  save('Alteração desfeita.');
  renderMenu();
  renderAnalysis();
  renderPrint();
  $('#generate').focus({preventScroll: true});
});
$('#print-period').addEventListener('change', renderPrint);
$('#print').addEventListener('click', () => window.print());
$('#export').addEventListener('click', () => {
  const weeks = cycle.map(plan => ({
    week: plan.week,
    sections: sectionRows(plan, 'all').map(index => ({
      title: mealNames[index], rows: menuRows(plan, index), notes: plan.notes[index] ?? []
    }))
  }));
  const url = URL.createObjectURL(fruitCycleToOds(weeks, days));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'Cardapio_Frutas_SND.ods';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 3000);
});

const canEdit = installEditingLock();
saveInitialCycle(storageKey, cycle.map(plan => plan.source));
renderMenu();
renderAnalysis();
renderPrint();
