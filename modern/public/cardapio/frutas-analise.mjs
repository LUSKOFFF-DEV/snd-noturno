import {fruitPlans} from './frutas-catalogo.mjs?v=1';

export const days = ['Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado', 'Domingo'];
export const mealNames = ['Fruta do café da manhã', 'Sobremesa do jantar', 'Opções de fruta · almoço/colação'];
export const normal = '7 - Normal';
export const menuRows = (plan, meal) => meal === 2 ? plan.extra ?? [] : plan.meals[meal];

const fruitNames = {
  abacate: 'Abacate', abacaxi: 'Abacaxi', acerola: 'Acerola', ameixa: 'Ameixa', banana: 'Banana',
  goiaba: 'Goiaba', kiwi: 'Kiwi', laranja: 'Laranja', maca: 'Maçã', mamao: 'Mamão', manga: 'Manga',
  melancia: 'Melancia', melao: 'Melão', morango: 'Morango', pera: 'Pera', uva: 'Uva'
};
const fruitPattern = /\b(?:banana maca|acerola|abac(?:axi|ate)|ameixa|banana|goiaba|kiwi|laranja|maca|mamao|manga|melancia|melao|morango|pera|uva)\b/g;
const key = text => text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

export function fruitFamilies(text, option = '') {
  const lines = text.split('\n');
  const selected = option ? lines.filter(line => line.startsWith(option + ':')) : lines;
  const normalized = key(selected.join(' '));
  return [...new Set([...normalized.matchAll(fruitPattern)].map(match => fruitNames[match[0].split(' ')[0]]))];
}

const optionText = (value, option) => option ? value.split('\n').find(line => line.startsWith(option + ':')) ?? '' : value;

export function analyze(weeks, diet, meal, option = '') {
  const counts = new Map();
  const repeats = [];
  const missing = [];
  const prep = [];
  let offered = 0;
  let comparable = 0;
  let alternated = 0;
  let previous = null;

  for (const plan of weeks) {
    const row = menuRows(plan, meal).find(entry => entry[0] === diet);
    for (let day = 0; day < days.length; day += 1) {
      const value = optionText(row?.[1][day] ?? '', option);
      const families = fruitFamilies(value);
      const dayId = (plan.week - 1) * 7 + day;
      const where = `Semana ${plan.week}, ${days[day].toLowerCase()}`;
      if (!value) missing.push({where, reason: row?.[2] ?? (row ? 'Sem registro por dia.' : 'Dieta ausente no modelo.')});
      if (value && /^[67](?:c)?$/i.test(diet) && !/cortad|picad|amassad|sem casca|em pedaç|cozid/i.test(value)) prep.push(where);
      if (value && diet === 'Líquida completa' && value.split('\n').some(line => !/coad|peneir|filtrad/i.test(line))) prep.push(where);
      if (!families.length) {
        previous = null;
        continue;
      }
      offered += 1;
      for (const family of families) counts.set(family, (counts.get(family) ?? 0) + 1);
      if (previous?.dayId === dayId - 1) {
        comparable += 1;
        const shared = families.filter(family => previous.families.includes(family));
        if (shared.length) repeats.push({where, before: previous.where, shared});
        else alternated += 1;
      }
      previous = {dayId, where, families};
    }
  }
  return {offered, counts: [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'pt-BR')), repeats, missing, prep, comparable, alternated};
}

function planScore(plan) {
  const complete = plan.meals.flat().filter(row => row[1].every(Boolean)).length;
  const ambiguous = plan.meals.flat().filter(row => row[2]).length;
  const metrics = [0, 1].map(meal => analyze([plan], normal, meal));
  return complete * 3 - ambiguous * 5 + metrics.reduce((score, metric) => score + metric.counts.length - metric.repeats.length * 2, 0);
}

export const optionsByWeek = Array.from({length: 4}, (_, index) => fruitPlans.filter(plan => plan.week === index + 1)
  .sort((a, b) => planScore(b) - planScore(a)));

export function createCycle(previous = [], random = Math.random) {
  return optionsByWeek.map((options, index) => {
    if (!previous.length) return options[0];
    const signature = plan => JSON.stringify([plan.meals, plan.extra, plan.notes]);
    const seen = new Set([signature(previous[index])]);
    const newOptions = options.filter(plan => {
      const id = signature(plan);
      if (seen.has(id)) return false;
      seen.add(id);
      return true;
    });
    if (!newOptions.length) return options[0];
    const scoreFloor = planScore(newOptions[0]) - 8;
    const reliable = newOptions.filter(plan => planScore(plan) >= scoreFloor);
    return reliable[Math.floor(random() * reliable.length)];
  });
}
