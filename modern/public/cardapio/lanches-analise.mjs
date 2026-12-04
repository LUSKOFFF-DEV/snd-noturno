import {snackGroups} from './lanches-catalogo.mjs?v=1';

export const days = ['Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado', 'Domingo'];
export const defaultDiet = 'Sem restrição';
export const totalDays = 28;
const fold = text => text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
const checkDiets = new Set(['APLV', 'Sem glúten', 'Pastosa – 6']);
const groups = new Map();
const byId = new Map();
const optionsByDiet = new Map();

function typeOf(title) {
  const name = fold(title);
  const rules = [
    [/^bolo/, 'Bolos'], [/^brownie/, 'Brownies'], [/^torta/, 'Tortas'], [/^esfiha/, 'Esfihas'],
    [/^sanduiche/, 'Sanduíches'], [/^(?:mini )?pao/, 'Pães'], [/^crepioca|^tapioca/, 'Tapiocas e crepiocas'],
    [/^panqueca/, 'Panquecas'], [/^omelete/, 'Omeletes'], [/^cuscuz/, 'Cuscuz'],
    [/^biscoito|^cookie|^sequilho/, 'Biscoitos e sequilhos'], [/^rosca|^cinnamon/, 'Roscas e pães doces'],
    [/^salada de frutas|^fruta |^(?:trinca|duo) de |^banana|^acai/, 'Frutas e açaí'],
    [/^iogurte|^smoothie/, 'Iogurtes e smoothies'], [/^torrada/, 'Torradas'],
    [/^arroz doce/, 'Arroz-doce'], [/^kibe/, 'Quibes'],
  ];
  return rules.find(([rule]) => rule.test(name))?.[1] ?? 'Outras preparações';
}

function flagged(diet, title) {
  const name = fold(title);
  if (/\b(?:com|de|sem)$/.test(name)) return 'Preparação incompleta';
  if (diet === 'Sem glúten' && /\b(?:de trigo|com trigo|farinha de trigo)\b/.test(name)) {
    return 'O nome informa trigo na linha Sem glúten';
  }
  if (diet === 'APLV' && /\b(?:com|de) (?:leite|queijo|requeijao|manteiga|iogurte)\b/.test(name)) {
    return 'O nome informa um derivado de leite na linha APLV';
  }
  return '';
}

function identity(group, raw) {
  let hash = 2166136261;
  for (const char of JSON.stringify(raw)) hash = Math.imul(hash ^ char.codePointAt(0), 16777619);
  return `${group}:${(hash >>> 0).toString(16)}`;
}

for (const [group, data] of Object.entries(snackGroups)) {
  const columns = data.columns.map(raw => {
    const entries = new Map(data.labels.map((diet, i) => {
      const [title, portion, note] = raw[i];
      const id = identity(diet, raw[i]);
      const entry = {id, title, portion, note, type: typeOf(title), pending: flagged(diet, title), check: checkDiets.has(diet)};
      if (!optionsByDiet.has(diet)) optionsByDiet.set(diet, new Map());
      if (!entry.pending) optionsByDiet.get(diet).set(id, entry);
      return [diet, entry];
    }));
    const id = identity(group, raw);
    const column = {id, group, entries, pending: [...entries.values()].filter(entry => entry.pending).length};
    byId.set(id, column);
    return column;
  });
  groups.set(group, {labels: data.labels, columns});
}

export const catalogSize = new Set([...byId.values()].flatMap(column =>
  [...column.entries.values()].filter(entry => !entry.pending).map(entry => entry.title))).size;
export const catalogFlags = [...new Set([...byId.values()].flatMap(column =>
  [...column.entries].filter(([, entry]) => entry.pending).map(([diet, entry]) => `${diet} · ${entry.title} · ${entry.pending}`)))];
export const unrestrictedSize = new Set([...byId.values()].map(column => column.entries.get(defaultDiet).title)).size;
export const dietOptions = [...new Set([...groups.values()].flatMap(group => group.labels))];
export const weekEntries = (cycle, week) => cycle.slice(week * days.length, (week + 1) * days.length);


export function serializeCycle(cycle) {
  return cycle.map(column => [column.id, ...dietOptions.map(diet => column.entries.get(diet).id)]);
}

