import { describe, expect, it } from 'vitest';

import {
  monthExpenseDelta,
  summarizeMonth,
  transactionsInCategory,
} from './monthly-summary';

const rows = [
  { kind: 'expense' as const, amount: 25000, isSavings: false, categoryName: 'Makan' },
  { kind: 'expense' as const, amount: 15000, isSavings: false, categoryName: 'Makan' },
  { kind: 'expense' as const, amount: 10000, isSavings: false, categoryName: 'Transport' },
  { kind: 'expense' as const, amount: 5000, isSavings: false, categoryName: null },
  { kind: 'income' as const, amount: 700000, isSavings: false, categoryName: null },
  { kind: 'expense' as const, amount: 20000, isSavings: true, categoryName: null },
  { kind: 'income' as const, amount: 5000, isSavings: true, categoryName: null },
];

describe('summarizeMonth', () => {
  it('memisahkan konsumsi dan perpindahan tabungan', () => {
    expect(summarizeMonth(rows)).toMatchObject({
      expense: 55000,
      income: 700000,
      savedIn: 20000,
      savedOut: 5000,
      net: 645000,
      count: 7,
    });
  });

  it('mengelompokkan pengeluaran per kategori beserta jumlah transaksinya', () => {
    expect(summarizeMonth(rows).categories).toEqual([
      { name: 'Makan', amount: 40000, count: 2 },
      { name: 'Transport', amount: 10000, count: 1 },
      { name: 'Tanpa kategori', amount: 5000, count: 1 },
    ]);
  });

  it('bulan kosong menghasilkan nol', () => {
    expect(summarizeMonth([])).toEqual({
      expense: 0,
      income: 0,
      savedIn: 0,
      savedOut: 0,
      net: 0,
      count: 0,
      categories: [],
    });
  });
});

describe('monthExpenseDelta', () => {
  it('mengembalikan null bila bulan sebelumnya nol', () => {
    expect(monthExpenseDelta(50000, 0)).toBeNull();
  });

  it('menghitung kenaikan, penurunan, dan sama persis', () => {
    expect(monthExpenseDelta(125000, 100000)).toEqual({ diff: 25000, percent: 25 });
    expect(monthExpenseDelta(70000, 100000)).toEqual({ diff: -30000, percent: -30 });
    expect(monthExpenseDelta(100000, 100000)).toEqual({ diff: 0, percent: 0 });
  });
});

describe('transactionsInCategory', () => {
  it('mengambil transaksi konsumsi sesuai kategori dan mengabaikan tabungan/pemasukan', () => {
    expect(transactionsInCategory(rows, 'Makan')).toHaveLength(2);
    expect(transactionsInCategory(rows, 'Tanpa kategori')).toHaveLength(1);
    expect(transactionsInCategory(rows, 'Lainnya')).toEqual([]);
  });
});
