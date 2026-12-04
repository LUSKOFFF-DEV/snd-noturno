import {saladPairs} from './saladas-catalogo.mjs?v=1';

export const days = ['Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado', 'Domingo'];
export const diets = ['7 – Normal', '7C – Branda'];
const dayCount = days.length * 4;
const ingredientNames = {
  'Abacaxi': /abacaxi/, 'Abobrinha': /abobrinha/, 'Acelga': /acelga/, 'Agrião': /agriao/,
  'Alface': /alface/, 'Azeitona': /azeitonas?/, 'Berinjela': /berinjela/, 'Beterraba': /beterraba/,
  'Broto de feijão': /broto de feijao/, 'Castanha': /castanhas?/, 'Cenoura': /cenoura/,
  'Chicória': /chicoria/, 'Chuchu': /chuchu/, 'Couve': /couve/, 'Feijão': /feijao/,
  'Granola': /granola/, 'Grão-de-bico': /grao-de-bico/, 'Laranja': /laranja/,
  'Lentilha': /lentilha/, 'Maçã': /maca/, 'Manga': /manga/, 'Mix de folhas': /mix de folhas/,
  'Morango': /morango/, 'Palmito': /palmito/, 'Pepino': /pepino/, 'Pimentão': /piment(?:ao|oes)/,
  'Rabanete': /rabanete/, 'Repolho': /repolho/, 'Rúcula': /rucula/, 'Tomate': /tomate/,
  'Uva-passa': /passas?/, 'Vagem': /vagem/,
};
const fold = text => text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
const ingredientPatterns = Object.entries(ingredientNames)
  .map(([name, expression]) => [name, new RegExp(`\\b(?:${expression.source})\\b`)]);
const reviewBranda = /^(?:Berinjela|Chuchu com salsa|Repolho com cheiro-verde|Repolho roxo)$/i;

function extractIngredients(title) {
  const text = fold(title.split('. Se faltar')[0]).replace('broto de feijao', 'broto_de_feijao');
  return ingredientPatterns.filter(([name, pattern]) =>
    name === 'Broto de feijão' ? pattern.test(text.replaceAll('_', ' ')) : pattern.test(text))
    .map(([name]) => name);
}

export const catalog = saladPairs.map(names => ({
  id: names.join('\n'), names, ingredients: names.map(extractIngredients), review: reviewBranda.test(names[1]),
}));
const byId = new Map(catalog.map(pair => [pair.id, pair]));

export function readCycle(ids) {
  if (!Array.isArray(ids) || ids.length !== dayCount) return null;
  const pairs = ids.map(id => byId.get(id));
  return pairs.every(Boolean) && new Set(pairs.map(pair => pair.names[0])).size === dayCount ? pairs : null;
}

const shared = (a, b) => a.filter(item => b.includes(item));
const when = day => `Semana ${Math.floor(day / days.length) + 1}, ${days[day % days.length].toLowerCase()}`;

