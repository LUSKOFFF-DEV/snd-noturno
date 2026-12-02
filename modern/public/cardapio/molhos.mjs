const recipes = [
  ['Coco e limão', /limao.*molho de coco/, 'Leite de coco, limão, cebola, alho, azeite e sal'],
  ['Madeira com champignon', /madeira com champignon/, 'Fundo bovino, vinho Madeira, champignon, cebola, manteiga e farinha de trigo'],
  ['Creme de milho', /creme de milho/, 'Milho, leite, cebola, manteiga e farinha de trigo'],
  ['Molho branco com ervilha', /molho branco com ervilha/, 'Leite, manteiga, farinha de trigo, ervilha, noz-moscada e sal'],
  ['Molho branco', /molho branco/, 'Leite, manteiga, farinha de trigo, noz-moscada e sal'],
  ['Molho de queijo', /molho de queijo/, 'Leite, queijo, manteiga, farinha de trigo e sal'],
  ['Tomate concassé', /concasse/, 'Tomate sem pele e sementes, cebola, alho, azeite e sal'],
  ['Molho de tomate', /ao sugo|ao (?:molho )?pomodoro|molho (?:de tomate|vermelho)/, 'Tomate, cebola, alho, azeite e sal'],
  ['Molho ferrugem', /molho (?:de )?ferrugem/, 'Fundo bovino, cebola, cenoura, salsão, extrato de tomate e farinha de trigo'],
  ['Molho madeira', /molho (?:de )?madeira/, 'Fundo bovino, vinho Madeira, cebola, manteiga e farinha de trigo'],
  ['Molho roti', /molho (?:de )?roti/, 'Fundo bovino, cebola, cenoura, salsão, alho e tomilho'],
  ['Molho de vinho tinto', /(?:ao|molho de) vinho(?: tinto)?\b|picadinho.*vinho/, 'Vinho tinto, fundo bovino, cebola, alho e louro'],
  ['Molho escuro', /molho escuro/, 'Fundo bovino, cebola, extrato de tomate, manteiga e farinha de trigo'],
  ['Molho de champignon', /ao (?:molho de )?champignon/, 'Champignon, cebola, manteiga, caldo e creme de leite'],
  ['Molho de alho-poró', /ao (?:molho de )?alho-poro/, 'Alho-poró, cebola, manteiga, leite e farinha de trigo'],
  ['Molho de cebola', /molho de cebola/, 'Cebola, alho, caldo da preparação, manteiga e sal'],
  ['Molho de abacaxi', /molho de abacaxi/, 'Abacaxi, cebola, alho, vinagre e amido de milho'],
  ['Molho de maracujá', /ao (?:molho de |toque de )maracuja/, 'Polpa de maracujá, água, cebola, manteiga e amido de milho'],
  ['Molho de limão', /ao (?:molho de |toque de )limao/, 'Limão, alho, azeite, salsinha e sal'],
  ['Molho de coco', /ao (?:leite|molho) de coco/, 'Leite de coco, cebola, alho, azeite e sal'],
  ['Molho de laranja e mel', /laranja e mel/, 'Laranja, mel, cebola e amido de milho'],
  ['Molho de laranja', /ao (?:molho de |toque de )laranja/, 'Laranja, cebola, manteiga e amido de milho'],
  ['Mostarda e mel', /molho de mostarda e mel/, 'Mostarda, mel, limão e azeite'],
  ['Teriyaki', /teriyaki|shoyu e mel/, 'Shoyu, mel, gengibre, alho e amido de milho'],
  ['Molho de shoyu', /(?:ao|no) (?:molho )?shoyu|frango xadrez/, 'Shoyu, gengibre, alho, água e amido de milho'],
  ['Molho agridoce', /agridoce/, 'Vinagre, açúcar, água, extrato de tomate e amido de milho'],
  ['Molho de açafrão', /ao (?:molho de |toque de )acafrao|molho de acafrao/, 'Açafrão-da-terra (cúrcuma), cebola, alho, caldo de frango, azeite e sal'],
  ['Molho de azeitona', /molho de azeitona/, 'Azeitonas, cebola, alho, azeite e salsinha'],
  ['Molho à campanha', /molho (?:a )?campanha/, 'Tomate, cebola, pimentão, vinagre, azeite e sal'],
  ['Vinagrete', /ao vinagrete/, 'Vinagre, azeite, salsinha e sal'],
  ['Pesto', /ao pesto/, 'Manjericão, alho, parmesão, pinoli e azeite'],
  ['Chimichurri', /ao (?:molho )?chimichurri/, 'Salsinha, orégano, alho, pimenta, vinagre e azeite'],
  ['Redução de balsâmico', /reducao de (?:vinagre )?balsamico/, 'Vinagre balsâmico'],
  ['Molho do estrogonofe', /estrogonofe/, 'Creme de leite, molho de tomate, cebola, mostarda e champignon'],
  ['Creme do fricassê', /fricasse/, 'Milho, creme de leite, requeijão e caldo de frango'],
  ['Base à portuguesa', /tilapia a portuguesa/, 'Tomate, cebola, pimentão, azeitonas, alho e azeite'],
  ['Tomate com manjericão', /a margherita/, 'Tomate, manjericão, alho e azeite'],
  ['Molho à parisiense', /espaguete a parisiense/, 'Leite, manteiga, farinha de trigo, ervilha e presunto'],
  ['Molho cremoso a confirmar', /molho cremoso/, 'Base sugerida: leite, cebola, manteiga e farinha de trigo. Confirmar a ficha técnica.'],
  ['Molho sem nome a confirmar', /\bao molho$/, 'Base sugerida: caldo da própria preparação, cebola e alho. Confirmar a ficha técnica.']
];

