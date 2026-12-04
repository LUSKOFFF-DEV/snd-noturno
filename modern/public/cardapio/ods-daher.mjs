import {days, mealFields, mealNames} from './generator.mjs?v=molhos-1';
import {sauceList, sauceNote, useLabel} from './molhos.mjs';

const mime = 'application/vnd.oasis.opendocument.spreadsheet';
const xmlStart = '<?xml version="1.0" encoding="UTF-8"?>';
const namespaces = `xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0"
  xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0"
  xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0"
  xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0"
  xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0"`;
const escapeXml = text => text.replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[char]));
const covered = '<table:covered-table-cell/>';
const row = (cells, style = "AutoRow") => `<table:table-row table:style-name="${style}">${cells}</table:table-row>`;

function cell(value, style, span = '') {
  return `<table:table-cell table:style-name="${style}" office:value-type="string" ${span}><text:p>${escapeXml(value)}</text:p></table:table-cell>`;
}

function mergedCell(value, style, span) {
  return cell(value, style, `table:number-columns-spanned="${span}"`) + covered.repeat(span - 1);
}

function sauceRows(weekRows) {
  const sauces = sauceList(weekRows);
  let output = row(mergedCell('MOLHOS DA SEMANA', 'Section', 8), 'TurnBreak');
  output += row(mergedCell(sauceNote + ' A = almoço · J = jantar.', 'SauceText', 8));
  if (!sauces.length) return output + row(mergedCell('Nenhum molho identificado nas preparações.', 'SauceText', 8));
  output += row(mergedCell('MOLHO', 'Header', 2) + mergedCell('INGREDIENTES', 'Header', 3) + mergedCell('ONDE USAR', 'Header', 3));
  for (const {name, products, dishes} of sauces) {
    output += row(mergedCell(name, 'SauceName', 2) + mergedCell(products, 'SauceText', 3) +
      mergedCell(dishes.map(useLabel).join(' • '), 'SauceText', 3));
  }
  return output;
}

function sheet(menu, week) {
  const mealTitle = `CARDÁPIO ALMOÇO E JANTAR – ${week + 1}ª semana`;
  const start = week * 14;
  let rows = row(cell(mealTitle, 'Title', 'table:number-columns-spanned="8"') + covered.repeat(7));
  const weekDays = days.map(day => cell(day.toLocaleUpperCase('pt-BR'), 'Header')).join('');
  for (const meal of ['almoco', 'jantar']) {
    const offset = meal === 'almoco' ? 0 : 1;
    const meals = days.map((_, day) => menu[start + day * 2 + offset]);
    rows += row(cell(mealNames[meal].toLocaleUpperCase('pt-BR'), 'Section', 'table:number-columns-spanned="8"') +
      covered.repeat(7), meal === 'jantar' ? 'TurnBreak' : 'AutoRow');
    rows += row(cell('PREPARAÇÃO', 'Header') + weekDays);
    for (const [label, ...keys] of mealFields[meal]) {
      const kind = keys[0] === 'cut' ? 'Cut' : keys[0] === 'soup' ? 'Soup' : '';
      for (const [i, key] of keys.entries()) {
        rows += row(cell(i === 0 ? (kind === 'Cut' ? label.toLocaleUpperCase('pt-BR') : label) : '', kind ? kind + 'Header' : 'Label') +
          meals.map(entry => cell(entry[key].replace(/(\d) g\b/g, '$1\u00a0g'),
            kind || (key === 'dish' ? 'Dish' : 'Text'))).join(''));
      }
    }
  }
  rows += sauceRows(menu.slice(start, start + 14));
  return `<table:table table:name="Semana ${week + 1}" table:style-name="Week">
    <table:table-column table:style-name="SectionCol"/>
    <table:table-column table:style-name="DayCol" table:number-columns-repeated="7"/>${rows}</table:table>`;
}