export function readCycle(saved) {
  if (!Array.isArray(saved) || saved.length !== totalDays) return null;
  const legacy = saved.every(id => typeof id === 'string');
  if (!legacy && !saved.every(row => Array.isArray(row) && row.length === dietOptions.length + 1)) return null;
  const anchors = saved.map(row => byId.get(legacy ? row : row[0]));
  if (!anchors.every(Boolean) || new Set(anchors.map(column => column.id)).size !== totalDays) return null;
  for (let week = 0; week < 4; week += 1) {
    const current = weekEntries(anchors, week);
    if (current.some(column => column.group !== current[0].group)) return null;
  }
  if (legacy) return completeCycle(anchors, null, null, () => 0, true);
  const cycle = anchors.map((anchor, day) => ({
    ...anchor,
    entries: new Map(dietOptions.map((diet, index) => [diet, optionsByDiet.get(diet).get(saved[day][index + 1])])),
  }));
  return cycle.every(column => [...column.entries.values()].every(Boolean)) ? cycle : null;
}

const dayLabel = day => `Semana ${Math.floor(day / days.length) + 1}, ${days[day % days.length].toLowerCase()}`;

export function analyze(cycle, diet, week = null) {
  const first = week === null ? 0 : week * days.length;
  const end = week === null ? totalDays : first + days.length;
  const recent = new Map();
  const types = new Map();
  const preparations = new Map();
  const adjacent = [];
  const nearby = [];
  const pending = [];
  const weeks = new Map();
  let missing = 0;
  const checks = [];

  for (let day = first; day < end; day += 1) {
    const weekNumber = Math.floor(day / days.length) + 1;
    if (!weeks.has(weekNumber)) weeks.set(weekNumber, {seen: new Set(), offered: 0});
    const entry = cycle[day].entries.get(diet);
    if (!entry) { missing += 1; continue; }
    const where = dayLabel(day);
    if (entry.pending) { pending.push({where, title: entry.title, reason: entry.pending}); continue; }
    if (entry.check) checks.push(where);
    weeks.get(weekNumber).seen.add(entry.title);
    weeks.get(weekNumber).offered += 1;
    if (!preparations.has(entry.title)) preparations.set(entry.title, []);
    preparations.get(entry.title).push(where);
    types.set(entry.type, (types.get(entry.type) ?? 0) + 1);
    for (let gap = 1; gap <= 3; gap += 1) {
      const prior = recent.get(day - gap);
      if (!prior || prior.type !== entry.type) continue;
      const pair = {
        first: dayLabel(day - gap), second: where, gap, type: entry.type,
        recipe: prior.title === entry.title ? entry.title : '',
      };
      (gap === 1 ? adjacent : nearby).push(pair);
    }
    recent.set(day, entry);
  }
  return {
    days: end - first, offered: recent.size, missing, distinct: preparations.size, pending, checks, adjacent, nearby,
    types: [...types].sort((a,b) => b[1] - a[1] || a[0].localeCompare(b[0],'pt-BR')),
    repeated: [...preparations].filter(([, dates]) => dates.length > 1).sort((a,b) => b[1].length - a[1].length),
    weeks: [...weeks].map(([number, {seen, offered}]) => ({number, offered, distinct: seen.size})),
  };
}

function closeness(a, b, gap) {
  let score = 0;
  for (const [diet, entry] of a.entries) {
    const other = b.entries.get(diet);
    if (!other || entry.pending || other.pending) continue;
    const normal = diet === defaultDiet;
    const weight = normal ? (gap === 1 ? 35 : 8) : (gap === 1 ? 4 : 1);
    if (entry.type === other.type) score += weight;
    if (entry.title === other.title) score += weight * 2;
  }
  return score;
}

