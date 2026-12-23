// The opening balance CSV (apps/web/src/lib/opening-csv.ts): the file rules, the row rules, the missing
// contacts and the template. The web app has no test runner.
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const lib = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../apps/web/src/lib/opening-csv.ts');
const csv = await import(pathToFileURL(lib).href);

const bytes = (text) => new TextEncoder().encode(text);
const read = (text) => csv.readOpeningCsv(bytes(text));
const HEAD = 'kode_akun,nama_akun,debit,kredit,kontak,nomor_dokumen,tanggal_dokumen';

// Encoding: the byte order mark is stripped; anything that is not UTF-8 is refused.
assert.equal(read(`\uFEFF${HEAD}\n1-1010,Kas,5,,,,`).rows[0].kode_akun, '1-1010');
assert.deepEqual(csv.readOpeningCsv(Uint8Array.from([...bytes(`${HEAD}\n1-1010,`), 0xe9, ...bytes(',5,,,,')])), { problem: 'not_utf8' });
assert.deepEqual(csv.readOpeningCsv(Uint8Array.from([0xff, 0xfe, 0x6b, 0x00])), { problem: 'not_utf8' });

// Separator: comma, semicolon and tab; any column order; the three document columns may be missing.
for (const sep of [',', ';', '\t']) {
  const file = read([['kredit', 'kode_akun', 'debit'].join(sep), ['', '1-1010', '5'].join(sep)].join('\r\n'));
  assert.deepEqual(file.rows, [{ row: 2, kode_akun: '1-1010', debit: '5', kredit: '', kontak: '', nomor_dokumen: '', tanggal_dokumen: '' }], JSON.stringify(sep));
}
assert.equal(read('KODE_AKUN;Nama_Akun;Debit;Kredit;;\n1-1010;Kas;1;;;').rows.length, 1);
assert.deepEqual(read('kode_akun,debit,kredit,saldo\n1,1,,'), { problem: 'column', value: 'saldo' });
assert.deepEqual(read('kode_akun,debit,kredit,debit\n1,1,,'), { problem: 'column', value: 'debit' });
assert.deepEqual(read('code,debit,credit\n1,1,'), { problem: 'header' });
assert.deepEqual(read(''), { problem: 'header' });
assert.deepEqual(read('kode_akun,debit,kredit\n1-1010,20,000,000,'), { problem: 'extra_cells', value: '2' });

// Quotes: separators, doubled quotes and line breaks inside a cell; a row number is the spreadsheet's.
{
  const file = read(`${HEAD}\n1-1020,"Piutang, usaha",8,,"PT ""Maju"", Tbk","INV\n101",2026-11-12\n1-1010,Kas,x,,,,`);
  assert.equal(file.rows[0].kontak, 'PT "Maju", Tbk');
  assert.equal(file.rows[0].nomor_dokumen, 'INV\n101');
  assert.equal(file.rows[1].row, 3);
  assert.deepEqual(read(`${HEAD}\n1-1010,"Kas,5,,,,`), { problem: 'unclosed_quote' });
}

// Amounts: digits, full groups of three, a trailing ,00 or .00, blank or a dash.
for (const [text, value] of [
  ['', ''], ['-', ''], ['0', ''], ['12000000', '12000000'], [' 007 ', '7'], ['20.000.000', '20000000'], ['20,000,000', '20000000'],
  ['1.000', '1000'], ['20.000.000,00', '20000000'], ['20,000,000.00', '20000000'], ['5000,00', '5000'], ['5000.00', '5000'],
  ['9223372036854775807', '9223372036854775807'],
]) assert.equal(csv.csvAmount(text), value, `amount ${text}`);
// Refused: other fractions, a minus, brackets, Rp, scientific form, broken groups, too large.
for (const text of ['1,5', '1.50', '100.000,50', '-5', '(5)', 'Rp 5', 'Rp5.000', '2E+07', '2,5E+07', '+5', '1 000', '20.00.000', '20.000,000', '1.000.00', '1,000,00', '0.500', '--', '9223372036854775808']) {
  assert.equal(csv.csvAmount(text), null, `refused ${text}`);
}

