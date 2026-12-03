import { applySavingsSweep, resolveRolloverIn, type Settings } from '@/db/repo';
import { addDays, startOfWeek, type ISODate } from '@/lib/date';
import type { BudgetSettings, WeekStartDay } from '@/logic/rollover';
import { checkSweep, checkWeeklySweep } from '@/logic/savings';
import { closePastWeeks } from '@/logic/weeks';

/**
 * Sweep tabungan otomatis, sekali per periode:
 *
 * - `week`: sisa minggu sebelumnya, ditransfer pada hari terakhir minggu itu.
 * - `month`: sisa yang terbawa masuk ke minggu tempat tanggal pilihan.
 *
 * Keduanya memakai tanggal jatuh tempo yang tetap (bukan tanggal app dibuka),
 * dan tidak pernah menyapu saldo minus.
 */
export async function maybeSweepSavings(settings: Settings, today: ISODate): Promise<void> {
  const enabled = settings.savingsEnabled;
  const lastSweepPeriod = settings.lastSweepPeriod;

  const check =
    settings.savingsSweepCycle === 'week'
      ? checkWeeklySweep({
          today,
          weekStart: settings.weekStart,
          startedOn: settings.startedOn,
          enabled,
          lastSweepPeriod,
        })
      : checkSweep({
          today,
          sweepDay: settings.savingsSweepDay,
          enabled,
          lastSweepPeriod,
        });

  if (!check.due) return;

  const sweptWeek = startOfWeek(check.date, settings.weekStart);
  // Mingguan: sisa keluar dari minggu yang disapu. Bulanan: sisa yang masuk ke
  // minggu tempat tanggal sweep, karena transfernya mendarat di minggu itu.
  const rolloverFrom = settings.savingsSweepCycle === 'week' ? addDays(sweptWeek, 7) : sweptWeek;

  const rollover = await resolveRolloverIn(rolloverFrom);
  const amount = Math.max(0, Math.round(rollover));

  await applySavingsSweep({ period: check.period, amount, date: check.date });

  if (amount > 0) {
    const budget: BudgetSettings = {
      dailyTarget: settings.dailyTarget,
      weeklyBudget: settings.weeklyBudget,
      weekStart: settings.weekStart as WeekStartDay,
      debtFloor: settings.debtFloor,
      startedOn: settings.startedOn,
    };
    // Bekukan ulang minggu yang memuat transfer sweep.
    await closePastWeeks(budget, today);
  }
}
