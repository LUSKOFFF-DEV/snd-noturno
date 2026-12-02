import {catalog} from './catalog.mjs';
import {days, familyNames, mealNames} from './generator.mjs';

const cuts = {
  bovina: {bife: 'Bife bovino', cubos: 'Carne em cubos', 'coxao duro': 'Coxão duro', isca: 'Isca bovina',
    lagarto: 'Lagarto', moido: 'Carne moída'},
  frango: {peito: 'Peito de frango', sobrecoxa: 'Sobrecoxa'},
  peixe: {panga: 'Panga', tilapia: 'Tilápia', 'file de peixe': 'Filé de peixe (espécie sem registro)'}
};
const sideIngredients = {
  Abóbora: /\babobora\b/,
  Abobrinha: /\babobrinha\b/,
  Banana: /\bbanana\b/,
  Batata: /\bbatatas?(?![ -]doce\b)\b/,
  'Batata-doce': /\bbatata[ -]doce\b/,
  'Batata-baroa': /\bbaroa\b/,
  Berinjela: /\bberinjela\b/,
  Brócolis: /\bbrocolis\b/,
  Cenoura: /\bcenoura\b/,
  Chuchu: /\bchuchu\b/,
  'Couve-flor': /\bcouve[ -]flor\b/,
  Ervilha: /\bervilhas?\b/,
  Inhame: /\binhame\b/,
  Mandioca: /\bmandioca\b/,
  Massa: /\b(macarrao|espaguete)\b/,
  Maxixe: /\bmaxixe\b/,
  Palmito: /\bpalmito\b/,
  Milho: /\b(milho|polenta|cuscuz)\b/,
  Pimentão: /\bpiment(ao|oes)\b/,
  Quiabo: /\bquiabo\b/,
  Tomate: /\b(tomate|sugo)\b/,
  Vagem: /\bvagem\b/
};
const plain = text => text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const collator = new Intl.Collator('pt-BR');
const percent = new Intl.NumberFormat('pt-BR', {style: 'percent', maximumFractionDigits: 1});
const formatRate = (count, total) => total ? percent.format(count / total) : '—';
const escape = value => String(value).replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));

export function ingredientsOf(side) {
  const text = plain(side);
  return Object.entries(sideIngredients).filter(([, pattern]) => pattern.test(text)).map(([name]) => name);
}

function countDifferent(rows, key) {
  return new Set(rows.map(row => row[key]).filter(Boolean)).size;
}

function catalogCount(rows) {
  return {dishes: countDifferent(rows, 'dishId'), sides: countDifferent(rows, 'sideId'), soups: countDifferent(rows, 'soupId')};
}

export const catalogSummary = {
  ...catalogCount(catalog),
  sources: countDifferent(catalog, 'source'),
  rows: catalog.length,
  byMeal: Object.keys(mealNames).map(meal => ({meal, ...catalogCount(catalog.filter(row => row.meal === meal))}))
};

function preparationSummary(rows, field) {
  const served = rows.filter(({row}) => row[field]);
  const groups = new Map();
  for (const entry of served) {
    const key = entry.row[field + 'Id'] || plain(entry.row[field]).replace(/\s+\d+\s*g$/, '');
    if (!groups.has(key)) groups.set(key, {label: entry.row[field], occurrences: []});
    groups.get(key).occurrences.push(entry);
  }
  const repeated = [...groups.values()].filter(group => group.occurrences.length > 1)
    .sort((a, b) => b.occurrences.length - a.occurrences.length || collator.compare(a.label, b.label));
  return {total: served.length, distinct: groups.size, extra: served.length - groups.size, repeated};
}

function distribution(rows, labelsOf) {
  const counts = new Map();
  for (const {row, ingredients} of rows) {
    for (const label of new Set(labelsOf(row, ingredients))) counts.set(label, (counts.get(label) ?? 0) + 1);
  }
  return [...counts].map(([label, count]) => ({label, count}))
    .sort((a, b) => b.count - a.count || collator.compare(a.label, b.label));
}

function adjacent(items) {
  return items.slice(1).map((item, index) => [items[index], item]);
}

