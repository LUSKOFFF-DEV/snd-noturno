import {catalog} from './catalog.mjs?v=producao-2';

export const days = ['Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado', 'Domingo'];
export const mealNames = {almoco: 'Almoço', jantar: 'Jantar'};
export const familyNames = {bovina: 'Carne bovina', frango: 'Frango', peixe: 'Peixe'};

const fields = {
  almoco: [['Prato principal', 'dish'], ['Carnes a retirar', 'cut'], ['Substituição', 'sub'],
    ['Guarnição', 'side'], ['Acompanhamento', 'rice', 'beans']],
  jantar: [['Prato principal', 'dish'], ['Carnes a retirar', 'cut'], ['Sopa', 'soup'],
    ['Substituição', 'sub'], ['Guarnição', 'side'], ['Acompanhamento', 'rice']]
};
export const mealFields = fields;

const plain = text => text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const overlap = (a, b) => a.some(value => b.includes(value));
const sourceKey = row => row.source + ':' + row.meal + ':' + row.day;

const ingredients = {
  'batata doce': /batata[ -]doce/, batata: /\bbatata(?![ -]doce)/,
  abóbora: /abobora/, abobrinha: /abobrinha/, cenoura: /cenoura/,
  brócolis: /brocolis/, 'couve-flor': /couve[ -]flor/, couve: /couve(?![ -]flor)/,
  chuchu: /chuchu/, vagem: /vagem/, berinjela: /berinjela/, quiabo: /quiabo/,
  maxixe: /maxixe/, milho: /milho|polenta|cuscuz/, tomate: /tomate|sugo|pomodoro/,
  mandioca: /mandioca|farofa/, inhame: /inhame/, massa: /macarrao|espaguete|panqueca/,
  pimentão: /piment(ao|oes)/, feijão: /feijao/, espinafre: /espinafre/
};

function bases(text) {
  const normalized = plain(text);
  if (normalized.startsWith('ratatouille') && !normalized.includes('(')) {
    return ['abobrinha', 'berinjela', 'tomate', 'pimentão'];
  }
  return Object.entries(ingredients).filter(([, pattern]) => pattern.test(normalized)).map(([name]) => name);
}

function style(text) {
  const normalized = plain(text);
  if (/gratin|crem|pure|estrogono|fricasse|queijo|molho branco/.test(normalized)) return 'cremoso';
  if (/ao molho|ao sugo|ao shoyu|teriyaki|cozidao|pomodoro/.test(normalized)) return 'molho';
  return 'leve';
}

const enrich = row => ({
  ...row, sourceKey: sourceKey(row),
  mainBases: row.dish ? bases(row.dish) : [],
  mainStyle: row.dish ? style(row.dish) : null,
  sideBases: bases(row.side), sideStyle: style(row.side),
  soupBases: row.soup ? bases(row.soup) : [],
  soupStyle: row.soup ? style(row.soup) : null
});
const entries = catalog.map(enrich);
const mainOptions = Object.fromEntries(Object.keys(fields).flatMap(meal =>
  Object.keys(familyNames).map(family => [meal + family, entries.filter(r => r.mainEligible !== false && r.meal === meal && r.ing === family)])));
const soupOptions = entries.filter(row => row.soup);
const starches = ['batata', 'batata doce', 'mandioca', 'inhame', 'milho', 'massa'];
const breastFormats = ['Filé de peito', 'Filé de peito em cubos', 'Filé de peito em iscas'];

function randomize(items, rng) {
  return items.map(item => [rng(), item]).sort((a, b) => a[0] - b[0]).map(([, item]) => item);
}

function rank(items, score, rng) {
  return items.map(item => [score(item) + rng() * 2.6, item]).sort((a, b) => b[0] - a[0]).map(([, item]) => item);
}

// Match the most constrained slots first. An occupied option can be reassigned
// if another slot has no free option, so local choices do not create repetitions.
function uniqueMatch(options, key, rng) {
  const chosen = new Array(options.length);
  const owners = new Map();
  const orders = randomize(options.map((options, slot) => ({slot, count: new Set(options.map(key)).size})), rng)
    .sort((a, b) => a.count - b.count);
  function put(slot, visited) {
    for (const item of options[slot]) {
      const id = key(item);
      if (visited.has(id) || owners.has(id)) continue;
      owners.set(id, slot);
      chosen[slot] = item;
      return true;
    }
    for (const item of options[slot]) {
      const id = key(item);
      if (visited.has(id)) continue;
      visited.add(id);
      if (put(owners.get(id), visited)) {
        owners.set(id, slot);
        chosen[slot] = item;
        return true;
      }
    }
    return false;
  }
  return orders.every(({slot}) => put(slot, new Set())) ? chosen : null;
}