const fieldNames = {dish: 'Prato principal', sub: 'Substituição', side: 'Guarnição', soup: 'Sopa', rice: 'Acompanhamento', beans: 'Acompanhamento'};
const dayShort = ['Seg.', 'Ter.', 'Qua.', 'Qui.', 'Sex.', 'Sáb.', 'Dom.'];
const collator = new Intl.Collator('pt-BR');
const plain = text => text.toLocaleLowerCase('pt-BR').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const withoutPortion = text => text.replace(/\s+\d+\s*g\b/gi, '').trim();
const cookingAnnotation = /\s*\(fazer na panela[^)]*\)/i;
export const sauceNote = 'Ingredientes sugeridos para a produção. Confirme a composição nas fichas técnicas do SND.';

export function sauceList(weekRows) {
  const sauces = new Map();
  for (const [slot, row] of weekRows.entries()) {
    for (const [field, category] of Object.entries(fieldNames)) {
      const options = row[field]?.split(' / ') ?? [];
      for (const option of options) {
        const dish = withoutPortion(option).replace(cookingAnnotation, '').trim();
        const nameKey = plain(dish);
        if (field === 'soup' || (field === 'side' && nameKey === 'creme de milho')) continue;
        const recipe = recipes.find(([, pattern]) => pattern.test(nameKey));
        if (!recipe) continue;
        const [name, , products] = recipe;
        if (!sauces.has(name)) sauces.set(name, {name, products, dishes: new Map()});
        const {dishes} = sauces.get(name);
        const key = category + ':' + dish;
        if (!dishes.has(key)) dishes.set(key, {dish, category, uses: []});
        dishes.get(key).uses.push(`${dayShort[Math.floor(slot / 2)]} ${row.meal === 'almoco' ? 'A' : 'J'}`);
      }
    }
  }
  return [...sauces.values()].sort((a, b) => collator.compare(a.name, b.name))
    .map(sauce => ({...sauce, dishes: [...sauce.dishes.values()]}));
}

export function useLabel({dish, category, uses}) {
  return `${dish}${category === 'Prato principal' ? '' : ` · ${category.toLocaleLowerCase('pt-BR')}`} (${uses.join(', ')})`;
}
