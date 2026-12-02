import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';

export async function verifyMenuPrint(browser) {
  const page = await browser.newPage({viewport: {width: 1040, height: 750}});
  try {
    const url = 'http://127.0.0.1:4173/cardapio/';
    await page.goto(url);
    await page.locator('#menu .group').first().waitFor();
    assert.equal(await page.locator('#menu .group th').first().evaluate(el => getComputedStyle(el).textAlign), 'center');

    // Test the longest real descriptions as well as the normal generated cycle.
    for (const longest of [false, true]) {
      if (longest) {
        await page.evaluate(async () => {
          const {catalog} = await import('/cardapio/catalog.mjs?v=producao-2');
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
        return {turns: turns.length, titles: turns.map(turn => turn.querySelector('.group th').textContent),
          center: turns.every(turn => getComputedStyle(turn.querySelector('.group th')).textAlign === 'center'),
          heights: turns.map(turn => Math.round(turn.getBoundingClientRect().height)),
          clipped: clipped.map(cell => cell.textContent)};
      });
      assert.equal(metrics.turns, 8);
      assert.deepEqual(metrics.titles, Array.from({length: 4}, () => ['Almoço', 'Jantar']).flat());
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
        assert(renderedPages.every(text => text.trim()), 'Página em branco na impressão');
      }
      assert.equal(pages, 8, longest ? 'Descrições longas' : 'Ciclo gerado');
      await page.emulateMedia({media: 'screen'});
    }

    await page.locator('[data-mode="analysis"]').click();
    await page.getByRole('heading', {name:'Pontos para revisar'}).waitFor();
    await page.getByRole('heading', {name:'Como as opções se alternam'}).waitFor();
    console.log('Cardápio: PDF com oito páginas, textos longos sem corte e análise por turno.');
  } finally {
    await page.close();
  }
}
