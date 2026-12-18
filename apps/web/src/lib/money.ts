/** Whole rupiah as decimal text. Amounts never pass through a JS number: they can exceed 2^53. */
export const MAX_AMOUNT = 9223372036854775807n;

/** "" is 0. Digits only: a fraction, an exponent, a sign, a separator or a letter is refused, not stripped. */
export function parseAmount(input: string): bigint | null {
  const text = input.trim();
  if (text === '') return 0n;
  if (!/^\d+$/.test(text)) return null;
  const value = BigInt(text);
  return value > MAX_AMOUNT ? null : value;
}

const GROUPS = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 0 });

/** "Rp 11.100.000" from decimal text or a BigInt. Grouping stays Indonesian in both languages. */
export function rupiah(amount: string | bigint) {
  const value = BigInt(amount);
  return `${value < 0n ? '−' : ''}Rp ${GROUPS.format(value < 0n ? -value : value)}`;
}

export function sumAmounts(values: Array<string | bigint>) {
  return values.reduce<bigint>((sum, value) => sum + BigInt(value), 0n);
}

/** J-000001 from the ledger sequence, as the API's `number`. Used for a number that only the history snapshot carries. */
export function journalNumber(sequence: string) {
  return `J-${sequence.padStart(6, '0')}`;
}
