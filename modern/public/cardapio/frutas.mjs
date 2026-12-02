import {analyze, createCycle, days, mealNames, menuRows, normal, optionsByWeek} from './frutas-analise.mjs?v=1';
import {fruitCycleToOds} from './ods-daher.mjs?v=frutas-1';

const $ = selector => document.querySelector(selector);
const storageKey = 'cardapio-snd:frutas:1';
const escape = value => value.replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const sectionRows = (plan, selected) => selected === 'all'
  ? mealNames.map((_, index) => index).filter(index => menuRows(plan, index).length)
  : [Number(selected)];
const choice = (value, text = value) => `<option value="${escape(value)}">${escape(text)}</option>`;
let activeWeek = 0;
let cycle = restore() ?? createCycle();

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

function save(message) {
  let status = message;
  try {
    localStorage.setItem(storageKey, JSON.stringify(cycle.map(plan => plan.source)));
  } catch {
    status += ' O navegador não conseguiu salvar este ciclo.';
  }
  $('#fruit-status').textContent = status;
}

function setOptions(input, values, first = null, preferred = '') {
  const previous = input.value;
  input.innerHTML = (first ? choice('all', first) : '') + values.map(value => choice(value)).join('');
  const allowed = first ? ['all', ...values] : values;
  input.value = allowed.includes(previous) ? previous : allowed.includes(preferred) ? preferred : allowed[0] ?? '';
  input.disabled = !allowed.length;
}

function renderMeal(title, rows, notes, print = false) {
  if (!rows.length) return '';
  const label = title === mealNames[2] ? 'Opção' : 'Dieta';
  const content = rows.map(([diet, offers, review]) => `<tr>
    <th scope="row">${escape(diet)}</th>
    ${offers.map(value => value
      ? `<td>${value.split('\n').map(line => `<span>${escape(line)}</span>`).join('')}</td>`
      : `<td class="fruit-missing">${review ? 'Conferir' : 'Sem registro'}</td>`).join('')}
  </tr>`).join('');
  const reviews = rows.filter(row => row[2]).map(([diet, , reason, read]) =>
    `<p><strong>${escape(diet)}.</strong> ${escape(reason)}${!print && read?.length
      ? ` Ofertas sem dia confirmado: ${read.map(value => escape(value.replaceAll('\n', ' / '))).join(' · ')}.` : ''}</p>`);
  const foot = [...notes.map(note => `<p>${escape(note)}</p>`), ...reviews];
  return `<section class="fruit-meal">
    <h3 class="fruit-section-title">${escape(title)}</h3>
    <div class="fruit-scroll" ${print ? '' : `tabindex="0" role="region" aria-label="${escape(title)}"`}>
      <table class="fruit-table" aria-label="${escape(title)}">
        <colgroup><col class="fruit-diet-col"><col span="7"></colgroup>
        <thead><tr><th scope="col">${label}</th>${days.map(day => `<th scope="col">${day}</th>`).join('')}</tr></thead>
        <tbody>${content}</tbody>
      </table>
    </div>
    ${foot.length ? `<div class="fruit-notes">${foot.join('')}</div>` : ''}
  </section>`;
}

function renderMenu() {
  const plan = cycle[activeWeek];
  $('#week-title').textContent = `${plan.week}ª semana`;
  $('#week-summary').textContent = `${optionsByWeek[activeWeek].length} modelos disponíveis para esta semana`;
  document.querySelectorAll('[data-week]').forEach(button =>
    button.setAttribute('aria-current', String(Number(button.dataset.week) === activeWeek)));
  $('#source').innerHTML = optionsByWeek[activeWeek].map(item => choice(item.source)).join('');
  $('#source').value = plan.source;
  const meal = $('#menu-meal').value;
  const meals = sectionRows(plan, meal);
  const availableDiets = [...new Set(meals.flatMap(index => menuRows(plan, index).map(row => row[0])))];
  setOptions($('#menu-diet'), availableDiets, 'Todas as dietas e opções');
  const diet = $('#menu-diet').value;
  $('#fruit-menu').innerHTML = meals.map(index => renderMeal(mealNames[index],
    menuRows(plan, index).filter(row => diet === 'all' || diet === row[0]), plan.notes[index] ?? [])).join('') ||
    '<p class="empty">O modelo escolhido não traz essa opção. Consulte outro modelo da semana.</p>';
}

function renderPrint() {
  const weeks = $('#print-period').value === 'week' ? [cycle[activeWeek]] : cycle;
  $('#fruit-print').innerHTML = weeks.flatMap(plan => sectionRows(plan, 'all').map(index => `
    <section class="fruit-print-page">
      <h2>Cardápio de frutas · ${plan.week}ª semana</h2>
      ${renderMeal(mealNames[index], menuRows(plan, index), plan.notes[index] ?? [], true)}
      <p class="fruit-notes">Modelo da planilha: ${escape(plan.source)}.</p>
    </section>`)).join('');
}

