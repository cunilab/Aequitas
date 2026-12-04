const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const MONTHS_LONG = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];

const group = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 0 });

/** 11100000 -> "11.100.000" (whole Rupiah, dot grouping). */
export const num = (n: number) => (n < 0 ? '−' : '') + group.format(Math.abs(n));

/** 11100000 -> "Rp 11.100.000"; negatives as "−Rp 396.000". */
export const rp = (n: number) => (n < 0 ? '−' : '') + 'Rp ' + group.format(Math.abs(n));

/** "2026-12-20" or "2026-12-20T14:05" -> "20 Des 2026". */
export function date(iso: string) {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return `${d} ${MONTHS[m - 1]} ${y}`;
}

/** "2026-12-20T14:05" -> "20 Des 2026, 14.05". */
export const dateTime = (iso: string) => `${date(iso)}, ${iso.slice(11, 16).replace(':', '.')}`;

/** "2026-12" -> "Desember 2026". */
export function period(ym: string) {
  const [y, m] = ym.split('-').map(Number);
  return `${MONTHS_LONG[m - 1]} ${y}`;
}
