import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import type { SQLiteDatabase } from 'expo-sqlite';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { parseBackup } from '../lib/backup';
import { closePastWeeks } from '../logic/weeks';
import { setDbForTest } from './index';
import {
  addCategory,
  addTransaction,
  applySavingsSweep,
  deleteCategory,
  exportBackup,
  getSavingsBalance,
  getSettings,
  getWeekRow,
  importBackup,
  listCategories,
  queryTransactions,
  resolveRolloverIn,
  updateSettings,
  updateTransaction,
} from './repo';
import { DATABASE_VERSION, migrate } from './schema';

vi.mock('expo-sqlite', () => ({}));

function normalizeParams(args: unknown[]): SQLInputValue[] {
  if (args.length === 1 && Array.isArray(args[0])) {
    return args[0] as SQLInputValue[];
  }
  return args as SQLInputValue[];
}

/**
 * Adapter tipis di atas `node:sqlite` agar test menjalankan migrasi dan query
 * SQLite asli tanpa perlu runtime Android/Expo.
 */
function createMemoryDb(): { db: SQLiteDatabase; raw: DatabaseSync } {
  const raw = new DatabaseSync(':memory:');

  const adapter = {
    async execAsync(source: string): Promise<void> {
      raw.exec(source);
    },
    async runAsync(
      source: string,
      ...params: unknown[]
    ): Promise<{ changes: number; lastInsertRowId: number }> {
      const stmt = raw.prepare(source);
      const res = stmt.run(...normalizeParams(params));
      return {
        changes: Number(res.changes),
        lastInsertRowId: Number(res.lastInsertRowid),
      };
    },
    async getFirstAsync<T>(source: string, ...params: unknown[]): Promise<T | null> {
      const stmt = raw.prepare(source);
      const row = stmt.get(...normalizeParams(params));
      return (row as T | undefined) ?? null;
    },
    async getAllAsync<T>(source: string, ...params: unknown[]): Promise<T[]> {
      const stmt = raw.prepare(source);
      return stmt.all(...normalizeParams(params)) as T[];
    },
    async withTransactionAsync(task: () => Promise<void>): Promise<void> {
      raw.exec('BEGIN');
      try {
        await task();
        raw.exec('COMMIT');
      } catch (error) {
        raw.exec('ROLLBACK');
        throw error;
      }
    },
  };

  return { db: adapter as unknown as SQLiteDatabase, raw };
}

