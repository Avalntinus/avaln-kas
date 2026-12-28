import { useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  addDays,
  addMonths,
  dayOfWeek,
  formatMonthYear,
  monthEnd,
  monthStart,
  todayISO,
  type ISODate,
} from '@/lib/date';
import { makeThemedStyles } from '@/theme/theme';
import { radius, size, space, type, type Palette } from '@/theme/tokens';

const WEEKDAY_LABELS = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];

export type DatePickerProps = {
  title: string;
  value: ISODate;
  /** Batas tanggal maksimum yang dapat dipilih (default hari ini). */
  maxDate?: ISODate;
  onCancel: () => void;
  onSelect: (date: ISODate) => void;
};

/** Bangun sel kalender 7 kolom (Senin–Minggu) untuk bulan `month` (YYYY-MM-01). */
function buildCalendarCells(month: ISODate): (ISODate | null)[] {
  const first = monthStart(month);
  const last = monthEnd(first);
  const totalDays = Number(last.slice(8, 10));
  // Konversi Minggu=0..Sabtu=6 menjadi offset Senin=0..Minggu=6.
  const leading = (dayOfWeek(first) + 6) % 7;

  const cells: (ISODate | null)[] = Array.from({ length: leading }, () => null);
  for (let day = 0; day < totalDays; day += 1) {
    cells.push(addDays(first, day));
  }
  while (cells.length % 7 !== 0) cells.push(null);
  return cells;
}

/** Pemilih tanggal kalender minimalis tanpa dependensi eksternal. */
export function DatePicker({ title, value, maxDate, onCancel, onSelect }: DatePickerProps) {
  const styles = useStyles();
  const today = todayISO();
  const limit = maxDate ?? today;
  const [cursorMonth, setCursorMonth] = useState<ISODate>(() => monthStart(value));

  const limitMonth = monthStart(limit);
  const canNext = cursorMonth < limitMonth;
  const cells = buildCalendarCells(cursorMonth);

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onCancel}>
      <View style={styles.backdrop}>
        <SafeAreaView edges={['bottom']} style={styles.panel}>
          <View style={styles.header}>
            <Pressable
              accessibilityRole="button"
              onPress={onCancel}
              hitSlop={space.md}
              style={styles.headerSide}
            >
              <Text style={styles.cancel}>Batal</Text>
            </Pressable>
            <Text style={styles.title}>{title}</Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => onSelect(today)}
              hitSlop={space.md}
              style={[styles.headerSide, styles.headerRight]}
            >
              <Text style={styles.todayAction}>Hari ini</Text>
            </Pressable>
          </View>

          <View style={styles.monthNav}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Bulan sebelumnya"
              onPress={() => setCursorMonth((current) => addMonths(current, -1))}
              hitSlop={space.md}
              style={styles.navButton}
            >
              <Text style={styles.navText}>‹</Text>
            </Pressable>
            <Text style={styles.monthLabel}>{formatMonthYear(cursorMonth)}</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Bulan berikutnya"
              onPress={() => canNext && setCursorMonth((current) => addMonths(current, 1))}
              disabled={!canNext}
              hitSlop={space.md}
              style={styles.navButton}
            >
              <Text style={[styles.navText, !canNext && styles.navDisabled]}>›</Text>
            </Pressable>
          </View>

          <View style={styles.weekRow}>
            {WEEKDAY_LABELS.map((label) => (
              <Text key={label} style={styles.weekday}>
                {label}
              </Text>
            ))}
          </View>

          <View style={styles.grid}>
            {cells.map((date, index) => {
              if (!date) {
                return <View key={`empty-${index}`} style={styles.cellSlot} />;
              }

              const selected = date === value;
              const isToday = date === today;
              const disabled = date > limit;
              const dayNumber = Number(date.slice(8, 10));

              return (
                <View key={date} style={styles.cellSlot}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={date}
                    accessibilityState={{ selected, disabled }}
                    disabled={disabled}
                    onPress={() => onSelect(date)}
                    style={({ pressed }) => [
                      styles.cell,
                      isToday && !selected && styles.cellToday,
                      selected && styles.cellActive,
                      pressed && !disabled && styles.cellPressed,
                    ]}
                  >
                    <Text
                      style={[
                        styles.cellText,
                        disabled && styles.cellTextDisabled,
                        selected && styles.cellTextActive,
                      ]}
                    >
                      {dayNumber}
                    </Text>
                  </Pressable>
                </View>
              );
            })}
          </View>
        </SafeAreaView>
      </View>
    </Modal>
  );
}

const useStyles = makeThemedStyles((c: Palette) =>
  StyleSheet.create({
    backdrop: {
      flex: 1,
      justifyContent: 'flex-end',
      backgroundColor: 'rgba(0, 0, 0, 0.5)',
    },
    panel: {
      width: '100%',
      maxWidth: 520,
      alignSelf: 'center',
      backgroundColor: c.surface,
      borderTopWidth: size.hairline,
      borderTopColor: c.hairline,
      borderTopLeftRadius: radius.md,
      borderTopRightRadius: radius.md,
      paddingHorizontal: space.xl,
      paddingTop: space.lg,
      paddingBottom: space.lg,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      minHeight: size.touch,
    },
    headerSide: {
      width: 64,
    },
    headerRight: {
      alignItems: 'flex-end',
    },
    title: {
      ...type.label,
      color: c.ink3,
    },
    cancel: {
      ...type.meta,
      color: c.ink2,
    },
    todayAction: {
      ...type.meta,
      color: c.accent,
    },
    monthNav: {
      marginTop: space.sm,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    navButton: {
      width: size.touch,
      height: size.touch,
      borderRadius: radius.full,
      alignItems: 'center',
      justifyContent: 'center',
    },
    navText: {
      ...type.title,
      color: c.ink2,
      lineHeight: 28,
    },
    navDisabled: {
      color: c.ink3,
    },
    monthLabel: {
      ...type.body,
      color: c.ink,
    },
    weekRow: {
      flexDirection: 'row',
      marginTop: space.sm,
      marginBottom: space.xs,
    },
    weekday: {
      width: '14.285%',
      textAlign: 'center',
      ...type.label,
      fontSize: 11,
      color: c.ink3,
    },
    grid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
    },
    cellSlot: {
      width: '14.285%',
      alignItems: 'center',
      paddingVertical: 2,
    },
    cell: {
      width: 40,
      height: 40,
      borderRadius: radius.md,
      alignItems: 'center',
      justifyContent: 'center',
    },
    cellToday: {
      borderWidth: size.hairline,
      borderColor: c.accent,
    },
    cellActive: {
      backgroundColor: c.ink,
    },
    cellPressed: {
      opacity: 0.6,
    },
    cellText: {
      ...type.meta,
      color: c.ink,
      fontVariant: ['tabular-nums'],
    },
    cellTextDisabled: {
      color: c.ink3,
      opacity: 0.4,
    },
    cellTextActive: {
      color: c.bg,
      fontWeight: '600',
    },
  }),
);
