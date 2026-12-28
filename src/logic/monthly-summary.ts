import type { Transaction } from '../db/repo';

export interface CategoryTotal {
  name: string;
  amount: number;
  count: number;
}

export interface MonthSummary {
  expense: number;
  income: number;
  /** Disisihkan ke tabungan pada bulan itu. */
  savedIn: number;
  /** Ditarik dari tabungan pada bulan itu. */
  savedOut: number;
  /** income − expense (konsumsi), tidak termasuk perpindahan tabungan. */
  net: number;
  count: number;
  categories: CategoryTotal[];
}

export interface MonthDelta {
  /** current − previous (positif = pengeluaran naik, negatif = turun). */
  diff: number;
  /** Persentase bulat dibanding bulan sebelumnya. */
  percent: number;
}

export function summarizeMonth(
  rows: readonly Pick<Transaction, 'kind' | 'amount' | 'isSavings' | 'categoryName'>[],
): MonthSummary {
  let expense = 0;
  let income = 0;
  let savedIn = 0;
  let savedOut = 0;
  let count = 0;
  const byCategory = new Map<string, { amount: number; count: number }>();

  for (const row of rows) {
    count += 1;

    if (row.isSavings) {
      if (row.kind === 'expense') savedIn += row.amount;
      else savedOut += row.amount;
      continue;
    }

    if (row.kind === 'expense') {
      expense += row.amount;
      const name = row.categoryName ?? 'Tanpa kategori';
      const entry = byCategory.get(name);
      if (entry) {
        entry.amount += row.amount;
        entry.count += 1;
      } else {
        byCategory.set(name, { amount: row.amount, count: 1 });
      }
    } else {
      income += row.amount;
    }
  }

  const categories = [...byCategory.entries()]
    .map(([name, entry]) => ({ name, amount: entry.amount, count: entry.count }))
    .sort((a, b) => b.amount - a.amount);

  return {
    expense,
    income,
    savedIn,
    savedOut,
    net: income - expense,
    count,
    categories,
  };
}

/**
 * Selisih pengeluaran bulan ini vs bulan sebelumnya.
 * Mengembalikan null bila bulan sebelumnya belum punya pengeluaran.
 */
export function monthExpenseDelta(current: number, previous: number): MonthDelta | null {
  if (!Number.isFinite(previous) || previous <= 0) return null;
  const diff = Math.round(current) - Math.round(previous);
  const percent = Math.round((diff / previous) * 100);
  return { diff, percent };
}

/** Ambil daftar transaksi pengeluaran konsumsi yang masuk kategori `categoryName`. */
export function transactionsInCategory<
  T extends Pick<Transaction, 'kind' | 'isSavings' | 'categoryName'>,
>(rows: readonly T[], categoryName: string): T[] {
  return rows.filter(
    (row) =>
      row.kind === 'expense' &&
      !row.isSavings &&
      (row.categoryName ?? 'Tanpa kategori') === categoryName,
  );
}
