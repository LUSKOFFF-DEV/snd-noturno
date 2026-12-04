import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';

async function unlockEditing(page) {
  await page.getByRole('button', {name: 'Desbloquear edição', exact: true}).click();
  const dialog = page.getByRole('dialog', {name: 'Desbloquear edição'});
  const confirm = dialog.getByRole('button', {name: 'Confirmar desbloqueio'});
  assert.equal(await confirm.isEnabled(), false);
  await dialog.getByLabel('Digite EDITAR para continuar').fill('EDITAR');
  await confirm.click();
  await page.getByText('Edição desbloqueada', {exact: true}).waitFor();
}

export async function verifyMenuPrint(browser) {
  const page = await browser.newPage({viewport: {width: 1040, height: 750}});
  try {
    const url = 'http://127.0.0.1:4173/cardapio/';
    await page.goto(url);
    await page.locator('#menu .group').first().waitFor();
    assert.equal(await page.locator('#menu .group th').first().evaluate(el => getComputedStyle(el).textAlign), 'center');

    // Exercise a sauce-heavy cycle and the longest real descriptions.
    await page.evaluate(async () => {
      const {generate} = await import('/cardapio/generator.mjs?v=molhos-1');
      let seed = 7;
      const rng = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32;
      localStorage.setItem('cardapio-snd:ciclo:1', JSON.stringify(generate(rng)));
    });
    await page.reload();
    await page.locator('[data-week="2"]').click();
    await page.locator('[data-filter="molhos"]').click();
    await page.getByRole('heading', {name:'Molhos da semana'}).waitFor();
    assert(await page.locator('#menu .sauces-table tbody tr').count() >= 14);
    await page.locator('[data-filter="all"]').click();
    for (const longest of [false, true]) {
      if (longest) {
        await page.evaluate(async () => {
          const {catalog} = await import('/cardapio/catalog.mjs?v=molhos-1');
          const key = 'cardapio-snd:ciclo:1';
          const menu = JSON.parse(localStorage.getItem(key));
          const fields = ['dish', 'sub', 'side', 'soup'];
          for (const entry of menu) {
            for (const field of fields) {
              if (!entry[field]) continue;
              const labels = catalog.filter(row => row.meal === entry.meal).map(row => row[field] ?? '');
              entry[field] = labels.reduce((best, value) => value.length > best.length ? value : best, '');
            }
          }
          localStorage.setItem(key, JSON.stringify(menu));
        });
        await page.reload();
        assert.match(await page.locator('#menu .dish').first().textContent(), /fazer na panela/i);
      }
      await page.emulateMedia({media: 'print'});
      await page.evaluate(() => window.dispatchEvent(new Event('beforeprint')));
      const metrics = await page.locator('#print-menu').evaluate(el => {
        const turns = [...el.querySelectorAll('.print-week')];
        const clipped = [...el.querySelectorAll('th, td')].filter(cell => cell.scrollWidth > cell.clientWidth + 1);
        return {turns: turns.length, titles: turns.map(turn => turn.querySelector('.group th, .sauces-heading').textContent),
          center: turns.every(turn => getComputedStyle(turn.querySelector('.group th, .sauces-heading')).textAlign === 'center'),
          heights: turns.map(turn => Math.round(turn.getBoundingClientRect().height)),
          clipped: clipped.map(cell => cell.textContent)};
      });
      assert.equal(metrics.turns, 12);
      assert.deepEqual(metrics.titles, Array.from({length: 4}, () => ['Almoço', 'Jantar', 'Molhos da semana']).flat());
      assert.equal(metrics.center, true);
      assert.deepEqual(metrics.clipped, []);
      const pdf = await page.pdf({preferCSSPageSize: true, printBackground: false});
      const pages = (pdf.toString('latin1').match(/\/Type\s*\/Page\b/g) ?? []).length;
      console.log('Cardápio impressão', {longest, pages, heights: metrics.heights});
      const pdfText = spawnSync('pdftotext', ['-layout', '-', '-'], {input: pdf, encoding: 'utf8'});
      if (pdfText.status === 0) {
        const renderedPages = pdfText.stdout.split('\f').slice(0, pages);
        console.log('Cardápio títulos impressos', renderedPages.map(text => text.trim().split('\n')[0]));
        assert.equal(renderedPages.filter(text => /\bALMOÇO\b/.test(text)).length, 4);
        assert.equal(renderedPages.filter(text => /\bJANTAR\b/.test(text)).length, 4);
        assert.equal(renderedPages.filter(text => /MOLHOS DA SEMANA/.test(text)).length, 4);
        assert(renderedPages.every(text => text.trim()), 'Página em branco na impressão');
      }
      assert.equal(pages, 12, longest ? 'Descrições longas' : 'Ciclo gerado');
      await page.emulateMedia({media: 'screen'});
    }

    await unlockEditing(page);
    await page.locator('#menu [data-open-day]').first().click();
    const action = page.getByRole('button', {name: 'Trocar jantar', exact: true});
    await action.waitFor();
    await page.locator('#day-content').evaluate(el => { el.scrollTop = el.scrollHeight; });
    const actionBefore = await action.boundingBox();
    await action.click();
    await page.locator('#day-feedback').filter({hasText: /atualizada|Sem outra/}).waitFor();
    assert.equal((await action.boundingBox()).y, actionBefore.y);
    await page.locator('#day-dialog .close').click();

    await page.locator('[data-mode="analysis"]').click();
    await page.getByRole('heading', {name:'Pontos para revisar'}).waitFor();
    await page.getByRole('heading', {name:'Como as opções se alternam'}).waitFor();
    console.log('Cardápio: PDF com 12 páginas, textos longos sem corte e análise por turno.');
  } finally {
    await page.close();
  }
}


