import type { ISODate } from '../lib/date';

/** Kunci periode tabungan: bulan kalender dari tanggal lokal. */
export function monthKey(date: ISODate): string {
  return date.slice(0, 7);
}

/** Jumlah hari dalam bulan tanggal tersebut (28–31). */
export function daysInMonth(date: ISODate): number {
  const year = Number(date.slice(0, 4));
  const month = Number(date.slice(5, 7));
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/**
 * Tanggal sweep pada bulan yang sama dengan `date`.
 *
 * Tanggal pilihan pengguna dipakai apa adanya; kalau bulannya lebih pendek
 * (misal 31 di Februari) dipakai hari terakhir bulan itu.
 */
export function sweepDateForMonth(date: ISODate, sweepDay: number): ISODate {
  const period = monthKey(date);
  const last = daysInMonth(date);
  const day = Math.min(Math.max(1, Math.round(sweepDay)), last);
  return `${period}-${String(day).padStart(2, '0')}`;
}

export interface SweepCheck {
  due: boolean;
  /** Periode (YYYY-MM) yang akan ditandai setelah sweep. */
  period: string;
  /** Tanggal eksekusi yang dipakai sebagai tanggal transfer. */
  date: ISODate;
}

/**
 * Sweep jatuh tempo sekali per bulan, mulai tanggal pilihan pengguna.
 *
 * Kalau app baru dibuka setelah tanggal itu, sweep tetap memakai tanggal
 * pilihan tersebut (bukan tanggal hari ini), dan tidak pernah menagih bulan
 * yang sudah lewat.
 */
export function checkSweep(input: {
  today: ISODate;
  sweepDay: number;
  enabled: boolean;
  lastSweepPeriod: string | null;
}): SweepCheck {
  const period = monthKey(input.today);
  const date = sweepDateForMonth(input.today, input.sweepDay);

  if (!input.enabled || input.lastSweepPeriod === period) {
    return { due: false, period, date };
  }

  return { due: input.today >= date, period, date };
}