function familyPlan(rng) {
  const first = rng() < 0.5 ? 0 : 1;
  const families = ['frango', 'bovina'];
  return Array.from({length: 28}, (_, day) => {
    const lunch = (day + first) % 2;
    return [day % 7 === 2 ? 'peixe' : families[lunch], families[1 - lunch]];
  }).flat();
}

function avoidRepeatedCuts(mains, options, rng) {
  const used = new Set(mains.map(row => row.dishId));
  for (let slot = 0; slot < mains.length; slot += 2) {
    const dinner = (slot + 55) % 56;
    if (!sameCut(mains[slot], mains[dinner])) continue;
    const slots = randomize([slot, dinner], rng);
    let changed = false;
    for (const index of slots) {
      const current = mains[index];
      const replacement = options[index].find(row => row.cutId !== current.cutId && !used.has(row.dishId));
      if (!replacement) continue;
      used.delete(current.dishId);
      used.add(replacement.dishId);
      mains[index] = replacement;
      changed = true;
      break;
    }
    if (!changed) return false;
  }
  return true;
}

const sameCut = (a, b) => a.ing === b.ing && a.cutId === b.cutId;

const sideFits = (main, side) => !overlap(main.mainBases, side.sideBases) &&
  !(main.mainStyle === 'cremoso' && side.sideStyle === 'cremoso');

function soupFits(main, side, soup) {
  if (overlap(main.mainBases, soup.soupBases) || overlap(side.sideBases, soup.soupBases)) return false;
  if (soup.soupStyle === 'cremoso' && (main.mainStyle === 'cremoso' || side.sideStyle === 'cremoso')) return false;
  if (soup.soupId === 'canja' && main.ing === 'frango') return false;
  return true;
}

function sideScore(main, side) {
  const matched = Number(side.sourceKey === main.sourceKey) * 5;
  const sharedRecipe = Number(side.dishId === main.dishId) * 2;
  const sameMeal = Number(side.meal === main.meal) * 0.45;
  const lighter = Number(side.sideBases.some(base => !starches.includes(base))) * 0.45;
  const lessStarch = Number(!overlap(side.sideBases, starches)) * 0.35;
  return matched + sharedRecipe + sameMeal + lighter + lessStarch;
}

function merge(main, side, soup) {
  return {...main, side: side.side, sideId: side.sideId, sideBases: side.sideBases, sideStyle: side.sideStyle,
    sideSource: side.source, sideMeal: side.meal, sideDay: side.day,
    ...(soup ? {soup: soup.soup, soupId: soup.soupId, soupBases: soup.soupBases, soupStyle: soup.soupStyle,
      soupSource: soup.source, soupDay: soup.day} : {})};
}

function menuScore(menu) {
  let score = 0;
  for (let day = 0; day < 28; day++) {
    for (let meal = 0; meal < 2; meal++) {
      const row = menu[day * 2 + meal];
      const sourcesMatch = row.source === row.sideSource && row.meal === row.sideMeal && row.day === row.sideDay;
      if (sourcesMatch) score += 1.5;
      if (row.day === day % 7) score += 0.75;
      if (row.soupSource === row.source && row.soupDay === row.day) score += 0.25;
      const prev = menu.slice(((day + 27) % 28) * 2, ((day + 27) % 28) * 2 + 2);
      if (prev.some(p => p.ing === row.ing && p.cutId === row.cutId)) score -= 2;
    }
  }
  return score;
}