export async function verifyFruitPrint(browser) {
  const root = 'http://127.0.0.1:4173';
  const page = await browser.newPage({viewport: {width: 390, height: 844}});
  try {
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(root);
    await page.waitForFunction(() => navigator.serviceWorker.controller);
    await page.goto(root + '/cardapio/');
    await page.getByRole('link', {name: 'Frutas', exact: true}).click();
    await page.getByRole('heading', {name: 'Cardápio de Frutas', exact: true}).waitFor();
    await page.locator('#fruit-menu table').first().waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    assert.equal(await page.locator('#fruit-menu table thead th').first().textContent(), 'Dieta');

    const quantity = /\b\d+(?:[.,]\d+)?\s*g\b/i;
    const storageKey = 'cardapio-snd:frutas:1';
    assert.doesNotMatch(await page.locator('#fruit-menu').innerText(), quantity);
    assert.equal(await page.getByText('Modelo da planilha', {exact: true}).count(), 0);
    await page.getByRole('heading', {name: 'Resumo das quatro semanas'}).waitFor();
    await page.getByRole('button', {name: 'Ver análise de frutas'}).click();
    await page.getByRole('heading', {name: 'Incidência por fruta'}).waitFor();
    await page.getByRole('heading', {name: 'Variedade por semana'}).waitFor();
    assert.equal(await page.locator('#analysis-diet').inputValue(), '7 - Normal');
    assert(await page.locator('.fruit-chart meter').count() > 4);
    await page.locator('#analysis-diet').selectOption('7C');
    await page.getByText('Preparo a conferir.', {exact: true}).waitFor();

    const checks = await page.evaluate(async () => {
      const {analyze, createCycle, fruitFamilies, normal} = await import('/cardapio/frutas-analise.mjs?v=3');
      const fixture = [
        {week: 1, meals: [[[normal, ['', '', '', '', '', 'Banana-prata', 'Banana-maçã']]]]},
        {week: 2, meals: [[[normal, ['Banana', '', 'Banana', '', '', '', '']]]]}
      ];
      const results = analyze(fixture, normal, 0);
      return {
        fruit: fruitFamilies('Banana-maçã e maçã'),
        acrossWeeks: results.repeats.some(pair => pair.gap === 1 &&
          pair.before.startsWith('Semana 1') && pair.where.startsWith('Semana 2')),
        shortAcrossGap: results.repeats.some(pair => pair.gap === 2),
        initialAdjacent: [0, 1].flatMap(meal => analyze(createCycle(), normal, meal).repeats).filter(pair => pair.gap === 1).length
      };
    });
    assert.deepEqual(checks, {fruit: ['Banana', 'Maçã'], acrossWeeks: true, shortAcrossGap: true, initialAdjacent: 0});

    await page.locator('[data-mode="menu"]').click();
    const saved = ['Primeira semana', 'Segunda semana', 'Terceira semana', 'CARPÁDIO 4° SEMANA(1)'];
    await page.evaluate(({storageKey, saved}) => localStorage.setItem(storageKey, JSON.stringify(saved)), {storageKey, saved});
    await page.reload();
    await page.locator('[data-week="1"]').click();
    await page.locator('#menu-meal').selectOption('0');
    await page.locator('#menu-diet').selectOption('DM/CG');
    await page.locator('#menu-day').selectOption('Quarta-feira');
    assert.equal(await page.locator('#fruit-menu tbody td').count(), 1);
    assert.equal(await page.locator('#fruit-menu tbody td').textContent(), 'Uva Rubi');
    await page.locator('#menu-diet').selectOption('all');
    await page.locator('#menu-day').selectOption('all');
    await unlockEditing(page);
    await page.evaluate(() => window.scrollTo(0, 650));
    const replace = page.getByRole('button', {name: 'Trocar esta semana'});
    const before = await replace.boundingBox();
    await replace.click();
    await page.getByText('Semana 2 atualizada.', {exact: true}).waitFor();
    const updated = await page.evaluate(key => JSON.parse(localStorage.getItem(key)), storageKey);
    assert.notEqual(updated[1], saved[1]);
    for (const index of [0, 2, 3]) assert.equal(updated[index], saved[index]);
    assert.equal((await replace.boundingBox()).y, before.y);
    assert.equal(await page.locator('#menu-meal').inputValue(), '0');
    await page.locator('#undo').click();
    assert.deepEqual(await page.evaluate(key => JSON.parse(localStorage.getItem(key)), storageKey), saved);
    await page.locator('#generate').click();
    assert.notDeepEqual(await page.evaluate(key => JSON.parse(localStorage.getItem(key)), storageKey), saved);

    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', {name: 'Baixar ODS'}).click();
    const download = await downloadPromise;
    assert.equal(download.suggestedFilename(), 'Cardapio_Frutas_SND.ods');
    const {readFile} = await import('node:fs/promises');
    const ods = await readFile(await download.path());
    const xml = ods.toString('utf8');
    assert.equal(ods.readUInt32LE(0), 0x04034b50);
    assert.match(xml, /application\/vnd.oasis.opendocument.spreadsheet/);
    assert.equal((xml.match(/<table:table table:name="Semana [1-4]"/g) ?? []).length, 4);
    assert.doesNotMatch(xml, quantity);
    assert.doesNotMatch(xml, /Modelo da planilha/);
    assert.doesNotMatch(xml, /<text:p>banana-(?:maçã|prata)/);

    await page.evaluate(({storageKey, saved}) => localStorage.setItem(storageKey, JSON.stringify(saved)), {storageKey, saved});
    await page.reload();
    await page.locator('[data-week="3"]').click();
    for (const period of ['all', 'week']) {
      await page.locator('#print-period').selectOption(period);
      await page.emulateMedia({media: 'print'});
      const layout = await page.locator('#fruit-print').evaluate(el => ({
        pages: el.querySelectorAll('.fruit-print-page').length,
        text: el.textContent,
        clipped: Array.from(el.querySelectorAll('th, td')).filter(cell => cell.scrollWidth > cell.clientWidth + 1)
          .map(cell => cell.textContent),
        centered: [...el.querySelectorAll('.fruit-section-title')].every(node => getComputedStyle(node).textAlign === 'center')
      }));
      assert(layout.centered);
      assert.doesNotMatch(layout.text, quantity);
      assert.doesNotMatch(layout.text, /Modelo da planilha/);
      assert.deepEqual(layout.clipped, []);
      assert(period === 'all' ? layout.pages >= 9 : layout.pages === 3);
      const pdf = await page.pdf({preferCSSPageSize: true, printBackground: false});
      const pages = (pdf.toString('latin1').match(/\/Type\s*\/Page\b/g) ?? []).length;
      assert.equal(pages, layout.pages, 'Paginação do PDF de frutas');
      await page.emulateMedia({media: 'screen'});
    }

    await page.context().setOffline(true);
    await page.reload();
    await page.locator('#fruit-menu table').first().waitFor();
    assert.equal(await page.getByRole('heading', {name: 'Cardápio de Frutas', exact: true}).count(), 1);
    await page.context().setOffline(false);
    assert.deepEqual(errors, []);
    console.log('Frutas: filtros, rotação, persistência, ODS, impressão e acesso offline validados.');
  } finally {
    await page.close();
  }
}