function generateAnchors(previous, week, random) {
  const third = previous?.[14]?.group === 'sem-hd' ? 'nao-dialitico' : 'sem-hd';
  const choices = week === null
    ? ['completo', 'dialise', third, 'dm']
    : [0, 1, 2, 3].map(index => previous[index * days.length].group);
  const fixed = previous && week !== null
    ? previous.map((column, day) => Math.floor(day / days.length) === week ? null : column)
    : Array(totalDays).fill(null);
  let best = null;
  let bestScore = Infinity;
  for (let attempt = 0; attempt < 32; attempt += 1) {
    const cycle = [...fixed];
    const used = new Set(fixed.filter(Boolean).map(column => column.id));
    const counts = new Map();
    const typeCounts = new Map();
    const remember = column => {
      const normal = column.entries.get(defaultDiet);
      counts.set(normal.title, (counts.get(normal.title) ?? 0) + 1);
      typeCounts.set(normal.type, (typeCounts.get(normal.type) ?? 0) + 1);
    };
    fixed.filter(Boolean).forEach(remember);
    let cost = 0;
    for (let day = 0; day < totalDays; day += 1) {
      if (cycle[day]) continue;
      const group = choices[Math.floor(day / days.length)];
      const neighbors = [];
      for (let gap = 1; gap <= 3; gap += 1) {
        if (cycle[day - gap]) neighbors.push([cycle[day - gap], gap]);
        if (cycle[day + gap]) neighbors.push([cycle[day + gap], gap]);
      }
      let selection = null;
      let rank = Infinity;
      let penalty = 0;
      for (const column of groups.get(group).columns) {
        if (used.has(column.id)) continue;
        const normal = column.entries.get(defaultDiet);
        const points = (counts.get(normal.title) ?? 0) * 180 + (typeCounts.get(normal.type) ?? 0) * 4
          + (column.id === previous?.[day]?.id ? 40 : 0) + column.pending * 280
          + neighbors.reduce((sum, [other, gap]) => sum + closeness(column, other, gap), 0);
        const score = points + random() * (12 + attempt * 1.4);
        if (score < rank) { selection = column; rank = score; penalty = points; }
      }
      if (!selection) return null;
      cycle[day] = selection;
      used.add(selection.id);
      remember(selection);
      cost += penalty;
    }
    if (cost < bestScore) { best = cycle; bestScore = cost; }
  }
  return best;
}

function completeCycle(anchors, previous, week, random, preserve = false) {
  const locked = day => week !== null && Math.floor(day / days.length) !== week;
  const menus = anchors.map((anchor, day) => {
    if (locked(day)) return new Map(previous[day].entries);
    const valid = [...anchor.entries].filter(([, entry]) => !entry.pending);
    return new Map(preserve ? valid : valid.filter(([diet]) => diet === defaultDiet));
  });
  const dishesByDay = menus.map(menu => new Set([...menu.values()].map(entry => entry.title)));

  for (const diet of dietOptions) {
    if (diet === defaultDiet) continue;
    const options = [...optionsByDiet.get(diet).values()];
    const counts = new Map();
    for (const menu of menus) {
      const entry = menu.get(diet);
      if (entry) counts.set(entry.title, (counts.get(entry.title) ?? 0) + 1);
    }
    for (let day = 0; day < totalDays; day += 1) {
      if (menus[day].has(diet)) continue;
      const original = anchors[day].entries.get(diet);
      const neighbors = [];
      for (let gap = 1; gap <= 3; gap += 1) {
        const earlier = menus[day - gap]?.get(diet);
        const later = menus[day + gap]?.get(diet);
        if (earlier) neighbors.push([earlier, gap]);
        if (later) neighbors.push([later, gap]);
      }
      let best = null;
      let bestScore = Infinity;
      for (const entry of options) {
        const repeat = neighbors.reduce((total, [other, gap]) => {
          const sameType = entry.type === other.type ? [0, 16, 5, 2][gap] : 0;
          const sameTitle = entry.title === other.title ? [0, 60, 30, 14][gap] : 0;
          return total + sameType + sameTitle;
        }, 0);
        const substitutions = (entry.id === original?.id ? 0 : 9) + (dishesByDay[day].has(entry.title) ? 0 : 6);
        const score = repeat + substitutions + (counts.get(entry.title) ?? 0) * 4 + random() * 3;
        if (score < bestScore) { best = entry; bestScore = score; }
      }
      if (!best) return null;
      menus[day].set(diet, best);
      dishesByDay[day].add(best.title);
      counts.set(best.title, (counts.get(best.title) ?? 0) + 1);
    }
  }
  return anchors.map((anchor, day) => ({
    ...anchor,
    entries: new Map(dietOptions.map(diet => [diet, menus[day].get(diet)])),
  }));
}

export function generate(previous = null, week = null, random = Math.random) {
  const previousAnchors = previous?.map(column => byId.get(column.id)) ?? null;
  const anchors = generateAnchors(previousAnchors, week, random);
  return anchors ? completeCycle(anchors, previous, week, random) : null;
}