// Dates: ISO or day/month/year, and only real days.
assert.equal(csv.csvDate('2026-11-12'), '2026-11-12');
assert.equal(csv.csvDate('12/11/2026'), '2026-11-12');
assert.equal(csv.csvDate('1/2/2026'), '2026-02-01');
assert.equal(csv.csvDate('29/02/2028'), '2028-02-29');
for (const text of ['29/02/2026', '31/11/2026', '11/30/2026', '12-11-2026', '12/11/26', '2026-1-5', '12 Nov 2026', '']) assert.equal(csv.csvDate(text), null, `date ${text}`);

// Formulas: exactly ="..." is its text; every other cell stays text and nothing is evaluated.
{
  const file = read(`${HEAD}\n"=""3-2010""",Laba,,5,,,\n="1-1010",Kas,=1+1,,,,`);
  assert.equal(file.rows[0].kode_akun, '3-2010');
  assert.equal(file.rows[1].kode_akun, '1-1010');
  assert.equal(file.rows[1].debit, '=1+1');
}

// Size: 100 rows pass, 101 and 256 KB are refused; blank rows and untouched template rows do not count.
{
  const many = (n) => `${HEAD}\n${Array.from({ length: n }, (_, i) => `1-${i},Akun,1,,,,`).join('\n')}\n,,,,,,\n\n1-9999,Belum diisi,,,,,`;
  assert.equal(read(many(100)).rows.length, 100);
  assert.deepEqual(read(many(101)), { problem: 'too_many_rows', value: '101' });
  assert.deepEqual(read(`${HEAD}\n1-1010,Kas,,,,,`), { problem: 'no_rows' });
  assert.deepEqual(csv.readOpeningCsv(new Uint8Array(256 * 1024 + 1)), { problem: 'too_large' });
  assert.equal(read(`${HEAD}\n1-1010,${'x'.repeat(200_000)},1,,,,`).rows.length, 1);
}

// Row rules, all rows at once.
const account = (id, code, extra = {}) => ({ id, code, name: `Akun ${code}`, kind: 'asset', parent_id: null, control_subledger: 'none', status: 'active', ...extra });
const accounts = [
  account('group', '1-1000'),
  account('kas', '1-1010', { parent_id: 'group' }),
  account('ar', '1-1020', { parent_id: 'group', control_subledger: 'ar' }),
  account('old', '1-1030', { status: 'archived' }),
  account('ap', '2-1010', { kind: 'liability', control_subledger: 'ap' }),
  account('modal', '3-1010', { kind: 'equity', name: '=Modal' }),
  account('laba', '3-2010', { kind: 'equity', name: 'Saldo laba; "lama"' }),
];
const contact = (id, name, status = 'active', kind = 'customer') => ({ id, name, kind, status });
const contacts = [contact('maju', 'PT Maju'), contact('twin1', 'Kembar'), contact('twin2', 'kembar'), contact('arsip', 'CV Lama', 'archived')];
const check = (lines, cutOff = '2026-11-30') => {
  const file = read(`${HEAD}\n${lines.join('\n')}`);
  return csv.checkOpeningRows(file.rows, { accounts, contacts, cutOff });
};
{
  const { problems } = check([
    '9-9999,?,1,,,,', // 2
    'Mar-10,Laba,,1,,,', // 3
    '1-1030,Arsip,1,,,,', // 4
    '1-1000,Induk,1,,,,', // 5
    '1-1010,Kas,1,1,,,', // 6
    '3-1010,Modal,0,0,,,', // 7
    '3-2010,Laba,2E+07,,,,', // 8
    '1-1020,Piutang,1,,,INV-1,2026-11-12', // 9
    '1-1020,Piutang,1,,Siapa,INV-2,2026-11-12', // 10
    '1-1020,Piutang,1,,Kembar,INV-3,2026-11-12', // 11
    '1-1020,Piutang,1,,PT Maju,,', // 12
    '1-1020,Piutang,1,,PT Maju,INV-4,2026-12-01', // 13
    '1-1020,Piutang,1,,PT Maju,INV-5,31/11/2026', // 14
    '2-1010,Utang,,1,PT Maju,B-1,2026-11-30', // 15: fine
    '2-1010,Utang,,1,pt maju ,B-1,2026-11-01', // 16
  ]);
  assert.deepEqual(problems.map((p) => [p.row, p.code]), [
    [2, 'unknown_code'],
    [3, 'excel_date_code'],
    [4, 'account_inactive'],
    [5, 'account_is_group'],
    [6, 'line_one_side'],
    [7, 'line_one_side'],
    [8, 'excel_number'],
    [9, 'contact_required'],
    [10, 'contact_unknown'],
    [11, 'contact_ambiguous'],
    [12, 'document_required'],
    [12, 'document_required'],
    [13, 'document_after_cutoff'],
    [14, 'bad_date'],
    [16, 'document_duplicate'],
  ]);
}
{
  const { problems } = check(['1-1010,Kas,1,,PT Maju,,', '3-1010,Modal,,1,Orang,X-1,', '3-2010,Laba,,1,,,', '3-2010,Laba,,1,,,', '1-1010,Kas,abc,,,,']);
  assert.deepEqual(problems.map((p) => [p.row, p.code]), [
    [2, 'document_not_allowed'],
    [3, 'document_not_allowed'],
    [5, 'account_duplicate'],
    [6, 'bad_amount'],
    [6, 'account_duplicate'],
  ]);
}
// A good file fills the grid's rows; without a cut-off date the date comparison waits.
{
  const { problems, lines, missing } = check(['1-1010,Kas,"12.000.000",0,,,', '1-1020,Piutang,8000000,,pt maju,INV-101,12/11/2026', '3-1010,Modal,,20000000,,,']);
  assert.deepEqual([problems, missing], [[], []]);
  assert.deepEqual(lines[1], { account: 'ar', contact: 'maju', memo: '', debit: '8000000', credit: '', documentRef: 'INV-101', documentDate: '2026-11-12' });
  assert.equal(lines[0].debit, '12000000');
  assert.deepEqual(check(['1-1020,Piutang,1,,PT Maju,INV-4,2027-01-01'], '').problems, []);
}

