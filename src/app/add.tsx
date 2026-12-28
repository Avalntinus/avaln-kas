import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  addTransaction,
  getTransaction,
  listCategories,
  updateTransaction,
  type Category,
  type TransactionKind,
} from '@/db/repo';
import { refreshBudgetWidget } from '@/features/widget/refresh';
import { addDays, formatDayMonth, todayISO, type ISODate } from '@/lib/date';
import { digitsToAmount, formatRp, normalizeNote } from '@/lib/money';
import { makeThemedStyles, useTheme } from '@/theme/theme';
import { radius, size, space, type, type Palette } from '@/theme/tokens';
import { DatePicker } from '@/ui/date-picker';
import { MoneyPad } from '@/ui/money-pad';
import { ScreenBody } from '@/ui/motion';

const MAX_DIGITS = 12;

/** Dipisah di level modul supaya tidak dianggap pemanggilan impure saat render. */
function nowMs(): number {
  return Date.now();
}

export default function AddScreen() {
  const styles = useStyles();
  const { colors } = useTheme();
  const params = useLocalSearchParams<{
    id?: string;
    amount?: string;
    kind?: string;
    note?: string;
    date?: string;
    categoryId?: string;
  }>();
  const editingId = params.id ? Number(params.id) : null;

  const [kind, setKind] = useState<TransactionKind>('expense');
  const [isSavings, setIsSavings] = useState(false);
  const [localDate, setLocalDate] = useState<ISODate>(todayISO());
  const [occurredAt, setOccurredAt] = useState<number>(nowMs);
  const [digits, setDigits] = useState('');
  const [note, setNote] = useState('');
  const [categories, setCategories] = useState<Category[]>([]);
  const [categoryId, setCategoryId] = useState<number | null>(null);
  const [pickingDate, setPickingDate] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let cancelled = false;

    (async () => {
      const cats = await listCategories();
      if (cancelled) return;
      setCategories(cats);

      if (editingId) {
        const tx = await getTransaction(editingId);
        if (cancelled || !tx) return;
        setKind(tx.kind);
        setIsSavings(tx.isSavings);
        setDigits(String(tx.amount));
        setNote(tx.note);
        setCategoryId(tx.categoryId);
        setLocalDate(tx.localDate);
        setOccurredAt(tx.occurredAt);
      } else if (params.amount) {
        // Prefill dari layar Tambah cepat.
        const amount = Number(params.amount);
        if (Number.isFinite(amount) && amount > 0) setDigits(String(Math.round(amount)));
        if (params.kind === 'income') setKind('income');
        if (params.note) setNote(params.note);
        if (params.date) {
          setLocalDate(params.date);
          setOccurredAt(
            params.date === todayISO() ? Date.now() : new Date(`${params.date}T12:00:00`).getTime(),
          );
        }
        if (params.categoryId) setCategoryId(Number(params.categoryId));
        else if (cats.length > 0) setCategoryId(cats[0].id);
      } else if (cats.length > 0) {
        setCategoryId(cats[0].id);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [editingId, params.amount, params.categoryId, params.date, params.kind, params.note]);

  const amount = digitsToAmount(digits);
  const canSave = amount > 0 && !saving;
  const isIncome = kind === 'income';

  const today = todayISO();
  const yesterday = addDays(today, -1);
  const isCustomDate = localDate !== today && localDate !== yesterday;
  const dateOptions = [
    { value: today, label: 'Hari ini' },
    { value: yesterday, label: 'Kemarin' },
  ];

  function pickDate(date: ISODate) {
    setLocalDate(date);
    setOccurredAt(date === todayISO() ? nowMs() : new Date(`${date}T12:00:00`).getTime());
  }

  function handleDigit(key: string) {
    if (key === '⌫') {
      setDigits((current) => current.slice(0, -1));
      return;
    }

    setDigits((current) => {
      const next = (current + key).replace(/^0+(?=\d)/, '');
      return next.length > MAX_DIGITS ? current : next;
    });
  }

  function close() {
    if (router.canGoBack()) router.back();
    else router.replace('/');
  }

  async function save() {
    if (!canSave) return;
    setSaving(true);
    try {
      const cleanNote = normalizeNote(note);
      const payload = {
        kind,
        amount,
        categoryId: isIncome || isSavings ? null : categoryId,
        note: cleanNote,
        localDate,
        occurredAt,
      };

      if (editingId) {
        await updateTransaction(editingId, payload);
      } else {
        await addTransaction(payload);
      }
      void refreshBudgetWidget();
      close();
    } finally {
      setSaving(false);
    }
  }

  return (
    <SafeAreaView edges={['top', 'bottom']} style={styles.safe}>
      <ScreenBody style={styles.container}>
        <View style={styles.header}>
          <Pressable accessibilityRole="button" onPress={close} hitSlop={space.md}>
            <Text style={styles.cancel}>Batal</Text>
          </Pressable>
          <Text style={styles.label}>
            {isSavings ? 'Tabungan' : editingId ? 'Ubah' : isIncome ? 'Pemasukan' : 'Pengeluaran'}
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={save}
            disabled={!canSave}
            hitSlop={space.md}
          >
            <Text style={[styles.save, !canSave && styles.saveDisabled]}>Simpan</Text>
          </Pressable>
        </View>

        {isSavings ? (
          <Text style={styles.savingsBanner}>
            {isIncome
              ? 'Penarikan dari tabungan · menambah sisa minggu'
              : 'Setoran ke tabungan · mengurangi sisa minggu'}
          </Text>
        ) : (
          <View style={styles.segment}>
            {(['expense', 'income'] as const).map((value) => {
              const selected = value === kind;
              return (
                <Pressable
                  key={value}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  onPress={() => setKind(value)}
                  style={[styles.segmentItem, selected && styles.segmentItemSelected]}
                >
                  <Text style={[styles.segmentText, selected && styles.segmentTextSelected]}>
                    {value === 'expense' ? 'Pengeluaran' : 'Pemasukan'}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        )}

        <View style={styles.dateRow}>
          <Text style={styles.label}>Tanggal</Text>
          <View style={styles.dateChips}>
            {dateOptions.map((option) => {
              const selected = option.value === localDate;
              return (
                <Pressable
                  key={option.value}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  onPress={() => pickDate(option.value)}
                  style={[styles.dateChip, selected && styles.dateChipSelected]}
                >
                  <Text style={[styles.dateChipText, selected && styles.dateChipTextSelected]}>
                    {option.label}
                  </Text>
                </Pressable>
              );
            })}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Pilih tanggal lain"
              accessibilityState={{ selected: isCustomDate }}
              onPress={() => setPickingDate(true)}
              style={[styles.dateChip, isCustomDate && styles.dateChipSelected]}
            >
              <Text style={[styles.dateChipText, isCustomDate && styles.dateChipTextSelected]}>
                {isCustomDate ? formatDayMonth(localDate) : 'Pilih…'}
              </Text>
            </Pressable>
          </View>
        </View>

        <View style={styles.form}>
          <View style={styles.amountBlock}>
            <Text
              style={[styles.amount, isIncome && styles.amountIncome]}
              numberOfLines={1}
              adjustsFontSizeToFit
            >
              {digits === '' ? 'Rp 0' : formatRp(amount)}
            </Text>
          </View>

          {isSavings ? null : isIncome ? (
            <Text style={styles.incomeHint}>
              Pemasukan menambah budget minggu ini, sisanya ikut terbawa ke minggu depan.
            </Text>
          ) : (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={styles.chipsRow}
              contentContainerStyle={styles.chips}
            >
              {categories.map((category) => {
                const selected = category.id === categoryId;
                return (
                  <Pressable
                    key={category.id}
                    accessibilityRole="button"
                    onPress={() => setCategoryId(category.id)}
                    style={[styles.chip, selected && styles.chipSelected]}
                  >
                    <Text style={[styles.chipText, selected && styles.chipTextSelected]}>
                      {category.name}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          )}

          <TextInput
            value={note}
            onChangeText={setNote}
            placeholder={
              isSavings
                ? 'Catatan tabungan (opsional)'
                : isIncome
                  ? 'Sumber (gaji, bonus, …)'
                  : 'Catatan (opsional)'
            }
            placeholderTextColor={colors.ink3}
            style={styles.note}
            maxLength={120}
            returnKeyType="done"
          />
        </View>

        <MoneyPad onDigit={handleDigit} />
      </ScreenBody>

      {pickingDate ? (
        <DatePicker
          title="Pilih tanggal"
          value={localDate}
          maxDate={today}
          onCancel={() => setPickingDate(false)}
          onSelect={(date) => {
            setPickingDate(false);
            pickDate(date);
          }}
        />
      ) : null}
    </SafeAreaView>
  );
}

const useStyles = makeThemedStyles((c: Palette) =>
  StyleSheet.create({
    safe: {
      flex: 1,
      backgroundColor: c.bg,
    },
    container: {
      flex: 1,
      width: '100%',
      maxWidth: 520,
      alignSelf: 'center',
      paddingHorizontal: space.xl,
      paddingTop: space.lg,
      paddingBottom: space.md,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      minHeight: size.touch,
    },
    label: {
      ...type.label,
      color: c.ink3,
    },
    cancel: {
      ...type.meta,
      color: c.ink2,
    },
    save: {
      ...type.meta,
      color: c.ink,
      fontWeight: '600',
    },
    saveDisabled: {
      color: c.ink3,
    },
    segment: {
      flexDirection: 'row',
      marginTop: space.md,
      padding: 2,
      borderRadius: radius.full,
      backgroundColor: c.sunken,
    },
    segmentItem: {
      flex: 1,
      minHeight: 36,
      borderRadius: radius.full,
      alignItems: 'center',
      justifyContent: 'center',
    },
    segmentItemSelected: {
      backgroundColor: c.surface,
    },
    segmentText: {
      ...type.meta,
      color: c.ink2,
    },
    segmentTextSelected: {
      color: c.ink,
      fontWeight: '600',
    },
    savingsBanner: {
      ...type.meta,
      color: c.ink2,
      marginTop: space.md,
    },
    dateRow: {
      marginTop: space.md,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    dateChips: {
      flexDirection: 'row',
      gap: space.sm,
    },
    dateChip: {
      paddingHorizontal: space.md,
      paddingVertical: 6,
      borderRadius: radius.full,
      borderWidth: size.hairline,
      borderColor: c.hairline,
    },
    dateChipSelected: {
      backgroundColor: c.sunken,
      borderColor: c.ink3,
    },
    dateChipText: {
      ...type.meta,
      fontSize: 13,
      color: c.ink2,
    },
    dateChipTextSelected: {
      color: c.ink,
      fontWeight: '600',
    },
    form: {
      flex: 1,
      justifyContent: 'center',
    },
    amountBlock: {
      alignItems: 'center',
    },
    amount: {
      ...type.display,
      fontSize: 40,
      lineHeight: 48,
      color: c.ink,
      textAlign: 'center',
    },
    amountIncome: {
      color: c.accent,
    },
    incomeHint: {
      ...type.meta,
      color: c.ink3,
      marginTop: space.md,
      marginBottom: space.sm,
    },
    chipsRow: {
      flexGrow: 0,
      flexShrink: 0,
    },
    chips: {
      gap: space.sm,
      paddingVertical: space.lg,
      alignItems: 'center',
    },
    chip: {
      paddingHorizontal: space.md,
      paddingVertical: space.sm,
      borderRadius: radius.full,
      borderWidth: size.hairline,
      borderColor: c.hairline,
    },
    chipSelected: {
      backgroundColor: c.ink,
      borderColor: c.ink,
    },
    chipText: {
      ...type.meta,
      color: c.ink2,
    },
    chipTextSelected: {
      color: c.bg,
    },
    note: {
      ...type.body,
      backgroundColor: c.sunken,
      borderRadius: radius.md,
      paddingHorizontal: space.lg,
      minHeight: size.touch,
      color: c.ink,
    },
  }),
);
