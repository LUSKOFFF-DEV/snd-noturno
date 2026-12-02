const fold = value => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const upperFirst = value => value.charAt(0).toLocaleUpperCase('pt-BR') + value.slice(1);

const spellings = [
  [/\bfile\b/g, 'filé'], [/\btilapia\b/g, 'tilápia'], [/\bpanga\b/g, 'tilápia'],
  [/\bcoxao\b/g, 'coxão'], [/\bmoida\b/g, 'moída'], [/\balmondegas\b/g, 'almôndegas'],
  [/\bfricassé(?=\P{L}|$)/gu, 'fricassê'], [/\blimao\b/g, 'limão'], [/\bacafrão\b/g, 'açafrão'],
  [/\bbrocólis\b/g, 'brócolis'], [/\boleo\b/g, 'óleo'], [/\bchimi churri\b/g, 'chimichurri'],
  [/\balho poró(?=\P{L}|$)/gu, 'alho-poró'], [/\bbatata doce\b/g, 'batata-doce'],
  [/\bgrão de bico\b/g, 'grão-de-bico'], [/\btomate cereja\b/g, 'tomate-cereja'],
  [/\bcouve manteiga\b/g, 'couve-manteiga'], [/\bmacarrão padre nosso\b/g, 'macarrão padre-nosso'],
  [/\buva passas\b/g, 'uvas-passas'], [/\bassada om\b/g, 'assada com'],
  [/\ba (portuguesa|brasileira|mineira|parisiense|francesa|italiana|marguerita|moda|base de|parte)\b/g, 'à $1'],
  [/\bmolho tomate\b/g, 'molho de tomate'],
  [/\bao molho sugo\b/g, 'ao sugo'], [/\bà marguerita\b/g, 'à margherita'],
  [/\bberinjela de forno\b/g, 'berinjela ao forno'],
  [/\bmandioca na manteiga\b/g, 'mandioca com manteiga'],
  [/\bcaldo de mandioca com couve\b/g, 'sopa de mandioca com couve'],
  [/\bcanja de galinha\b/g, 'canja'],
  [/\bsopa creme de cenoura\b/g, 'creme de cenoura'],
  [/\ba lemon pepper\b/g, 'com lemon pepper'],
  [/\b7c\b/g, '7C']
];

function sentence(value) {
  let result = value.toLocaleLowerCase('pt-BR').trim()
    .replace(/\s+/g, ' ').replace(/\s*,\s*/g, ', ').replace(/\s*\/\s*/g, ' / ')
    .replace(/\s*\(\s*/g, ' (').replace(/\s+\)/g, ')')
    .replace(/\s*(\d{2,3})\s*g\b/g, ' $1 g');
  for (const [from, to] of spellings) result = result.replace(from, to);
  return result;
}

function proteinName(value) {
  return value
    .replace(/\b(?:iscas? de (?:carne(?: patinho)?|patinho)|(?:carne|patinho) (?:em )?iscas?)\b/g, 'patinho em iscas')
    .replace(/\b(?:cubos? de (?:carne(?: patinho)?|patinho)|(?:carne|patinho) (?:em )?cubos?)\b/g, 'patinho em cubos')
    .replace(/\bcarne moída\b/g, 'patinho moído')
    .replace(/\b(?:iscas? de (?:filé de )?frango|tiras? de frango)\b/g, 'filé de peito em iscas')
    .replace(/\b(?:cubos? de (?:(?:filé de |peito de )?frango)|(?:peito de )?frango (?:em )?cubos?)\b/g, 'filé de peito em cubos')
    .replace(/\b(?:filé de frango|peito de frango)\b/g, 'filé de peito')
    .replace(/\bfilé de peito (?:\(bife\)|bife\b)/g, 'filé de peito')
    .replace(/\bfilé de peito(?: \((cubos?|iscas?)\)| (cubos?|iscas?))(?=\s|$)/g,
      (_, parens, bare) => `filé de peito em ${(parens ?? bare).startsWith('cubo') ? 'cubos' : 'iscas'}`)
    .replace(/\bbife(?: de)? coxão mole\b|\bcoxão mole(?: (?:em )?bife)?\b|\bbife(?! de alcatra)\b/gu, 'bife de alcatra')
    .replace(/\bfilé de peixe\b/g, 'filé de tilápia');
}