// Missing contacts: grouped by name, one entry for a name on both sides, look-alikes flagged, never merged.
{
  const { missing, problems } = check([
    '1-1020,Piutang,1,,CV Karya,A,2026-11-01',
    '1-1020,Piutang,1,,cv karya ,B,2026-11-01',
    '2-1010,Utang,,1,UD Sumber,C,2026-11-01',
    '1-1020,Piutang,1,,Dua Sisi,D,2026-11-01',
    '2-1010,Utang,,1,Dua Sisi,E,2026-11-01',
    '1-1020,Piutang,1,,"P.T. Maju",F,2026-11-01',
    '1-1020,Piutang,1,,Lama,G,2026-11-01',
    '1-1020,Piutang,1,,Karya,H,2026-11-01',
  ]);
  assert.equal(problems.filter((p) => p.code === 'contact_unknown').length, 8);
  assert.deepEqual(missing.map((m) => [m.name, m.kind, m.similar]), [
    ['CV Karya', 'customer', [{ name: 'Karya', archived: false }]],
    ['UD Sumber', 'supplier', []],
    ['Dua Sisi', 'both', []],
    ['P.T. Maju', 'customer', [{ name: 'PT Maju', archived: false }]],
    ['Lama', 'customer', [{ name: 'CV Lama', archived: true }]],
    ['Karya', 'customer', [{ name: 'CV Karya', archived: false }]],
  ]);
  assert.equal(csv.looseKey('PT. Maju, Jaya'), csv.looseKey('maju jaya'));
  assert.notEqual(csv.looseKey('Optima'), csv.looseKey('Oima'));
}

// The template: the accounts that take amounts, codes protected from Excel, names that cannot be formulas,
// and it reads back.
for (const separator of [',', ';']) {
  const template = csv.openingTemplate(accounts, separator);
  assert.ok(template.startsWith(`\uFEFFkode_akun${separator}nama_akun`));
  assert.ok(template.includes(`"=""3-2010"""${separator}"Saldo laba; ""lama"""`), template);
  assert.ok(template.includes(`${separator}'=Modal${separator}`), template);
  assert.ok(!template.includes('1-1000') && !template.includes('1-1030'), 'group and archived accounts are left out');
  assert.deepEqual(read(template), { problem: 'no_rows' });
  const filled = read(template.replace(new RegExp(`("=""3-2010""".*?lama""")\\${separator}\\${separator}`), `$1${separator}${separator}7`));
  assert.deepEqual(filled.rows.map((r) => [r.kode_akun, r.kredit]), [['3-2010', '7']]);
}

console.log('opening CSV checks passed');