function renderAnalysis() {
  const period = $('#analysis-period').value;
  const weeks = period === 'all' ? cycle : [cycle[Number(period)]];
  const meal = Number($('#analysis-meal').value);
  const diets = [...new Set(weeks.flatMap(plan => menuRows(plan, meal).map(row => row[0])))];
  setOptions($('#analysis-diet'), diets, null, normal);
  const diet = $('#analysis-diet').value;
  const hasOptions = weeks.some(plan => menuRows(plan, meal).find(row => row[0] === diet)?.[1]
    .some(value => value.startsWith('Laxante:') || value.startsWith('Constipante:')));
  $('#option-label').hidden = !hasOptions;
  if (!hasOptions) $('#analysis-option').value = '';
  if (!diet) {
    $('#fruit-analysis').innerHTML = '<p class="empty">Os modelos selecionados não trazem essa refeição.</p>';
    return;
  }

  const option = $('#analysis-option').value;
  const {offered, counts, repeats, missing, prep, comparable, alternated} = analyze(weeks, diet, meal, option);
  const total = weeks.length * days.length;
  const pct = count => Math.round(count * 100 / offered);
  const concentration = counts.filter(([, count]) => offered >= 4 && count * 2 > offered);
  const repeatsList = repeats.map(({where, before, shared}) => `${before} → ${where} (${shared.join(', ')})`);
  const missingList = missing.map(({where, reason}) => `${where} · ${reason}`);
  const details = (title, values) => values.length
    ? `<details><summary>${title} (${values.length})</summary><ul>${values.map(value => `<li>${escape(value)}</li>`).join('')}</ul></details>` : '';
  const metric = (value, explanation) => `<div class="fruit-metric"><strong>${value}</strong><small>${explanation}</small></div>`;
  const chart = counts.map(([name, count]) => `<div><span>${name}</span>
    <meter min="0" max="${offered}" value="${count}" aria-label="${name} em ${count} de ${offered} dias"></meter>
    <span>${count} de ${offered} · ${pct(count)}%</span></div>`).join('');
  const issues = [
    ...concentration.map(([name, count]) => `<li><strong>Concentração de ${name.toLowerCase()}.</strong> Aparece em ${count} dos ${offered} dias com fruta identificada. Revise a frequência com o SND usando modelos da mesma dieta.</li>`),
    ...(repeats.length ? [`<li><strong>Repetição em dias seguidos.</strong> ${escape(repeatsList[0])}.</li>`] : []),
    ...(missing.length ? [`<li><strong>Cobertura incompleta.</strong> ${missing.length} de ${total} dias sem oferta confirmada para esta seleção.</li>`] : []),
    ...(prep.length ? [`<li><strong>Preparo a conferir.</strong> ${prep.length} dias com ofertas sem indicação de preparo no texto. Consulte a ficha técnica da dieta.</li>`] : [])
  ];
  $('#fruit-analysis').innerHTML = `<div class="fruit-analysis-main">
    <div class="fruit-metrics">
      ${metric(counts.length, 'Tipos de fruta no período')}
      ${metric(`${offered} de ${total}`, 'Dias com fruta identificada')}
      ${metric(comparable ? `${alternated} de ${comparable}` : '—', 'Pares de dias seguidos com frutas diferentes')}
    </div>
    <div class="fruit-analysis-grid">
      <section class="fruit-report"><h3>Incidência por fruta</h3>
        <p>Cada barra mostra em quantos dias a fruta aparece. Banana-maçã e banana-prata contam como banana. Uma papa pode contar para mais de uma fruta.</p>
        ${chart ? `<div class="fruit-chart">${chart}</div>` : '<p>Nenhuma fruta identificada nesta seleção.</p>'}
      </section>
      <section class="fruit-report"><h3>Pontos para revisar</h3>
        <p>Na alternância, o sistema compara dias consecutivos da mesma refeição e dieta. Conta como repetição quando os dois dias têm uma fruta em comum. Dias sem oferta confirmada interrompem a comparação.</p>
        ${issues.length ? `<ul>${issues.join('')}</ul>` : '<p>Nenhum alerta de frequência, cobertura ou preparo neste recorte.</p>'}
        ${details('Ver os pares com repetição', repeatsList)}
        ${details('Ver dias sem oferta confirmada', missingList)}
        ${details('Ver dias com preparo a conferir', prep)}
        ${hasOptions && !option ? '<p>As duas opções da papa entram juntas neste recorte. Selecione laxante ou constipante para acompanhar apenas essa oferta.</p>' : ''}
      </section>
    </div>
  </div>`;
}

$('#weeks').addEventListener('click', event => {
  const target = event.target.closest('[data-week]');
  if (!target) return;
  activeWeek = Number(target.dataset.week);
  renderMenu();
  renderPrint();
});
document.querySelector('.mode-switch').addEventListener('click', event => {
  const target = event.target.closest('[data-mode]');
  if (!target) return;
  const showAnalysis = target.dataset.mode === 'analysis';
  $('#analysis').hidden = !showAnalysis;
  $('#planner').hidden = showAnalysis;
  document.querySelectorAll('[data-mode]').forEach(button =>
    button.setAttribute('aria-pressed', String(button === target)));
  if (showAnalysis) renderAnalysis();
});
$('#source').addEventListener('change', event => {
  cycle[activeWeek] = optionsByWeek[activeWeek].find(plan => plan.source === event.target.value);
  save('Modelo da semana atualizado.');
  renderMenu();
  renderPrint();
});
for (const id of ['menu-meal', 'menu-diet']) $(`#${id}`).addEventListener('change', renderMenu);
for (const id of ['analysis-period', 'analysis-meal', 'analysis-diet', 'analysis-option'])
  $(`#${id}`).addEventListener('change', renderAnalysis);
$('#generate').addEventListener('click', () => {
  cycle = createCycle(cycle);
  save('Novo ciclo de frutas gerado.');
  renderMenu();
  renderAnalysis();
  renderPrint();
});
$('#print-period').addEventListener('change', renderPrint);
$('#print').addEventListener('click', () => window.print());
$('#export').addEventListener('click', () => {
  const weeks = cycle.map(plan => ({
    week: plan.week, source: plan.source,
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

renderMenu();
renderAnalysis();
renderPrint();