export async function verifySaladMenu(browser) {
  const root = 'http://127.0.0.1:4173';
  const page = await browser.newPage({viewport: {width: 390, height: 844}});
  try {
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(root);
    await page.waitForFunction(() => navigator.serviceWorker.controller);
    await page.goto(root + '/cardapio/');
    await page.getByRole('link', {name: 'Saladas', exact: true}).waitFor();
    await page.getByRole('link', {name: 'Frutas', exact: true}).click();
    await page.getByRole('link', {name: 'Saladas', exact: true}).click();
    await page.getByRole('heading', {name: 'Cardápio de Saladas', exact: true}).waitFor();
    await page.locator('#salad-menu table').waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    assert.equal(await page.locator('#salad-menu tbody td').count(), 14);
    await page.getByRole('heading', {name: 'Resumo das quatro semanas'}).waitFor();

    const key = 'cardapio-snd:saladas:1';
    const initial = await page.evaluate(key => JSON.parse(localStorage.getItem(key)), key);
    assert.equal(initial.length, 28);
    assert.equal(new Set(initial.map(pair => pair.split('\n')[0])).size, 28);
    assert.doesNotMatch(initial.join(' '), /natalino|\b\d+[,.]\d{2}\b|\b\d+\s*g\b/i);

    await page.locator('#menu-diet').selectOption('1');
    await page.locator('#menu-day').selectOption('3');
    assert.deepEqual(await page.locator('#salad-menu thead th').allTextContents(), ['Dieta', 'Quinta-feira']);
    assert.equal(await page.locator('#salad-menu tbody td').count(), 1);
    await page.locator('[data-week="2"]').click();
    await unlockEditing(page);
    await page.locator('#replace-week').click();
    await page.getByText('Semana 3 atualizada.').waitFor();
    const changed = await page.evaluate(key => JSON.parse(localStorage.getItem(key)), key);
    assert.deepEqual(initial.slice(0, 14), changed.slice(0, 14));
    assert.deepEqual(initial.slice(21), changed.slice(21));
    assert(changed.slice(14, 21).every((id, day) => id !== initial[14 + day]));
    assert.equal(await page.locator('#menu-day').inputValue(), '3');
    await page.locator('#undo').click();
    assert.deepEqual(initial, await page.evaluate(key => JSON.parse(localStorage.getItem(key)), key));
    await page.locator('#generate').click();
    await page.getByText('Novo ciclo de saladas gerado.').waitFor();
    const newCycle = await page.evaluate(key => JSON.parse(localStorage.getItem(key)), key);
    assert.notDeepEqual(newCycle, initial);

    await page.getByRole('button', {name: 'Ver análise de saladas'}).click();
    await page.getByRole('heading', {name: 'Incidência por ingrediente'}).waitFor();
    assert.equal(await page.locator('#analysis-diet').inputValue(), '1');
    assert(await page.locator('.salad-frequency meter').count() >= 5);
    await page.locator('#analysis-period').selectOption('2');
    assert.match(await page.locator('.fruit-metrics').innerText(), /7\nPreparações diferentes/);
    const boundaryChecks = await page.evaluate(async () => {
      const {catalog, analyze} = await import('/cardapio/saladas-analise.mjs?v=1');
      const pair = catalog.find(item => item.names[0] === 'Acelga ao vinagrete');
      const fixture = Array(14).fill(pair);
      const full = analyze(fixture, 0);
      const week = analyze(fixture, 0, 1);
      return {shared: full.adjacent.some(item => item.first === 'Semana 1, domingo' && item.second === 'Semana 2, segunda-feira'),
        exact: full.repeatRecipes[0][1].length, periodLength: week.offers, periodPairs: week.adjacent.length};
    });
    assert.deepEqual(boundaryChecks, {shared: true, exact: 14, periodLength: 7, periodPairs: 6});

    await page.locator('[data-mode="menu"]').click();
    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', {name: 'Baixar ODS'}).click();
    const download = await downloadPromise;
    assert.equal(download.suggestedFilename(), 'Cardapio_Saladas_SND.ods');
    const {readFile} = await import('node:fs/promises');
    const ods = await readFile(await download.path());
    assert.equal(ods.readUInt32LE(0), 0x04034b50);
    const xml = ods.toString('utf8');
    assert.equal((xml.match(/<table:table table:name="Semana [1-4]"/g) ?? []).length, 4);
    assert.match(xml, /CARDÁPIO DE SALADAS/);
    assert.match(xml, /7C – Branda/);
    assert.doesNotMatch(xml, /Modelo da planilha|natalino|\b\d+\s*g\b/i);

    for (const [period, expected] of [['all', 4], ['week', 1]]) {
      await page.locator('#print-period').selectOption(period);
      await page.emulateMedia({media: 'print'});
      const layout = await page.locator('#salad-print').evaluate(el => ({
        visible: getComputedStyle(el).display !== 'none',
        centered: [...el.querySelectorAll('.fruit-section-title')].every(node => getComputedStyle(node).textAlign === 'center'),
        clipped: [...el.querySelectorAll('td, th')].filter(cell => cell.scrollWidth > cell.clientWidth + 1)
          .map(cell => cell.textContent),
      }));
      assert(layout.visible && layout.centered);
      assert.deepEqual(layout.clipped, []);
      const pdf = await page.pdf({preferCSSPageSize: true, printBackground: false});
      assert.equal((pdf.toString('latin1').match(/\/Type\s*\/Page\b/g) ?? []).length, expected);
      await page.emulateMedia({media: 'screen'});
    }

    await page.context().setOffline(true);
    await page.reload();
    await page.locator('#salad-menu table').waitFor();
    assert.deepEqual(newCycle, await page.evaluate(key => JSON.parse(localStorage.getItem(key)), key));
    await page.context().setOffline(false);
    assert.deepEqual(errors, []);
    console.log('Saladas: navegação móvel, rodízio, análise, ODS, PDF e acesso offline validados.');
  } finally {
    await page.close();
  }
}

