import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';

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

    await page.locator('[data-mode="analysis"]').click();
    await page.getByRole('heading', {name: 'Incidência por fruta'}).waitFor();
    assert.equal(await page.locator('#analysis-diet').inputValue(), '7 - Normal');
    assert(await page.locator('.fruit-chart meter').count() > 4);
    await page.locator('#analysis-diet').selectOption('7C');
    await page.getByText('Preparo a conferir.', {exact: true}).waitFor();

    await page.locator('[data-mode="menu"]').click();
    await page.locator('[data-week="1"]').click();
    await page.locator('#source').selectOption('Segunda semana');
    await page.locator('#menu-meal').selectOption('0');
    await page.locator('#menu-diet').selectOption('DM/CG');
    assert.equal(await page.locator('#fruit-menu tbody td').count(), 7);
    assert.equal(await page.locator('#fruit-menu tbody td').nth(2).textContent(), 'Uva Rubi');
    await page.reload();
    await page.locator('[data-week="1"]').click();
    assert.equal(await page.locator('#source').inputValue(), 'Segunda semana');
    await page.locator('#generate').click();
    assert.notEqual(await page.locator('#source').inputValue(), 'Segunda semana');

    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', {name: 'Baixar planilha ODS'}).click();
    const download = await downloadPromise;
    assert.equal(download.suggestedFilename(), 'Cardapio_Frutas_SND.ods');
    const {readFile} = await import('node:fs/promises');
    const ods = await readFile(await download.path());
    assert.equal(ods.readUInt32LE(0), 0x04034b50);
    assert.match(ods.toString('utf8'), /application\/vnd.oasis.opendocument.spreadsheet/);
    assert.equal((ods.toString('utf8').match(/<table:table table:name="Semana [1-4]"/g) ?? []).length, 4);

    await page.locator('[data-week="0"]').click();
    await page.locator('#source').selectOption('Primeira semana');
    await page.locator('[data-week="2"]').click();
    await page.locator('#source').selectOption('Terceira semana');
    await page.locator('[data-week="3"]').click();
    await page.locator('#source').selectOption('CARPÁDIO 4° SEMANA(1)');
    for (const period of ['all', 'week']) {
      await page.locator('#print-period').selectOption(period);
      await page.emulateMedia({media: 'print'});
      const layout = await page.locator('#fruit-print').evaluate(el => ({
        pages: el.querySelectorAll('.fruit-print-page').length,
        clipped: Array.from(el.querySelectorAll('th, td')).filter(cell => cell.scrollWidth > cell.clientWidth + 1)
          .map(cell => cell.textContent),
        centered: [...el.querySelectorAll('.fruit-section-title')].every(node => getComputedStyle(node).textAlign === 'center')
      }));
      assert(layout.centered);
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
