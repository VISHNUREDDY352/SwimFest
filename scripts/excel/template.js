/* ============================================================
   SwimFest — build the mock-data Excel template
   npm run excel:template  →  excel/templates/SwimFest_mock_data_template.xlsx
   One sheet per table (header row only) plus a "How to fill" sheet.
   ============================================================ */
'use strict';
const path = require('path');
const fs = require('fs');
const XLSX = require('xlsx');
const TABLES = require('./tables');

const out = path.resolve(__dirname, '../../excel/templates/SwimFest_mock_data_template.xlsx');
fs.mkdirSync(path.dirname(out), { recursive: true });

const wb = XLSX.utils.book_new();
const help = [
  ['SwimFest mock data template'],
  ['Fill one sheet per table. Leave a sheet empty (header only) to skip it. Sheet names must stay as they are.'],
  ['Columns marked * are required. _ref is your own short key for a row (e.g. T1); other sheets point at it with ref:T1.'],
  ['Check:  npm run excel:check      Import:  npm run excel:import      Remove what was imported:  npm run excel:undo'],
  [],
  ['Sheet', 'Column', 'Required', 'What to put'],
];
TABLES.forEach(t => {
  help.push([t.table, '', '', t.about]);
  t.cols.forEach(([c, req, note]) => help.push(['', c, req ? 'yes' : '', note]));
});
const hs = XLSX.utils.aoa_to_sheet(help);
hs['!cols'] = [{ wch: 16 }, { wch: 24 }, { wch: 9 }, { wch: 90 }];
XLSX.utils.book_append_sheet(wb, hs, 'How to fill');

TABLES.forEach(t => {
  const ws = XLSX.utils.aoa_to_sheet([t.cols.map(([c, req]) => (req ? c + '*' : c))]);
  ws['!cols'] = t.cols.map(([c]) => ({ wch: Math.max(12, c.length + 4) }));
  XLSX.utils.book_append_sheet(wb, ws, t.table);
});

XLSX.writeFile(wb, out);
console.log('Template written:', path.relative(process.cwd(), out));
