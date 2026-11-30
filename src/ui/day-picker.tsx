import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { makeThemedStyles } from '@/theme/theme';
import { radius, size, space, type, type Palette } from '@/theme/tokens';

const DAYS = Array.from({ length: 31 }, (_, index) => index + 1);

export type DayPickerProps = {
  title: string;
  value: number;
  hint?: string;
  onCancel: () => void;
  onSelect: (day: number) => void;
};

/** Pemilih tanggal 1–31 untuk jadwal bulanan (sweep tabungan). */
export function DayPicker({ title, value, hint, onCancel, onSelect }: DayPickerProps) {
  const styles = useStyles();

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onCancel}>
      <View style={styles.backdrop}>
        <SafeAreaView edges={['bottom']} style={styles.panel}>
          <View style={styles.header}>
            <Pressable accessibilityRole="button" onPress={onCancel} hitSlop={space.md}>
              <Text style={styles.cancel}>Batal</Text>
            </Pressable>
            <Text style={styles.title}>{title}</Text>
            <View style={styles.headerSpacer} />
          </View>

          <View style={styles.grid}>
            {DAYS.map((day) => {
              const active = day === value;
              return (
                <Pressable
                  key={day}
                  accessibilityRole="button"
                  accessibilityLabel={`Tanggal ${day}`}
                  accessibilityState={{ selected: active }}
                  onPress={() => onSelect(day)}
                  style={({ pressed }) => [
                    styles.cell,
                    active && styles.cellActive,
                    pressed && styles.cellPressed,
                  ]}
                >
                  <Text style={[styles.cellText, active && styles.cellTextActive]}>{day}</Text>
                </Pressable>
              );
            })}
          </View>

          {hint ? <Text style={styles.hint}>{hint}</Text> : null}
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
      backgroundColor: 'rgba(18, 16, 14, 0.28)',
    },
    panel: {
      backgroundColor: c.bg,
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
    title: {
      ...type.label,
      color: c.ink3,
    },
    cancel: {
      ...type.meta,
      color: c.ink2,
    },
    headerSpacer: {
      width: 44,
    },
    grid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      justifyContent: 'center',
      gap: space.sm,
      marginTop: space.lg,
    },
    cell: {
      width: 44,
      height: 44,
      borderRadius: radius.md,
      backgroundColor: c.sunken,
      alignItems: 'center',
      justifyContent: 'center',
    },
    cellActive: {
      backgroundColor: c.ink,
    },
    cellPressed: {
      opacity: 0.6,
    },
    cellText: {
      ...type.body,
      color: c.ink2,
      fontVariant: ['tabular-nums'],
    },
    cellTextActive: {
      color: c.bg,
      fontWeight: '600',
    },
    hint: {
      ...type.meta,
      color: c.ink3,
      textAlign: 'center',
      marginTop: space.lg,
    },
  }),
);