function rotation(pairs, repeatsOf) {
  const matches = [];
  let total = 0;
  for (const [first, second] of pairs) {
    const repeats = repeatsOf(first, second);
    if (!repeats) continue;
    total++;
    if (repeats.length) matches.push({first, second, labels: repeats});
  }
  return {total, changed: total - matches.length, matches};
}

export function auditMenu(menu, {week = null, meal = 'all'} = {}) {
  const rows = menu.map((row, slot) => ({row, slot, ingredients: ingredientsOf(row.side)}))
    .filter(({row, slot}) => (week === null || Math.floor(slot / 14) === week) && (meal === 'all' || row.meal === meal));
  const groupedMeals = Object.keys(mealNames).map(meal => rows.filter(({row}) => row.meal === meal));
  const sameMealPairs = groupedMeals.flatMap(adjacent);
  const successive = adjacent(rows);
  const dailyPairs = meal === 'all' ? successive.filter(([a, b]) =>
    Math.floor(a.slot / 2) === Math.floor(b.slot / 2)) : [];
  const repeatFamily = (a, b) => a.row.ing === b.row.ing ? [familyNames[a.row.ing]] : [];
  const cutName = row => cuts[row.ing]?.[row.cutId] ?? row.cut;
  return {
    meals: rows.length,
    dish: preparationSummary(rows, 'dish'),
    side: preparationSummary(rows, 'side'),
    soup: preparationSummary(rows, 'soup'),
    families: distribution(rows, row => [familyNames[row.ing]]),
    cuts: distribution(rows, row => [cutName(row)]),
    ingredients: distribution(rows, (_, ingredients) => ingredients),
    unspecified: rows.filter(({ingredients}) => !ingredients.length),
    rotationByMeal: rotation(sameMealPairs, repeatFamily),
    rotationByDay: rotation(dailyPairs, repeatFamily),
    rotationByCut: rotation(successive, (a, b) =>
      a.row.ing === b.row.ing && a.row.cutId === b.row.cutId ? [cutName(a.row)] : []),
    rotationBySide: rotation(successive, (a, b) =>
      a.ingredients.length && b.ingredients.length ? a.ingredients.filter(ingredient => b.ingredients.includes(ingredient)) : null)
  };
}

function occurrence({slot, row}) {
  return `Semana ${Math.floor(slot / 14) + 1}, ${days[Math.floor(slot / 2) % 7].toLowerCase()} (${mealNames[row.meal].toLowerCase()})`;
}

function varietyCard(name, data) {
  const repeat = data.extra === 1 ? '1 ocorrência repetida' : `${data.extra} ocorrências repetidas`;
  return `<div class="variety-card">
    <dt>${name}</dt>
    <dd><strong>${data.distinct}<span>/${data.total}</span></strong><small>${formatRate(data.distinct, data.total)} de variedade</small></dd>
    <dd class="variety-repeat ${data.extra ? 'repeated-note' : ''}">${repeat}</dd>
  </div>`;
}

function chart(title, series, total, description, kind) {
  const bars = items => `<ul class="frequency-list">${items.map(({label, count}) => `<li>
    <span>${escape(label)}</span><span class="bar-value"><strong>${count}</strong> <small>· ${formatRate(count, total)}</small></span>
    <span class="bar-track" aria-hidden="true"><span style="width:${(count / total) * 100}%"></span></span>
  </li>`).join('')}</ul>`;
  const limit = 8;
  return `<section class="analysis-card ${kind}">
    <h3>${title}</h3><p class="analysis-note">${description}</p>
    ${series.length ? bars(series.slice(0, limit)) : '<p class="analysis-empty">Sem grupos identificados neste recorte.</p>'}
    ${series.length > limit ? `<details class="analysis-details"><summary>Ver outros ${series.length - limit} grupos</summary>${bars(series.slice(limit))}</details>` : ''}
  </section>`;
}

function rotationRow(label, data) {
  const detail = data.matches.length
    ? `<details class="analysis-details"><summary>${data.matches.length} ${data.matches.length === 1 ? 'repetição' : 'repetições'}</summary>
      <ul>${data.matches.map(({first, second, labels}) =>
        `<li><strong>${escape(labels.join(', '))}</strong><br>${occurrence(first)} e ${occurrence(second)}</li>`).join('')}</ul></details>`
    : '';
  return `<div class="rotation-row"><dt>${label}</dt><dd><strong>${formatRate(data.changed, data.total)}</strong>
    <span>${data.total ? `${data.changed} de ${data.total}` : 'Sem pares avaliáveis'}</span></dd>${detail ? `<dd class="rotation-detail">${detail}</dd>` : ''}</div>`;
}

