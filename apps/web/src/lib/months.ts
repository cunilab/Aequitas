// Month arithmetic of the statement screens. A month is `YYYY-MM` text.

export const isMonth = (value: string) => /^\d{4}-(0[1-9]|1[0-2])$/.test(value);

export function addMonths(month: string, count: number) {
  const [year, number] = month.split('-').map(Number);
  const index = year * 12 + number - 1 + count;
  return `${String(Math.floor(index / 12)).padStart(4, '0')}-${String((index % 12) + 1).padStart(2, '0')}`;
}

/** The first month of the fiscal year `month` lies in. `startMonth` is 1 to 12. */
export function fiscalStart(month: string, startMonth: number) {
  return addMonths(month, -((Number(month.slice(5)) - startMonth + 12) % 12));
}

/** The three quick choices. */
export function quickRanges(month: string, startMonth: number) {
  const start = fiscalStart(month, startMonth);
  return {
    thisMonth: { from: month, to: month },
    yearToDate: { from: start, to: month },
    lastYear: { from: addMonths(start, -12), to: addMonths(start, -1) },
  };
}