describe('SQLite integration (repo + closePastWeeks + backup)', () => {
  let raw: DatabaseSync;

  beforeEach(async () => {
    const created = createMemoryDb();
    raw = created.raw;
    await migrate(created.db);
    setDbForTest(created.db);
  });

  afterEach(() => {
    setDbForTest(null);
    raw.close();
  });

  it('menjalankan seluruh migrasi sampai DATABASE_VERSION dengan seed awal', async () => {
    const version = raw.prepare('PRAGMA user_version').get() as { user_version: number };
    expect(version.user_version).toBe(DATABASE_VERSION);

    const settings = await getSettings();
    expect(settings.weeklyBudget).toBe(210000);
    expect(settings.onboarded).toBe(false);

    const categories = await listCategories();
    expect(categories.map((c) => c.name)).toEqual(['Makan', 'Transport', 'Jajan', 'Lainnya']);
  });

  it('menjaga rantai rollover lintas beberapa minggu saat cache kosong', async () => {
    await updateSettings({
      weeklyBudget: 210000,
      dailyTarget: 30000,
      weekStart: 1,
      debtFloor: -210000,
      startedOn: '2026-11-02',
      onboarded: true,
    });

    // W-3 (2026-11-02): pool 210rb, belanja 180rb -> rolloverOut +30rb
    await addTransaction({ amount: 180000, localDate: '2026-11-03', note: 'Belanja W-3' });
    // W-2 (2026-11-09): pool 210rb + 30rb = 240rb, belanja 200rb -> rolloverOut +40rb
    await addTransaction({ amount: 200000, localDate: '2026-11-10', note: 'Belanja W-2' });
    // W-1 (2026-11-16): pool 210rb + 40rb + masuk 50rb = 300rb, belanja 290rb -> rolloverOut +10rb
    await addTransaction({ kind: 'income', amount: 50000, localDate: '2026-11-17', note: 'Bonus' });
    await addTransaction({ amount: 290000, localDate: '2026-11-18', note: 'Belanja W-1' });

    const settings = await getSettings();
    await closePastWeeks(
      {
        dailyTarget: settings.dailyTarget,
        weeklyBudget: settings.weeklyBudget,
        weekStart: 1,
        debtFloor: settings.debtFloor,
        startedOn: settings.startedOn,
      },
      '2026-11-23',
    );

    expect(await getWeekRow('2026-11-02')).toMatchObject({
      rolloverIn: 0,
      spent: 180000,
      rolloverOut: 30000,
    });
    expect(await getWeekRow('2026-11-09')).toMatchObject({
      rolloverIn: 30000,
      spent: 200000,
      rolloverOut: 40000,
    });
    expect(await getWeekRow('2026-11-16')).toMatchObject({
      rolloverIn: 40000,
      budget: 260000,
      spent: 290000,
      rolloverOut: 10000,
    });
    expect(await resolveRolloverIn('2026-11-23')).toBe(10000);
  });

  it('meng-invalidasi cache minggu lama ketika tanggal transaksi diubah ke minggu lain', async () => {
    await updateSettings({
      weeklyBudget: 210000,
      dailyTarget: 30000,
      weekStart: 1,
      debtFloor: -210000,
      startedOn: '2026-11-09',
      onboarded: true,
    });

    await addTransaction({ amount: 20000, localDate: '2026-11-09', note: 'Sarapan' });
    const tx = await addTransaction({ amount: 100000, localDate: '2026-11-10', note: 'Kopi' });
    await addTransaction({ amount: 50000, localDate: '2026-11-17', note: 'Makan' });

    const budgetSettings = {
      dailyTarget: 30000,
      weeklyBudget: 210000,
      weekStart: 1 as const,
      debtFloor: -210000,
      startedOn: '2026-11-09',
    };

    await closePastWeeks(budgetSettings, '2026-11-23');
    expect((await getWeekRow('2026-11-09'))?.spent).toBe(120000);
    expect((await getWeekRow('2026-11-16'))?.spent).toBe(50000);

    // Pindahkan transaksi 100rb dari W-2 (10 Nov) ke W-1 (18 Nov).
    await updateTransaction(tx.id, { localDate: '2026-11-18' });

    // Kedua minggu harus ter-invalidasi (bukan hanya minggu tujuan).
    expect(await getWeekRow('2026-11-09')).toBeNull();
    expect(await getWeekRow('2026-11-16')).toBeNull();

    await closePastWeeks(budgetSettings, '2026-11-23');
    expect((await getWeekRow('2026-11-09'))?.spent).toBe(20000);
    expect((await getWeekRow('2026-11-09'))?.rolloverOut).toBe(190000);
    expect((await getWeekRow('2026-11-16'))?.spent).toBe(150000);
    expect((await getWeekRow('2026-11-16'))?.rolloverIn).toBe(190000);
    expect((await getWeekRow('2026-11-16'))?.rolloverOut).toBe(250000);
  });

  it('memulihkan startedOn, lastSweepPeriod mingguan, onboarded, dan daftar kategori saat backup/restore', async () => {
    const initialCats = await listCategories();
    await deleteCategory(initialCats[3].id); // hapus 'Lainnya'
    await addCategory('Olahraga');

    await updateSettings({
      weeklyBudget: 350000,
      dailyTarget: 50000,
      weekStart: 1,
      debtFloor: -350000,
      onboarded: true,
      startedOn: '2026-10-05',
      themeMode: 'dark',
      savingsEnabled: true,
      savingsSweepCycle: 'week',
      lastSweepPeriod: '2026-11-16',
      savingsOffset: 25000,
      savingsTarget: 1000000,
    });

    await addTransaction({ amount: 45000, localDate: '2026-10-06', note: 'Lari' });
    const exported = await exportBackup();
    const parsed = parseBackup(JSON.stringify(exported));

    // Simulasi install ulang di perangkat baru.
    const fresh = createMemoryDb();
    await migrate(fresh.db);
    setDbForTest(fresh.db);

    try {
      await importBackup(parsed);
      const restored = await getSettings();
      expect(restored.onboarded).toBe(true);
      expect(restored.startedOn).toBe('2026-10-05');
      expect(restored.themeMode).toBe('dark');
      expect(restored.savingsSweepCycle).toBe('week');
      expect(restored.lastSweepPeriod).toBe('2026-11-16');
      expect(restored.savingsOffset).toBe(25000);
      expect(restored.savingsTarget).toBe(1000000);

      const restoredCats = await listCategories();
      expect(restoredCats.map((c) => c.name)).toEqual(['Makan', 'Transport', 'Jajan', 'Olahraga']);
    } finally {
      setDbForTest(null);
      fresh.raw.close();
    }
  });

  it('menurunkan startedOn dari transaksi tertua saat mengimpor backup lama tanpa field startedOn', async () => {
    const legacy = parseBackup(
      JSON.stringify({
        app: 'budgeting',
        version: 1,
        exportedAt: '2026-11-23T00:00:00.000Z',
        settings: {
          dailyTarget: 30000,
          weeklyBudget: 210000,
          weekStart: 1,
          debtFloor: -210000,
        },
        categories: ['Makan'],
        transactions: [
          {
            kind: 'expense',
            amount: 20000,
            category: 'Makan',
            note: 'Soto',
            localDate: '2026-10-12',
            occurredAt: 1_791_800_000_000,
          },
          {
            kind: 'expense',
            amount: 15000,
            category: 'Makan',
            note: 'Bakso',
            localDate: '2026-11-01',
            occurredAt: 1_793_500_000_000,
          },
        ],
      }),
    );

    await importBackup(legacy);
    const settings = await getSettings();
    expect(settings.onboarded).toBe(true);
    expect(settings.startedOn).toBe('2026-10-12');
  });

  it('mencegah sweep ganda untuk periode yang sama', async () => {
    await applySavingsSweep({ period: '2026-11-16', amount: 50000, date: '2026-11-22' });
    await applySavingsSweep({ period: '2026-11-16', amount: 50000, date: '2026-11-22' });

    expect(await getSavingsBalance()).toBe(50000);
    expect((await getSettings()).lastSweepPeriod).toBe('2026-11-16');
  });

  it('mendukung pencarian, filter jenis/kategori, dan paginasi tanpa batas 70 hari di queryTransactions', async () => {
    const cats = await listCategories();
    const makanId = cats.find((c) => c.name === 'Makan')!.id;
    const transportId = cats.find((c) => c.name === 'Transport')!.id;

    // Transaksi lama > 70 hari lalu tetap dapat ditemukan.
    await addTransaction({
      amount: 18000,
      categoryId: makanId,
      note: 'Kopi susu 50% gula',
      localDate: '2025-05-10',
    });
    await addTransaction({
      amount: 25000,
      categoryId: transportId,
      note: 'Bensin motor',
      localDate: '2026-11-20',
    });
    await addTransaction({
      kind: 'income',
      amount: 500000,
      note: 'Bonus proyek',
      localDate: '2026-11-21',
    });
    await addTransaction({
      kind: 'expense',
      amount: 40000,
      isSavings: true,
      note: 'Sisihkan manual',
      localDate: '2026-11-22',
    });

    // Pencarian case-insensitive di catatan + literal '%' tidak bertindak sebagai wildcard.
    const byNote = await queryTransactions({ search: '50%', limit: 10 });
    expect(byNote.items.map((t) => t.note)).toEqual(['Kopi susu 50% gula']);
    expect(byNote.hasMore).toBe(false);

    // Pencarian berdasarkan nama kategori.
    const byCatText = await queryTransactions({ search: 'transport', limit: 10 });
    expect(byCatText.items).toHaveLength(1);
    expect(byCatText.items[0].note).toBe('Bensin motor');

    // Filter jenis: pengeluaran konsumsi tidak memasukkan tabungan.
    const onlyExpense = await queryTransactions({ kind: 'expense', limit: 10 });
    expect(onlyExpense.items).toHaveLength(2);
    expect(onlyExpense.items.every((t) => t.kind === 'expense' && !t.isSavings)).toBe(true);

    const onlyIncome = await queryTransactions({ kind: 'income', limit: 10 });
    expect(onlyIncome.items.map((t) => t.note)).toEqual(['Bonus proyek']);

    const onlySavings = await queryTransactions({ kind: 'savings', limit: 10 });
    expect(onlySavings.items.map((t) => t.note)).toEqual(['Sisihkan manual']);

    // Filter kategori ID.
    const byCatId = await queryTransactions({ categoryId: makanId, limit: 10 });
    expect(byCatId.items.map((t) => t.localDate)).toEqual(['2025-05-10']);

    // Paginasi: limit 2 dari 4 item harus menandai hasMore = true.
    const page1 = await queryTransactions({ limit: 2 });
    expect(page1.items).toHaveLength(2);
    expect(page1.hasMore).toBe(true);
    expect(page1.items[0].localDate).toBe('2026-11-22');

    const pageAll = await queryTransactions({ limit: 4 });
    expect(pageAll.items).toHaveLength(4);
    expect(pageAll.hasMore).toBe(false);
    expect(pageAll.items[3].localDate).toBe('2025-05-10');
  });
});