export function analyze(cycle, diet, week = null) {
  const first = week === null ? 0 : week * days.length;
  const end = week === null ? cycle.length : Math.min(first + days.length, cycle.length);
  const recipes = new Map();
  const ingredients = new Map();
  const close = [];
  const reviews = [];
  const weekly = new Map();

  for (let day = first; day < end; day += 1) {
    const pair = cycle[day];
    const recipe = pair.names[diet];
    const weekNumber = Math.floor(day / days.length) + 1;
    if (!weekly.has(weekNumber)) weekly.set(weekNumber, new Set());
    weekly.get(weekNumber).add(recipe);
    if (!recipes.has(recipe)) recipes.set(recipe, []);
    recipes.get(recipe).push(when(day));
    for (const ingredient of pair.ingredients[diet]) {
      ingredients.set(ingredient, (ingredients.get(ingredient) ?? 0) + 1);
    }
    if (diet === 1 && pair.review) reviews.push(`${when(day)} · ${recipe}`);

    for (let gap = 1; gap <= 3 && day - gap >= first; gap += 1) {
      const earlier = cycle[day - gap];
      const common = shared(pair.ingredients[diet], earlier.ingredients[diet]);
      const sameRecipe = recipe === earlier.names[diet];
      if (common.length || sameRecipe) close.push({first: when(day - gap), second: when(day), gap, common, recipe: sameRecipe ? recipe : ''});
    }
  }

  const rank = (a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'pt-BR');
  const ingredientCounts = [...ingredients].sort(rank);
  const repeatRecipes = [...recipes].filter(([, dates]) => dates.length > 1)
    .sort((a, b) => rank([a[0], a[1].length], [b[0], b[1].length]));
  return {
    offers: end - first, distinct: recipes.size, ingredientCounts,
    adjacent: close.filter(item => item.gap === 1),
    nearby: close.filter(item => item.gap > 1),
    repeatRecipes, reviews, weeks: [...weekly].map(([week, set]) => [week, set.size]),
  };
}

const pairPenalty = [0, 85, 29, 13];

function closeness(a, b, gap) {
  let penalty = 0;
  for (const diet of [0, 1]) {
    penalty += shared(a.ingredients[diet], b.ingredients[diet]).length * pairPenalty[gap];
    if (a.names[diet] === b.names[diet]) penalty += pairPenalty[gap] * 2;
  }
  return penalty;
}

function varietyPenalty(pair, recipes, ingredients) {
  let penalty = pair.review ? 24 : 0;
  for (const diet of [0, 1]) {
    penalty += (recipes[diet].get(pair.names[diet]) ?? 0) * 14;
    for (const item of pair.ingredients[diet]) penalty += (ingredients[diet].get(item) ?? 0) * 1.7;
  }
  return penalty;
}

function remember(pair, recipes, ingredients) {
  for (const diet of [0, 1]) {
    const title = pair.names[diet];
    recipes[diet].set(title, (recipes[diet].get(title) ?? 0) + 1);
    for (const item of pair.ingredients[diet]) ingredients[diet].set(item, (ingredients[diet].get(item) ?? 0) + 1);
  }
}

export function generateSalads(previous = null, week = null, random = Math.random) {
  const fixed = previous ? previous.map((pair, day) => week !== null && Math.floor(day / days.length) !== week ? pair : null) : Array(dayCount).fill(null);
  let best = null;
  let lowest = Infinity;

  for (let attempt = 0; attempt < 24; attempt += 1) {
    const cycle = [...fixed];
    const recipes = [new Map(), new Map()];
    const ingredients = [new Map(), new Map()];
    fixed.filter(Boolean).forEach(pair => remember(pair, recipes, ingredients));
    let score = 0;
    for (let day = 0; day < dayCount; day += 1) {
      if (cycle[day]) continue;
      const neighbors = [];
      for (let gap = 1; gap <= 3; gap += 1) {
        if (cycle[day - gap]) neighbors.push([cycle[day - gap], gap]);
        if (cycle[day + gap]) neighbors.push([cycle[day + gap], gap]);
      }
      let selected = null;
      let bestRank = Infinity;
      let selectedCost = 0;
      for (const pair of catalog) {
        if (recipes[0].has(pair.names[0]) || pair.names[0] === previous?.[day]?.names[0]) continue;
        const cost = neighbors.reduce((sum, [neighbor, gap]) => sum + closeness(pair, neighbor, gap), 0)
          + varietyPenalty(pair, recipes, ingredients);
        const rank = cost + random() * (14 + attempt * 1.4);
        if (rank < bestRank) {
          selected = pair;
          bestRank = rank;
          selectedCost = cost;
        }
      }
      if (!selected) return null;
      cycle[day] = selected;
      score += selectedCost;
      remember(selected, recipes, ingredients);
    }
    if (score < lowest) {
      lowest = score;
      best = cycle;
    }
  }
  return best;
}
