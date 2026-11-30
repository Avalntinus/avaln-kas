import { applySavingsSweep, resolveRolloverIn, type Settings } from '@/db/repo';
import { startOfWeek, type ISODate } from '@/lib/date';
import type { BudgetSettings, WeekStartDay } from '@/logic/rollover';
import { checkSweep } from '@/logic/savings';
import { closePastWeeks } from '@/logic/weeks';

/**
 * Sweep tabungan otomatis: sekali per bulan pada tanggal pilihan pengguna.
 * Yang disapu adalah sisa yang terbawa masuk ke minggu tempat tanggal itu
 * berada, dan transfernya diberi tanggal sweep itu sendiri — bukan tanggal
 * saat app kebetulan dibuka.
 */
export async function maybeSweepSavings(settings: Settings, today: ISODate): Promise<void> {
  const check = checkSweep({
    today,
    sweepDay: settings.savingsSweepDay,
    enabled: settings.savingsEnabled,
    lastSweepPeriod: settings.lastSweepPeriod,
  });
  if (!check.due) return;

  const weekStart = startOfWeek(check.date, settings.weekStart);
  const rollover = await resolveRolloverIn(weekStart);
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