function cellStyle(name, background, color, weight = 'normal', size = 10, extra = '', border = '0.45pt solid #d7d7dc', align = 'center') {
  return `<style:style style:name="${name}" style:family="table-cell">
    <style:table-cell-properties fo:background-color="${background}" fo:border="${border}"
      fo:padding="0.095cm" fo:wrap-option="wrap" style:vertical-align="middle" ${extra}/>
    <style:paragraph-properties fo:text-align="${align}"/>
    <style:text-properties fo:font-family="Arial" fo:font-size="${size}pt" fo:color="${color}" fo:font-weight="${weight}"/>
  </style:style>`;
}

const styles = [
  cellStyle('Title', '#d10b15', '#ffffff', 'bold', 15),
  cellStyle('Header', '#e8e8ec', '#232328', 'bold', 10, 'fo:border-bottom="1.2pt solid #51515a"'),
  cellStyle('Section', '#fff1f2', '#73121b', 'bold', 17, '', '1.2pt solid #73121b'),
  cellStyle('Label', '#f4f4f5', '#53535b', 'bold', 9),
  cellStyle('Text', '#ffffff', '#232328'),
  cellStyle('Dish', '#ffffff', '#232328', 'bold'),
  cellStyle('CutHeader', '#f8dce2', '#73121b', 'bold', 9, 'fo:border-top="1.2pt solid #73121b"'),
  cellStyle('Cut', '#fcebef', '#73121b', 'bold', 10, 'fo:border-bottom="1.2pt solid #73121b"'),
  cellStyle('SoupHeader', '#e8e8ec', '#232328', 'bold', 9),
  cellStyle('Soup', '#f4f4f5', '#232328'),
  cellStyle('SauceName', '#fff1f2', '#73121b', 'bold', 9, '', undefined, 'start'),
  cellStyle('SauceText', '#ffffff', '#232328', 'normal', 8.5, '', undefined, 'start')
].join('');

const manifest = `${xmlStart}<manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0" manifest:version="1.2">
  <manifest:file-entry manifest:full-path="/" manifest:version="1.2" manifest:media-type="${mime}"/>
  <manifest:file-entry manifest:full-path="content.xml" manifest:media-type="text/xml"/>
  <manifest:file-entry manifest:full-path="styles.xml" manifest:media-type="text/xml"/>
</manifest:manifest>`;

const printStyles = `${xmlStart}<office:document-styles ${namespaces} office:version="1.2">
  <office:automatic-styles><style:page-layout style:name="A4">
    <style:page-layout-properties fo:page-width="29.7cm" fo:page-height="21cm" style:print-orientation="landscape"
      fo:margin="0.7cm" />
  </style:page-layout></office:automatic-styles>
  <office:master-styles><style:master-page style:name="Cardapio" style:page-layout-name="A4"/></office:master-styles>
</office:document-styles>`;

const crcTable = Uint32Array.from({length: 256}, (_, n) => {
  for (let bit = 0; bit < 8; bit++) n = n & 1 ? (n >>> 1) ^ 0xedb88320 : n >>> 1;
  return n >>> 0;
});
function crc32(data) {
  let crc = 0xffffffff;
  for (const value of data) crc = (crc >>> 8) ^ crcTable[(crc ^ value) & 255];
  return (crc ^ 0xffffffff) >>> 0;
}

function zipStored(entries) {
  const encode = new TextEncoder();
  const local = [], central = [];
  let offset = 0, centralSize = 0;
  for (const [filename, text] of entries) {
    const name = encode.encode(filename);
    const data = encode.encode(text);
    const crc = crc32(data);
    const localHeader = new DataView(new ArrayBuffer(30));
    localHeader.setUint32(0, 0x04034b50, true);
    localHeader.setUint16(4, 20, true);
    localHeader.setUint16(12, 33, true);
    localHeader.setUint32(14, crc, true);
    localHeader.setUint32(18, data.length, true);
    localHeader.setUint32(22, data.length, true);
    localHeader.setUint16(26, name.length, true);
    local.push(localHeader.buffer, name, data);

    const entry = new DataView(new ArrayBuffer(46));
    entry.setUint32(0, 0x02014b50, true);
    entry.setUint16(4, 20, true);
    entry.setUint16(6, 20, true);
    entry.setUint16(14, 33, true);
    entry.setUint32(16, crc, true);
    entry.setUint32(20, data.length, true);
    entry.setUint32(24, data.length, true);
    entry.setUint16(28, name.length, true);
    entry.setUint32(42, offset, true);
    central.push(entry.buffer, name);

    offset += 30 + name.length + data.length;
    centralSize += 46 + name.length;
  }

  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, entries.length, true);
  end.setUint16(10, entries.length, true);
  end.setUint32(12, centralSize, true);
  end.setUint32(16, offset, true);
  return new Blob([...local, ...central, end.buffer], {type: mime});
}

