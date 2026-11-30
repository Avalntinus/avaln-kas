import { describe, expect, it } from 'vitest';

import { checkSweep, daysInMonth, monthKey, sweepDateForMonth } from './savings';

describe('savings', () => {
  it('mengambil kunci bulan', () => {
    expect(monthKey('2026-11-24')).toBe('2026-11');
    expect(monthKey('2027-01-01')).toBe('2027-01');
  });

  it('menghitung hari terakhir tiap bulan', () => {
    expect(daysInMonth('2026-01-15')).toBe(31);
    expect(daysInMonth('2026-04-15')).toBe(30);
    expect(daysInMonth('2026-02-10')).toBe(28);
    expect(daysInMonth('2028-02-10')).toBe(29);
  });

  it('memakai tanggal pilihan pengguna di bulan yang sama', () => {
    expect(sweepDateForMonth('2026-11-30', 1)).toBe('2026-11-01');
    expect(sweepDateForMonth('2026-11-30', 25)).toBe('2026-11-25');
  });

  it('menyesuaikan tanggal yang tidak ada di bulan pendek', () => {
    expect(sweepDateForMonth('2026-02-10', 31)).toBe('2026-02-28');
    expect(sweepDateForMonth('2028-02-10', 31)).toBe('2028-02-29');
    expect(sweepDateForMonth('2026-04-10', 30)).toBe('2026-04-30');
  });

  it('menjepit tanggal di luar 1–31', () => {
    expect(sweepDateForMonth('2026-11-10', 0)).toBe('2026-11-01');
    expect(sweepDateForMonth('2026-11-10', 99)).toBe('2026-11-30');
  });

  it('jatuh tempo tepat pada tanggal pilihan, bukan di awal bulan', () => {
    const base = { sweepDay: 1, enabled: true, lastSweepPeriod: null };

    expect(checkSweep({ ...base, today: '2026-11-01' })).toMatchObject({
      due: true,
      date: '2026-11-01',
    });
    expect(checkSweep({ ...base, sweepDay: 25, today: '2026-11-24' }).due).toBe(false);
    expect(checkSweep({ ...base, sweepDay: 25, today: '2026-11-25' })).toMatchObject({
      due: true,
      date: '2026-11-25',
    });
  });

  it('sweep telat tetap memakai tanggal pilihan, bukan tanggal hari ini', () => {
    expect(
      checkSweep({ today: '2026-11-30', sweepDay: 1, enabled: true, lastSweepPeriod: null }),
    ).toMatchObject({ due: true, date: '2026-11-01' });
  });

  it('tidak berulang setelah periode ditandai', () => {
    expect(
      checkSweep({
        today: '2026-12-20',
        sweepDay: 1,
        enabled: true,
        lastSweepPeriod: '2026-12',
      }).due,
    ).toBe(false);
  });

  it('bisa dimatikan', () => {
    expect(
      checkSweep({
        today: '2026-12-20',
        sweepDay: 1,
        enabled: false,
        lastSweepPeriod: null,
      }).due,
    ).toBe(false);
  });
});