function cutName(row) {
  const label = fold(sentence(row.cut));
  const dish = fold(sentence(row.dish));
  if (row.ing === 'peixe' || /\b(?:panga|tilapia|peixe)\b/.test(label)) return 'Filé de tilápia';
  if (row.ing === 'bovina') {
    if (/\b(?:almondegas?|polpetone|quibe|rocambole|moido|moida)\b/.test(label + ' ' + dish)) return 'Patinho moído';
    if (/\b(?:bife|alcatra|coxao mole)\b/.test(label)) return 'Bife de alcatra';
    if (/\bcubos?\b/.test(label)) return 'Patinho em cubos';
    if (/\biscas?\b/.test(label)) return 'Patinho em iscas';
    return upperFirst(proteinName(sentence(row.cut)));
  }
  const base = label.startsWith('sobrecoxa') ? 'Sobrecoxa' : 'Filé de peito';
  if (/\b(?:iscas?|tiras?)\b/.test(label + ' ' + dish)) return base + ' em iscas';
  if (/\bcubos?\b/.test(label + ' ' + dish)) return base + ' em cubos';
  return base;
}

function mainName(row, cut) {
  let name = sentence(row.dish);
  if (row.ing === 'peixe') return upperFirst(proteinName(name).replace(/^peixe\b/, 'tilápia'));
  if (row.ing === 'bovina') {
    if (cut === 'Patinho em cubos') name = name.replace(/^cubos? ao\b/, 'patinho em cubos ao');
    if (cut === 'Patinho em iscas') name = name.replace(/^isca ao\b/, 'patinho em iscas ao');
    return upperFirst(proteinName(name)
      .replace(/^patinho em (cubos|iscas) (grelhad|cozid|acebolad|gratinad)a\b/, 'patinho em $1 $2o')
      .replace(/^patinho em cubos molho\b/, 'patinho em cubos ao molho')
      .replace(/^bife de alcatra de panela\b/, 'bife de alcatra na panela')
      .replace(/^almôndega ao sugo\b/, 'almôndegas ao sugo'));
  }
  if (cut === 'Sobrecoxa em cubos') {
    name = name.replace(/^cubos? de frango\b/, 'sobrecoxa em cubos');
  } else if (cut === 'Filé de peito em iscas' && !/^tiras? de frango/.test(name)) {
    name = name.replace(/^filé (?:de )?frango\b/, 'filé de peito em iscas');
  }
  return upperFirst(proteinName(name));
}

function removeSeparateSauce(text) {
  return text
    .replace(/,?\s*(?:para 7C\s*)?\((?:deixar (?:um )?)?molho [^()]+ [aà] parte\)/giu, '')
    .replace(/\s+deixar (?:um )?molho .+ [aà] parte(?=\s*(?:\d+\s*g)?$)/giu, '')
    .trim();
}

export function normalizeMeal(row) {
  const names = {...row};
  for (const field of ['side', 'soup', 'rice', 'beans']) {
    if (typeof row[field] === 'string') names[field] = upperFirst(sentence(row[field]));
  }
  if (!row.dish || !row.cut) return names;
  names.cut = cutName(row);
  names.dish = removeSeparateSauce(mainName(row, names.cut));
  if (row.dishId === 'isca de carne acebolada (7), para 7c (molho sugo a parte)') {
    names.dishId = 'patinho em iscas acebolado para 7';
  }
  names.sub = sentence(row.sub).split(' / ').map(option =>
    upperFirst(proteinName(option)
      .replace(/^(patinho em (?:cubos|iscas)|filé de peito em (?:cubos|iscas)) (grelhad|cozid|acebolad)a\b/, '$1 $2o'))).join(' / ');
  return names;
}