function workbookToOds(sheets, sheetStyles = "") {
  const content = `${xmlStart}<office:document-content ${namespaces} office:version="1.2">
    <office:automatic-styles>
      ${styles}
      ${sheetStyles}
      <style:style style:name="AutoRow" style:family="table-row">
        <style:table-row-properties style:use-optimal-row-height="true"/>
      </style:style>
      <style:style style:name="TurnBreak" style:family="table-row">
        <style:table-row-properties style:use-optimal-row-height="true" fo:break-before="page"/>
      </style:style>
      <style:style style:name="Week" style:family="table" style:master-page-name="Cardapio">
        <style:table-properties table:display="true" style:writing-mode="lr-tb"/>
      </style:style>
      <style:style style:name="SectionCol" style:family="table-column">
        <style:table-column-properties style:column-width="4.04cm"/>
      </style:style>
      <style:style style:name="DayCol" style:family="table-column">
        <style:table-column-properties style:column-width="3.35cm"/>
      </style:style>
    </office:automatic-styles>
    <office:body><office:spreadsheet>
      ${sheets.join('')}
    </office:spreadsheet></office:body>
  </office:document-content>`;
  return zipStored([['mimetype', mime], ['content.xml', content], ['styles.xml', printStyles], ['META-INF/manifest.xml', manifest]]);
}

export function menuToOds(menu) {
  return workbookToOds([0, 1, 2, 3].map(week => sheet(menu, week)));
}

export function fruitCycleToOds(weeks, weekdays) {
  return weeklyTablesToOds(weeks, weekdays, 'CARDÁPIO DE FRUTAS');
}

export function weeklyTablesToOds(weeks, weekdays, heading) {
  const fruitCell = (value, style) => `<table:table-cell table:style-name="${style}" office:value-type="string">
    ${value.split('\n').map(line => `<text:p>${escapeXml(line)}</text:p>`).join('')}</table:table-cell>`;
  const sheets = weeks.map(({week, sections}) => {
    const title = `${heading} – ${week}ª semana`;
    const rows = sections.map(({title: sectionTitle, rows: offers, notes}, index) =>
      row(mergedCell(title, 'Title', 8), index ? 'TurnBreak' : 'AutoRow') +
      row(mergedCell(sectionTitle.toLocaleUpperCase('pt-BR'), 'Section', 8)) +
      row(fruitCell(sectionTitle.startsWith('Opções') ? 'OPÇÃO' : 'DIETA', 'Header') +
        weekdays.map(day => fruitCell(day.toLocaleUpperCase('pt-BR'), 'Header')).join('')) +
      offers.map(([diet, values, review]) => row(fruitCell(diet, 'Label') +
        values.map(value => fruitCell(value || (review ? 'Conferir' : 'Sem registro'), 'FruitText')).join(''))).join('') +
      [...notes, ...offers.filter(offer => offer[2]).map(([diet, , review]) => diet + '. ' + review)].map(note => row(mergedCell(note, 'SauceText', 8))).join('')
    ).join('');
    return `<table:table table:name="Semana ${week}" table:style-name="Week">
      <table:table-column table:style-name="SectionCol"/>
      <table:table-column table:style-name="DayCol" table:number-columns-repeated="7"/>${rows}</table:table>`;
  });
  return workbookToOds(sheets, cellStyle('FruitText', '#ffffff', '#232328', 'normal', 8.5, '', undefined, 'start'));
}