export async function verifyAfternoonSnacks(browser) {
  const root = 'http://127.0.0.1:4173';
  const page = await browser.newPage({viewport: {width: 390, height: 844}});
  try {
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(root);
    await page.waitForFunction(() => navigator.serviceWorker.controller);
    await page.goto(root + '/cardapio/');
    await page.getByRole('link', {name: 'Lanche da tarde', exact: true}).waitFor();
    await page.getByRole('link', {name: 'Saladas', exact: true}).click();
    await page.getByRole('link', {name: 'Lanche da tarde', exact: true}).click();
    await page.getByRole('heading', {name: 'Lanche da tarde', exact: true}).waitFor();
    await page.locator('#snack-menu table').waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    const tableDiets = () => page.locator('#snack-menu tbody th').evaluateAll(nodes =>
      nodes.map(node => node.firstChild.textContent.trim()));
    const expectedDiets = await tableDiets();
    assert.equal(expectedDiets.length, 22);
    for (let week = 1; week < 4; week += 1) {
      await page.locator(`[data-week="${week}"]`).click();
      assert.deepEqual(await tableDiets(), expectedDiets);
      assert.equal(await page.locator('#snack-menu tbody td').count(), 22 * 7);
    }
    await page.locator('[data-week="0"]').click();

    const key = 'cardapio-snd:lanche-da-tarde:1';
    const saved = () => page.evaluate(key => JSON.parse(localStorage.getItem(key)), key);
    const initial = await saved();
    assert.equal(initial.length, 28);
    assert.equal(new Set(initial.map(day => day[0])).size, 28);
    assert(initial.every(day => day.length === expectedDiets.length + 1));
    await page.locator('#menu-day').selectOption('3');
    await page.locator('#menu-diet').selectOption('APLV');
    assert.deepEqual(await page.locator('#snack-menu thead th').allTextContents(), ['Dieta ou opção', 'Quinta-feira']);
    assert.equal(await page.locator('#snack-menu tbody td').count(), 1);
    await page.locator('#snack-menu').getByText('Conferir ficha técnica', {exact: true}).waitFor();
    await page.locator('[data-week="1"]').click();
    await page.locator('#menu-diet').selectOption('Low FODMAPs');
    assert.equal(await page.locator('#snack-menu tbody td').count(), 1);
    assert.match(await page.locator('#snack-menu tbody td').innerText(), /\S/);
    await page.locator('#menu-diet').selectOption('all');
    await page.locator('#menu-day').selectOption('all');
    await unlockEditing(page);
    await page.locator('#replace-week').click();
    await page.getByText('Semana 2 atualizada.', {exact: true}).waitFor();
    const changed = await saved();
    assert.deepEqual(changed.slice(0, 7), initial.slice(0, 7));
    assert.deepEqual(changed.slice(14), initial.slice(14));
    assert.notDeepEqual(changed.slice(7, 14), initial.slice(7, 14));
    assert.deepEqual(await tableDiets(), expectedDiets);
    await page.locator('#undo').click();
    assert.deepEqual(await saved(), initial);

    await page.getByRole('button', {name: 'Ver análise dos lanches'}).click();
    await page.getByRole('heading', {name: 'Frequência por tipo de lanche'}).waitFor();
    assert(await page.locator('.snack-frequency meter').count() >= 5);
    await page.locator('#snack-analysis summary').filter({hasText: 'Ver registros da base para conferência'}).click();
    await page.getByText(/Sem glúten · Bolo de trigo DM/).waitFor();
    await page.locator('#analysis-diet').selectOption('Low FODMAPs');
    assert.match(await page.locator('#snack-analysis .fruit-metrics').innerText(), /em 28 dias/);
    assert.equal(await page.getByText(/dia\(s\) sem registro/).count(), 0);

    const logic = await page.evaluate(async () => {
      const {analyze, readCycle, generate, serializeCycle, dietOptions, catalogFlags} = await import('/cardapio/lanches-analise.mjs?v=2');
      let seed = 5;
      const rng = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32);
      const generated = generate(null, null, rng);
      const stable = readCycle(serializeCycle(generated));
      const legacy = readCycle(generated.map(day => day.id));
      const regenerated = generate(stable, null, rng);
      const stats = analyze(stable, 'Sem restrição');
      const sample = generated[0];
      const boundary = analyze(Array(28).fill(sample), 'Sem restrição');
      return {
        length: stable.length, distinct: stats.distinct, adjacent: stats.adjacent.length,
        containsSundayMonday: boundary.adjacent.some(p => p.first === 'Semana 1, domingo' && p.second === 'Semana 2, segunda-feira'),
        checked: catalogFlags.length,
        full: [stable, legacy, regenerated].every(cycle => dietOptions.every(diet => analyze(cycle, diet).offered === 28)),
        legacyKeepsNormal: legacy.every((column, day) => column.entries.get('Sem restrição').id === stable[day].entries.get('Sem restrição').id),
      };
    });
    assert.equal(logic.length, 28);
    assert(logic.distinct >= 26);
    assert.equal(logic.adjacent, 0);
    assert.equal(logic.containsSundayMonday, true);
    assert.equal(logic.checked, 2);
    assert.equal(logic.full, true);
    assert.equal(logic.legacyKeepsNormal, true);

    await page.locator('[data-mode="menu"]').click();
    const waiting = page.waitForEvent('download');
    await page.getByRole('button', {name: 'Baixar ODS'}).click();
    const download = await waiting;
    assert.equal(download.suggestedFilename(), 'Cardapio_Lanche_da_Tarde_SND.ods');
    const {readFile} = await import('node:fs/promises');
    const ods = await readFile(await download.path());
    const xml = ods.toString('utf8');
    assert.equal(ods.readUInt32LE(0), 0x04034b50);
    assert.equal((xml.match(/<table:table table:name="Semana [1-4]"/g) ?? []).length, 4);
    assert.match(xml, /LANCHE DA TARDE/);
    assert.match(xml, /Conferir ficha técnica/);
    for (const diet of expectedDiets) assert.equal(xml.split('<text:p>' + diet + '</text:p>').length - 1, 4, diet);
    assert.doesNotMatch(xml, /R\$|Modelo da planilha|Cardápio do Desjejum/i);

    for (const [period, expected] of [['all', 4], ['week', 1]]) {
      await page.locator('#print-period').selectOption(period);
      await page.emulateMedia({media: 'print'});
      const layout = await page.locator('#snack-print').evaluate(el => ({
        visible: getComputedStyle(el).display !== 'none',
        clipped: [...el.querySelectorAll('td, th')].filter(cell => cell.scrollWidth > cell.clientWidth + 1)
          .map(cell => cell.textContent),
      }));
      assert(layout.visible);
      assert.deepEqual(layout.clipped, []);
      const pdf = await page.pdf({preferCSSPageSize: true, printBackground: false});
      assert.equal((pdf.toString('latin1').match(/\/Type\s*\/Page\b/g) ?? []).length, expected);
      await page.emulateMedia({media: 'screen'});
    }

    await page.context().setOffline(true);
    await page.reload();
    await page.locator('#snack-menu table').waitFor();
    assert.deepEqual(initial, await saved());
    await page.context().setOffline(false);
    assert.deepEqual(errors, []);
    console.log('Lanche da tarde: filtros, preservação das dietas, rotatividade, ODS, PDF e modo offline validados.');
  } finally {
    await page.close();
  }
}