export function analysisMarkup(data) {
  if (!data.meals) return '<p class="empty">Gere um ciclo para analisar o cardápio.</p>';
  const repeats = [['Prato principal', data.dish], ['Guarnição', data.side], ['Sopa', data.soup]]
    .flatMap(([name, item]) => item.repeated.map(group =>
      `<li><strong>${name} · ${escape(group.label)}</strong> (${group.occurrences.length} ofertas)
      <ul>${group.occurrences.map(item => `<li>${occurrence(item)}</li>`).join('')}</ul></li>`)).join('');
  const unspecified = data.unspecified.length;
  return `<div class="analysis-content">
    <section aria-labelledby="variety-heading">
      <h3 id="variety-heading" class="analysis-section-heading">Variedade das preparações</h3>
      <dl class="variety-grid">
        ${varietyCard('Pratos principais', data.dish)}
        ${varietyCard('Guarnições', data.side)}
        ${data.soup.total ? varietyCard('Sopas', data.soup) : ''}
      </dl>
      ${repeats ? `<details class="analysis-details repeats"><summary>Ver preparações repetidas</summary><ul>${repeats}</ul></details>` : ''}
    </section>
    <div class="chart-grid">
      <div class="analysis-column">
        ${chart('Incidência de proteínas', data.families, data.meals, 'Participação de cada família no prato principal.', 'protein-chart')}
        ${chart('Cortes e espécies', data.cuts, data.meals, 'Frequência na coluna Carne a retirar. Bifes, cubos e iscas podem agrupar cortes diferentes.', 'cut-chart')}
      </div>
      <div class="analysis-column">
        ${chart('Ingredientes das guarnições', data.ingredients, data.side.total,
          'Frequência nas guarnições. Uma preparação pode entrar em mais de um grupo.', 'side-chart')}
        <section class="analysis-card rotation-card">
        <h3>Rotatividade</h3><p class="analysis-note">Percentual de pares diferentes dentro do período selecionado.</p>
        <dl class="rotation-list">
          ${data.rotationByDay.total ? rotationRow('Proteínas diferentes no mesmo dia', data.rotationByDay) : ''}
          ${rotationRow('Proteínas diferentes em almoços ou jantares seguidos', data.rotationByMeal)}
          ${rotationRow('Cortes diferentes em refeições seguidas', data.rotationByCut)}
          ${rotationRow('Guarnições sem ingrediente em comum em refeições seguidas', data.rotationBySide)}
        </dl>
        </section>
      </div>
    </div>
    ${unspecified ? `<details class="analysis-details unidentified"><summary>${unspecified} ${unspecified === 1 ? 'guarnição sem ingrediente-base identificado' : 'guarnições sem ingrediente-base identificado'}</summary>
      <ul>${data.unspecified.map(item => `<li>${escape(item.row.side)} · ${occurrence(item)}</li>`).join('')}</ul></details>` : ''}
  </div>`;
}

export function catalogMarkup() {
  const {sources, rows, dishes, sides, soups, byMeal} = catalogSummary;
  return `<details class="catalog-details"><summary>Catálogo de referência · ${sources} planilhas</summary>
    <p>${rows} registros de referência das abas de almoço e jantar. Nomes equivalentes foram agrupados. Algumas linhas contribuem somente com guarnição ou sopa.</p>
    <table>
      <thead><tr><th scope="col">Recorte</th><th scope="col">Pratos</th><th scope="col">Guarnições</th><th scope="col">Sopas</th></tr></thead>
      <tbody>
        <tr><th scope="row">Total distinto</th><td>${dishes}</td><td>${sides}</td><td>${soups}</td></tr>
        ${byMeal.map(item => `<tr><th scope="row">${mealNames[item.meal]}</th><td>${item.dishes}</td><td>${item.sides}</td><td>${item.soups || '—'}</td></tr>`).join('')}
      </tbody>
    </table>
    <p>Pratos e guarnições que aparecem nas duas refeições entram uma vez no total.</p>
  </details>`;
}