function propose(rng) {
  const plan = familyPlan(rng);
  const options = plan.map((family, slot) => {
    const day = Math.floor(slot / 2) % 7;
    const meal = slot % 2 ? 'jantar' : 'almoco';
    return rank(mainOptions[meal + family], row => {
      const matchesDay = Number(row.day === day);
      const alternate = row.ing === 'frango' ? /patinho|alcatra/.test(plain(row.sub)) : /peito|sobrecoxa/.test(plain(row.sub));
      return matchesDay * 1.8 + Number(alternate) * 0.55;
    }, rng);
  });
  const mains = uniqueMatch(options, row => row.dishId, rng);
  if (!mains || !avoidRepeatedCuts(mains, options, rng)) return null;

  const lunches = mains.filter((_, slot) => slot % 2 === 0);
  const dinners = mains.filter((_, slot) => slot % 2 === 1);
  const lunchSides = uniqueMatch(lunches.map(main => rank(entries.filter(side => sideFits(main, side)),
    side => sideScore(main, side), rng)), side => side.sideId, rng);
  if (!lunchSides) return null;
  const used = new Set(lunchSides.map(side => side.sideId));
  const dinnerSides = uniqueMatch(dinners.map((main, index) => {
    const nearby = [...lunchSides[index].sideBases, ...lunchSides[(index + 1) % 28].sideBases];
    return rank(entries.filter(side => !used.has(side.sideId) && !overlap(side.sideBases, nearby) && sideFits(main, side)),
      side => sideScore(main, side), rng);
  }), side => side.sideId, rng);
  if (!dinnerSides) return null;
  const soups = uniqueMatch(dinners.map((main, index) => rank(soupOptions.filter(soup => soupFits(main, dinnerSides[index], soup)),
    soup => Number(soup.sourceKey === main.sourceKey) * 4, rng)), soup => soup.soupId, rng);
  if (!soups) return null;
  return lunches.flatMap((main, day) => [merge(main, lunchSides[day]), merge(dinners[day], dinnerSides[day], soups[day])]);
}

export function validate(menu) {
  if (!Array.isArray(menu) || menu.length !== 56 || menu.some(row => !row?.dishId)) return false;
  if (new Set(menu.map(row => row.dishId)).size !== 56 ||
      new Set(menu.map(row => row.sideId)).size !== 56 ||
      new Set(menu.filter(row => row.soup).map(row => row.soupId)).size !== 28) return false;
  return menu.every((row, index) => {
    const previous = menu[(index + 55) % 56];
    const fieldList = fields[row.meal];
    const lastDaySameMeal = menu[(index + 54) % 56];
    const expectedMeal = index % 2 ? 'jantar' : 'almoco';
    const sameDayDinner = menu[index + 1];
    const fishDay = index % 14 === 4;
    return row.meal === expectedMeal && (row.ing === 'peixe') === fishDay &&
      row.ing !== lastDaySameMeal.ing && (expectedMeal === 'jantar' || row.ing !== sameDayDinner.ing) &&
      !sameCut(row, previous) && !overlap(row.sideBases, previous.sideBases) &&
      sideFits(row, row) && (row.meal !== 'jantar' || soupFits(row, row, row)) &&
      fieldList.every(([, ...keys]) => keys.every(key => typeof row[key] === 'string' && row[key].trim()));
  });
}

export function generate(rng = Math.random) {
  let best = null;
  let score = -Infinity;
  for (let attempt = 0; attempt < 8 || (!best && attempt < 24); attempt++) {
    const menu = propose(rng);
    if (!menu || !validate(menu) || !breastFormats.every(cut => menu.some(row => row.cut === cut))) continue;
    const value = menuScore(menu);
    if (value > score) {
      best = menu;
      score = value;
    }
  }
  return best;
}

export function replaceMeal(menu, slot, rng = Math.random) {
  const current = menu[slot];
  const usedDishes = new Set(menu.map(row => row.dishId));
  const usedSides = new Set(menu.filter((_, i) => i !== slot).map(row => row.sideId));
  const usedSoups = new Set(menu.filter((_, i) => i !== slot).map(row => row.soupId));
  const neighbors = [menu[(slot + 55) % 56], menu[(slot + 1) % 56]];
  const nearby = neighbors.flatMap(row => row.sideBases);
  const lastOfFormat = breastFormats.includes(current.cut) && !menu.some((row, i) => i !== slot && row.cut === current.cut);
  const options = rank(mainOptions[current.meal + current.ing].filter(row =>
    !usedDishes.has(row.dishId) && (!lastOfFormat || row.cut === current.cut) &&
    !neighbors.some(neighbor => sameCut(row, neighbor))),
    row => Number(row.day === Math.floor(slot / 2) % 7) + Number(row.cutId !== current.cutId), rng);
  for (const main of options) {
    const sides = rank(entries.filter(side => !usedSides.has(side.sideId) && !overlap(side.sideBases, nearby) && sideFits(main, side)),
      side => sideScore(main, side), rng);
    for (const side of sides) {
      const soup = current.soup
        ? rank(soupOptions.filter(soup => !usedSoups.has(soup.soupId) && soupFits(main, side, soup)),
          soup => Number(soup.sourceKey === main.sourceKey) * 4, rng)[0]
        : null;
      if (current.soup && !soup) continue;
      const updated = [...menu];
      updated[slot] = merge(main, side, soup);
      return updated;
    }
  }
  return null;
}
