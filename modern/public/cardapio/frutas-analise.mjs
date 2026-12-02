import {fruitPlans} from './frutas-catalogo.mjs?v=2';

export const days = ['Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado', 'Domingo'];
export const mealNames = ['Fruta do café da manhã', 'Sobremesa do jantar', 'Opções de fruta · almoço/colação'];
export const normal = '7 - Normal';
export const menuRows = (plan, meal) => meal === 2 ? plan.extra ?? [] : plan.meals[meal];

const fruitNames = {
  abacate: 'Abacate', abacaxi: 'Abacaxi', acerola: 'Acerola', ameixa: 'Ameixa', banana: 'Banana',
  goiaba: 'Goiaba', kiwi: 'Kiwi', laranja: 'Laranja', maca: 'Maçã', mamao: 'Mamão', manga: 'Manga',
  melancia: 'Melancia', melao: 'Melão', morango: 'Morango', pera: 'Pera', uva: 'Uva'
};
const fruitPattern = /\b(?:banana[- ]maca|acerola|abac(?:axi|ate)|ameixa|banana|goiaba|kiwi|laranja|maca|mamao|manga|melancia|melao|morango|pera|uva)\b/g;
const key = text => text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
const familyCache = new Map();

export function fruitFamilies(text) {
  if (!familyCache.has(text)) {
    const names = [...key(text).matchAll(fruitPattern)].map(match => fruitNames[match[0].split(/[- ]/)[0]]);
    familyCache.set(text, [...new Set(names)]);
  }
  return familyCache.get(text);
}

const optionText = (value, option) => option ? value.split('\n').find(line => line.startsWith(option + ':')) ?? '' : value;

export function analyze(weeks, diet, meal, option = '') {
  const occurrences = new Map();
  const repeats = [];
  const missing = [];
  const prep = [];
  const recent = new Map();
  const weekly = [];
  const comparisons = {adjacent: 0, nearby: 0};

  for (const plan of weeks) {
    const row = menuRows(plan, meal).find(entry => entry[0] === diet);
    const weekFamilies = new Set();
    let offered = 0;
    for (let day = 0; day < days.length; day += 1) {
      const value = optionText(row?.[1][day] ?? '', option);
      const families = fruitFamilies(value);
      const dayId = (plan.week - 1) * days.length + day;
      const where = `Semana ${plan.week}, ${days[day].toLowerCase()}`;
      if (!families.length) {
        missing.push({where, reason: row?.[2] ?? (row ? 'Sem oferta de fruta confirmada.' : 'Dieta ou opção sem oferta nesta refeição.')});
        continue;
      }
      if (/^[67](?:c)?$/i.test(diet) && !/cortad|picad|amassad|sem casca|em pedaç|cozid/i.test(value)) prep.push(where);
      if (diet === 'Líquida completa' && value.split('\n').some(line => !/coad|peneir|filtrad/i.test(line))) prep.push(where);
      offered += 1;
      for (const family of families) {
        weekFamilies.add(family);
        if (!occurrences.has(family)) occurrences.set(family, []);
        occurrences.get(family).push(where);
      }
      for (let gap = 1; gap <= 3; gap += 1) {
        const earlier = recent.get(dayId - gap);
        if (!earlier) continue;
        comparisons[gap === 1 ? 'adjacent' : 'nearby'] += 1;
        const shared = families.filter(family => earlier.families.includes(family));
        if (shared.length) repeats.push({where, before: earlier.where, gap, shared});
      }
      recent.set(dayId, {where, families});
    }
    weekly.push({week: plan.week, offered, kinds: weekFamilies.size});
  }
  const counts = [...occurrences].map(([name, dates]) => [name, dates.length])
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'pt-BR'));
  return {offered: recent.size, counts, occurrences, weekly, repeats, comparisons, missing, prep};
}

export function sameDayMatches(weeks, diet) {
  const matches = [];
  for (const plan of weeks) {
    const values = [0, 1].map(meal => menuRows(plan, meal).find(row => row[0] === diet)?.[1]);
    days.forEach((day, index) => {
      const breakfast = fruitFamilies(values[0]?.[index] ?? '');
      const dinner = fruitFamilies(values[1]?.[index] ?? '');
      const shared = dinner.filter(family => breakfast.includes(family));
      if (shared.length) matches.push({where: `Semana ${plan.week}, ${day.toLowerCase()}`, shared});
    });
  }
  return matches;
}

const coverage = plan => plan.meals.flat().filter(row => row[1].every(Boolean)).length;
const signature = plan => JSON.stringify([plan.meals, plan.extra, plan.notes]);

export const optionsByWeek = Array.from({length: 4}, (_, index) => fruitPlans.filter(plan => plan.week === index + 1)
  .sort((a, b) => coverage(b) - coverage(a)));

function distinctPlans(plans) {
  const used = new Set();
  return plans.filter(plan => {
    const id = signature(plan);
    if (used.has(id)) return false;
    used.add(id);
    return true;
  });
}

const candidatesByWeek = optionsByWeek.map(options => distinctPlans(options));

function cycleScore(cycle) {
  const metrics = [0, 1].map(meal => analyze(cycle, normal, meal));
  const adjacent = metrics.reduce((sum, item) => sum + item.repeats.filter(pair => pair.gap === 1).length, 0);
  const short = metrics.reduce((sum, item) => sum + item.repeats.filter(pair => pair.gap > 1).length, 0);
  const variety = metrics.reduce((sum, item) => sum + item.counts.length, 0);
  const concentration = metrics.reduce((sum, item) =>
    sum + item.counts.reduce((total, [, count]) => total + count ** 2, 0), 0);
  return [adjacent, sameDayMatches(cycle, normal).length, short, -variety, concentration,
    -cycle.reduce((sum, plan) => sum + coverage(plan), 0)];
}

function compare(a, b) {
  for (let index = 0; index < a.length; index += 1) {
    if (a[index] !== b[index]) return a[index] - b[index];
  }
  return 0;
}

export function createCycle(previous = []) {
  const choices = candidatesByWeek.map(options => options.filter(plan => coverage(plan) >= coverage(options[0]) - 2));
  const previousSignatures = previous.map(signature);
  let best;
  let bestScore;
  for (const first of choices[0]) for (const second of choices[1]) {
    for (const third of choices[2]) for (const fourth of choices[3]) {
      const cycle = [first, second, third, fourth];
      if (cycle.every((plan, index) => signature(plan) === previousSignatures[index])) continue;
      const score = cycleScore(cycle);
      if (!best || compare(score, bestScore) < 0) {
        best = cycle;
        bestScore = score;
      }
    }
  }
  return best ?? previous;
}

export function replaceWeek(cycle, index) {
  const current = cycle[index];
  const alternatives = candidatesByWeek[index].filter(plan => signature(plan) !== signature(current));
  if (!alternatives.length) return null;
  const floor = coverage(alternatives[0]) - 2;
  let best;
  let bestScore;
  for (const plan of alternatives.filter(candidate => coverage(candidate) >= floor)) {
    const proposed = cycle.with(index, plan);
    const score = cycleScore(proposed);
    if (!best || compare(score, bestScore) < 0) {
      best = proposed;
      bestScore = score;
    }
  }
  return best;
}
