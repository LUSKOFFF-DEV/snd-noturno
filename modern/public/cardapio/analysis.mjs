import {catalog} from './catalog.mjs?v=producao-2';
import {days, familyNames, mealNames} from './generator.mjs?v=producao-2';

const sideIngredients = {
  Arroz: /\barroz\b/,
  Abóbora: /\babobora\b/,
  Abobrinha: /\babobrinha\b/,
  Banana: /\bbanana\b/,
  Batata: /\bbatatas?(?![ -](?:doce|baroa)\b)\b/,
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
  Massa: /\b(macarrao|espaguete|massa|padre-nosso)\b/,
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

export function ingredientsOf(label = '') {
  const text = plain(label ?? '');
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
  const cutName = row => row.cut;
  const sideRotation = rotation(successive, (a, b) =>
    a.ingredients.length && b.ingredients.length ? a.ingredients.filter(ingredient => b.ingredients.includes(ingredient)) : null);
  return {
    meals: rows.length,
    selectedMeal: meal,
    successiveCount: successive.length,
    reviews: reviewMenu(groupedMeals),
    byMeal: groupedMeals.filter(group => group.length).map(group => ({
      meal: group[0].row.meal, total: group.length,
      families: distribution(group, row => [familyNames[row.ing]])
    })),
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
      cutName(a.row) === cutName(b.row) ? [cutName(a.row)] : []),
    rotationBySide: sideRotation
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

const readableList = new Intl.ListFormat('pt-BR');
const starches = new Set(['Arroz', 'Batata', 'Batata-doce', 'Batata-baroa', 'Inhame', 'Mandioca', 'Massa', 'Milho']);
const withSauce = value => /\b(?:molho|creme|sugo|pomodoro|fricasse|estrogonofe)\b/.test(plain(value));

function reviewMenu(groups) {
  const reviews = [];
  const rows = groups.flat().sort((a, b) => a.slot - b.slot);
  const overlaps = [];
  const stacked = [];
  for (const entry of rows) {
    const {row, ingredients} = entry;
    const parts = [['no prato', ingredientsOf(row.dish)], ['na guarnição', ingredients], ['na sopa', ingredientsOf(row.soup)]];
    const repeated = [...new Set(parts.flatMap(([, values]) => values))].flatMap(ingredient => {
      const matches = parts.filter(([, values]) => values.includes(ingredient)).map(([label]) => label);
      return matches.length > 1 ? [`${ingredient} ${readableList.format(matches)}`] : [];
    });
    if (repeated.length) overlaps.push({entry, lines: repeated});
    const sides = ingredients.filter(value => starches.has(value));
    const soups = parts[2][1].filter(value => starches.has(value));
    if (row.meal === 'jantar' && /\barroz\b/.test(plain(row.rice ?? '')) && sides.length && soups.length) {
      stacked.push({entry, lines: [`Guarnição com ${sides.join(', ')} · sopa com ${soups.join(', ')} · arroz no acompanhamento`]});
    }
  }
  if (overlaps.length) reviews.push({
    title: 'Ingrediente repetido na mesma refeição', count: overlaps.length,
    action: 'Confira as combinações abaixo. Quando a repetição for confirmada na ficha técnica, revise primeiro a guarnição ou a sopa.',
    cases: overlaps
  });
  if (stacked.length) reviews.push({
    title: 'Jantar com arroz e outras duas bases amiláceas', count: stacked.length,
    action: 'Há uma base amilácea na guarnição e outra na sopa, além do arroz. Confira a porção nas fichas e avalie uma guarnição de hortaliças se quiser variar a composição.',
    cases: stacked
  });

  for (const group of groups.filter(g => g.length >= 4)) {
    const shift = mealNames[group[0].row.meal];
    const [family] = distribution(group, row => [familyNames[row.ing]]);
    if (family.count > group.length / 2) {
      reviews.push({
        title: `${family.label} predomina no ${shift.toLowerCase()}`, count: family.count, total: group.length,
        action: 'Confira se essa concentração é intencional no turno. Use a distribuição por refeição para comparar o almoço com o jantar.',
        cases: group.filter(({row}) => familyNames[row.ing] === family.label).map(entry => ({entry, lines: [entry.row.dish]}))
      });
    }
    const sauces = group.filter(({row}) => withSauce(row.dish));
    if (group.length >= 5 && sauces.length / group.length >= 0.6) {
      reviews.push({
        title: `Predomínio de molhos ou cremes no ${shift.toLowerCase()}`, count: sauces.length, total: group.length,
        action: 'A indicação vem do nome dos pratos. Confira as fichas e avalie alternar algumas dessas ofertas com opções assadas ou grelhadas da mesma família.',
        cases: sauces.map(entry => ({entry, lines: [entry.row.dish]}))
      });
    }
    const [base] = distribution(group, (_, ingredients) => ingredients);
    if (base && base.count >= 3 && base.count / group.length >= 1 / 3) {
      reviews.push({
        title: `${base.label} frequente nas guarnições do ${shift.toLowerCase()}`, count: base.count, total: group.length,
        action: 'As receitas podem ter nomes diferentes e repetir o mesmo ingrediente. Confira os dias e avalie trocar a base de algumas guarnições.',
        cases: group.filter(({ingredients}) => ingredients.includes(base.label)).map(entry => ({entry, lines: [entry.row.side]}))
      });
    }
  }
  return reviews;
}

function reviewMarkup(reviews) {
  if (!reviews.length) return '<p class="review-clear">O recorte não apresentou os sinais de revisão verificados pelo painel.</p>';
  return `<div class="review-grid">${reviews.map(({title, count, total, action, cases}) => `<article class="review-card">
    <div class="review-head"><h4>${escape(title)}</h4><strong>${count}${total ? `/${total}` : ''}</strong></div>
    <p class="review-count">${count} ${count === 1 ? 'refeição' : 'refeições'}${total ? ` de ${total} no turno` : ' no recorte'}</p>
    <p>${escape(action)}</p>
    <details class="analysis-details"><summary>Ver dias e preparações</summary>
      <ul>${cases.map(({entry, lines}) => `<li><strong>${occurrence(entry)}</strong><br>${lines.map(escape).join('<br>')}</li>`).join('')}</ul>
    </details>
  </article>`).join('')}</div>`;
}

function rotationRow(label, hint, data) {
  const detail = data.matches.length
    ? `<details class="analysis-details"><summary>Ver onde repetiu</summary>
      <ul>${data.matches.map(({first, second, labels}) =>
        `<li><strong>${escape(labels.join(', '))}</strong><br>${occurrence(first)} e ${occurrence(second)}</li>`).join('')}</ul></details>`
    : '';
  const result = data.total
    ? `Mudou em ${data.changed} de ${data.total} comparações · ${data.matches.length} ${data.matches.length === 1 ? 'repetição' : 'repetições'}`
    : 'Sem comparações suficientes neste recorte';
  return `<div class="rotation-example"><h4>${label}</h4><p class="analysis-note">${hint}</p><p><strong>${result}</strong></p>${detail}</div>`;
}

function shiftSummary(groups) {
  return `<div class="rotation-profile">${groups.map(({meal, total, families}) => `<div><strong>${mealNames[meal]}</strong>
    <span>${families.map(({label, count}) => `${count} ${escape(label.toLocaleLowerCase('pt-BR'))}`).join(' · ')} / ${total} refeições</span></div>`).join('')}</div>`;
}

export function analysisMarkup(data) {
  if (!data.meals) return '<p class="empty">Gere um ciclo para analisar o cardápio.</p>';
  const repeats = [['Prato principal', data.dish], ['Guarnição', data.side], ['Sopa', data.soup]]
    .flatMap(([name, item]) => item.repeated.map(group =>
      `<li><strong>${name} · ${escape(group.label)}</strong> (${group.occurrences.length} ofertas)
      <ul>${group.occurrences.map(item => `<li>${occurrence(item)}</li>`).join('')}</ul></li>`)).join('');
  const unspecified = data.unspecified.length;
  return `<div class="analysis-content">
    <section class="review-section" aria-labelledby="review-heading">
      <h3 id="review-heading" class="analysis-section-heading">Pontos para revisar</h3>
      <p class="analysis-note">A análise lê os nomes das preparações. Os alertas orientam a conferência das fichas técnicas, das porções e da composição da refeição.</p>
      ${reviewMarkup(data.reviews)}
    </section>
    <section class="analysis-card rotation-card" aria-labelledby="rotation-heading">
      <h3 id="rotation-heading">Como as opções se alternam</h3>
      <p class="analysis-note">Cada comparação responde a uma pergunta. Uma receita pode aparecer só uma vez e, ainda assim, repetir o corte ou o ingrediente em outros dias.</p>
      ${shiftSummary(data.byMeal)}
      <div class="rotation-examples">
        ${data.selectedMeal === 'all' ? rotationRow('Almoço × jantar no mesmo dia',
          'Exemplo: segunda no almoço e segunda no jantar. Compara a família da proteína.', data.rotationByDay) : ''}
        ${rotationRow('Dias seguidos no mesmo turno',
          'Exemplo: almoço de segunda e almoço de terça. O jantar é comparado separadamente, quando incluído no filtro.', data.rotationByMeal)}
        ${rotationRow('Cortes entre refeições seguidas',
          data.selectedMeal === 'all' ? 'Segue a ordem do serviço, do almoço para o jantar e do jantar para o almoço seguinte.' :
            'Compara o corte com o do próximo dia deste turno.', data.rotationByCut)}
        ${rotationRow('Ingredientes das guarnições em sequência',
          `Compara a próxima refeição exibida. ${data.successiveCount - data.rotationBySide.total} comparações ficaram sem classificação por falta de ingrediente identificado em um dos itens.`,
          data.rotationBySide)}
      </div>
    </section>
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
        ${chart('Cortes e espécies', data.cuts, data.meals, 'Frequência dos cortes e formatos na linha Carnes a retirar.', 'cut-chart')}
      </div>
      <div class="analysis-column">
        ${chart('Ingredientes das guarnições', data.ingredients, data.side.total,
          'Frequência nas guarnições. Uma preparação pode entrar em mais de um grupo.', 'side-chart')}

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