export async function verifyEditingLock(browser) {
  const root = 'http://127.0.0.1:4173/cardapio/';
  const pages = [
    ['', 'cardapio-snd:ciclo:1'],
    ['frutas.html', 'cardapio-snd:frutas:1'],
    ['saladas.html', 'cardapio-snd:saladas:1'],
    ['lanches.html', 'cardapio-snd:lanche-da-tarde:1'],
  ];
  const page = await browser.newPage({viewport: {width: 1000, height: 750}});
  try {
    for (const [file, key] of pages) {
      await page.goto(root + file);
      await page.getByText('Cardápio bloqueado para edição', {exact: true}).waitFor();
      const before = await page.evaluate(key => localStorage.getItem(key), key);
      assert(before, 'Ciclo local preservado');
      assert.equal(await page.locator('#generate').isVisible(), false);
      assert.equal(await page.locator('#replace-week').isVisible(), false);
      assert.equal(await page.locator('#print').isVisible(), true);
      assert.equal(await page.locator('#export').isVisible(), true);
      if (!file) {
        await page.locator('#menu [data-open-day]').first().click();
        assert.equal(await page.locator('#day-actions [data-replace]').first().isVisible(), false);
      }
      await page.evaluate(() => {
        for (const button of document.querySelectorAll('[data-cardapio-edit]')) button.click();
      });
      assert.equal(await page.evaluate(key => localStorage.getItem(key), key), before);
      if (!file) await page.locator('#day-dialog .close').click();

      await unlockEditing(page);
      assert.equal(await page.locator('#generate').isVisible(), true);
      await page.getByRole('button', {name: 'Bloquear edição', exact: true}).click();
      assert.equal(await page.locator('#generate').isVisible(), false);
      await unlockEditing(page);
      await page.reload();
      await page.getByText('Cardápio bloqueado para edição', {exact: true}).waitFor();
      assert.equal(await page.evaluate(key => localStorage.getItem(key), key), before);
    }

    await page.getByRole('button', {name: 'Modo apresentação', exact: true}).click();
    assert.equal(new URL(page.url()).searchParams.get('consulta'), '1');
    await page.getByText('Apresentação · Somente consulta', {exact: true}).waitFor();
    assert.equal(await page.getByRole('button', {name: 'Desbloquear edição', exact: true}).isVisible(), false);
    await page.getByRole('link', {name: 'Frutas', exact: true}).click();
    await page.getByText('Apresentação · Somente consulta', {exact: true}).waitFor();
    assert.equal(new URL(page.url()).searchParams.get('consulta'), '1');
    assert.equal(await page.locator('#generate').isVisible(), false);
    await page.locator('[data-week="1"]').click();
    await page.getByRole('heading', {name: 'Semana 2', exact: true}).waitFor();
    assert.equal(await page.locator('#print').isVisible(), true);
    console.log('Edição bloqueada nas quatro abas, ciclos preservados e apresentação sem desbloqueio validadas.');
  } finally {
    await page.close();
  }
}
