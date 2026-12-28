import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  FlatList,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  deleteTransaction,
  getSettings,
  listCategories,
  queryTransactions,
  type Category,
  type HistoryKindFilter,
  type Transaction,
} from '@/db/repo';
import { refreshBudgetWidget } from '@/features/widget/refresh';
import {
  addDays,
  formatDayMonth,
  formatLongDate,
  startOfWeek,
  type ISODate,
} from '@/lib/date';
import { transactionLabel } from '@/lib/labels';
import { formatRp } from '@/lib/money';
import { makeThemedStyles, useTheme } from '@/theme/theme';
import { radius, size, space, type, type Palette } from '@/theme/tokens';
import { AmountText } from '@/ui/amount-text';
import { ScreenBody } from '@/ui/motion';

type DayGroup = { date: ISODate; expense: number; income: number; items: Transaction[] };
type WeekGroup = { weekStart: ISODate; expense: number; income: number; days: DayGroup[] };

/** Baris datar supaya daftar bisa virtual tanpa merender seluruh riwayat sekaligus. */
type Row =
  | { type: 'week'; key: string; weekStart: ISODate; expense: number; income: number }
  | { type: 'day'; key: string; date: ISODate; expense: number; income: number }
  | { type: 'tx'; key: string; tx: Transaction; divider: boolean };

const PAGE_SIZE = 60;

const KIND_FILTERS: { value: HistoryKindFilter; label: string }[] = [
  { value: 'all', label: 'Semua' },
  { value: 'expense', label: 'Keluar' },
  { value: 'income', label: 'Masuk' },
  { value: 'savings', label: 'Tabungan' },
];

function flatten(weeks: WeekGroup[]): Row[] {
  const rows: Row[] = [];

  for (const week of weeks) {
    rows.push({
      type: 'week',
      key: `w:${week.weekStart}`,
      weekStart: week.weekStart,
      expense: week.expense,
      income: week.income,
    });

    for (const day of week.days) {
      rows.push({
        type: 'day',
        key: `d:${day.date}`,
        date: day.date,
        expense: day.expense,
        income: day.income,
      });

      day.items.forEach((tx, index) => {
        rows.push({ type: 'tx', key: `t:${tx.id}`, tx, divider: index > 0 });
      });
    }
  }

  return rows;
}

export default function HistoryScreen() {
  const styles = useStyles();
  const { colors } = useTheme();
  const [rows, setRows] = useState<Row[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [search, setSearch] = useState('');
  const [kindFilter, setKindFilter] = useState<HistoryKindFilter>('all');
  const [categoryFilter, setCategoryFilter] = useState<number | null>(null);
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [tick, setTick] = useState(0);

  useFocusEffect(
    useCallback(() => {
      setTick((value) => value + 1);
    }, []),
  );

  useEffect(() => {
    let cancelled = false;

    (async () => {
      const [settings, cats, queried] = await Promise.all([
        getSettings(),
        listCategories(),
        queryTransactions({
          search,
          kind: kindFilter,
          categoryId: categoryFilter,
          limit,
        }),
      ]);
      if (cancelled) return;

      const weeks = new Map<ISODate, Map<ISODate, Transaction[]>>();
      for (const row of queried.items) {
        const weekStart = startOfWeek(row.localDate, settings.weekStart);
        if (!weeks.has(weekStart)) weeks.set(weekStart, new Map());
        const days = weeks.get(weekStart)!;
        if (!days.has(row.localDate)) days.set(row.localDate, []);
        days.get(row.localDate)!.push(row);
      }

      const result: WeekGroup[] = [...weeks.entries()]
        .sort((a, b) => (a[0] < b[0] ? 1 : -1))
        .map(([weekStart, days]) => {
          const dayGroups: DayGroup[] = [...days.entries()]
            .sort((a, b) => (a[0] < b[0] ? 1 : -1))
            .map(([date, dayItems]) => ({
              date,
              expense: dayItems
                .filter((item) => item.kind === 'expense' && !item.isSavings)
                .reduce((sum, item) => sum + item.amount, 0),
              income: dayItems
                .filter((item) => item.kind === 'income' && !item.isSavings)
                .reduce((sum, item) => sum + item.amount, 0),
              items: dayItems,
            }));
          return {
            weekStart,
            expense: dayGroups.reduce((sum, day) => sum + day.expense, 0),
            income: dayGroups.reduce((sum, day) => sum + day.income, 0),
            days: dayGroups,
          };
        });

      setCategories(cats);
      setRows(flatten(result));
      setHasMore(queried.hasMore);
      setLoading(false);
    })();

    return () => {
      cancelled = true;
    };
  }, [tick, search, kindFilter, categoryFilter, limit]);

  const hasFilter = search.trim() !== '' || kindFilter !== 'all' || categoryFilter !== null;

  function selectKind(next: HistoryKindFilter) {
    setKindFilter(next);
    if (next !== 'expense' && next !== 'all') setCategoryFilter(null);
    setLimit(PAGE_SIZE);
  }

  function toggleCategory(id: number) {
    if (categoryFilter === id) {
      setCategoryFilter(null);
    } else {
      setCategoryFilter(id);
      if (kindFilter === 'income' || kindFilter === 'savings') setKindFilter('all');
    }
    setLimit(PAGE_SIZE);
  }

  function resetFilters() {
    setSearch('');
    setKindFilter('all');
    setCategoryFilter(null);
    setLimit(PAGE_SIZE);
  }

  function loadMore() {
    if (!hasMore) return;
    setLimit((current) => current + PAGE_SIZE);
  }

  function openActions(tx: Transaction) {
    Alert.alert(formatRp(tx.amount), transactionLabel(tx), [
      {
        text: 'Ubah',
        onPress: () => router.push({ pathname: '/add', params: { id: String(tx.id) } }),
      },
      {
        text: 'Hapus',
        style: 'destructive',
        onPress: async () => {
          await deleteTransaction(tx.id);
          void refreshBudgetWidget();
          setTick((value) => value + 1);
        },
      },
      { text: 'Batal', style: 'cancel' },
    ]);
  }

  function renderRow({ item }: { item: Row }) {
    if (item.type === 'week') {
      return (
        <View style={styles.weekHeader}>
          <Text style={styles.label}>
            {`${formatDayMonth(item.weekStart)} – ${formatDayMonth(addDays(item.weekStart, 6))}`}
          </Text>
          <View style={styles.amounts}>
            <AmountText value={item.expense} variant="meta" tone="muted" />
            {item.income > 0 ? (
              <AmountText value={item.income} variant="meta" tone="accent" signed />
            ) : null}
          </View>
        </View>
      );
    }

    if (item.type === 'day') {
      return (
        <View style={styles.dayHeader}>
          <Text style={styles.dayLabel}>{formatLongDate(item.date)}</Text>
          <View style={styles.amounts}>
            <AmountText value={item.expense} variant="meta" tone="muted" />
            {item.income > 0 ? (
              <AmountText value={item.income} variant="meta" tone="accent" signed />
            ) : null}
          </View>
        </View>
      );
    }

    const { tx } = item;

    return (
      <Pressable
        accessibilityRole="button"
        onPress={() => openActions(tx)}
        style={({ pressed }) => [
          styles.row,
          item.divider && styles.rowBorder,
          pressed && styles.rowPressed,
        ]}
      >
        <Text style={styles.rowNote} numberOfLines={1}>
          {tx.kind === 'income' && !tx.isSavings
            ? `Masuk · ${transactionLabel(tx)}`
            : transactionLabel(tx)}
        </Text>
        <AmountText
          value={tx.amount}
          variant="body"
          tone={
            tx.isSavings
              ? tx.kind === 'income'
                ? 'accent'
                : 'muted'
              : tx.kind === 'income'
                ? 'accent'
                : 'default'
          }
          signed={tx.kind === 'income'}
        />
      </Pressable>
    );
  }

  return (
    <SafeAreaView edges={['top']} style={styles.safe}>
      <ScreenBody style={styles.container}>
        <View style={styles.header}>
          <Pressable accessibilityRole="button" onPress={() => router.back()} hitSlop={space.md}>
            <Text style={styles.back}>Kembali</Text>
          </Pressable>
          <Text style={styles.label}>Riwayat</Text>
          <View style={styles.headerSpacer} />
        </View>

        <View style={styles.searchWrap}>
          <TextInput
            value={search}
            onChangeText={(value) => {
              setSearch(value);
              setLimit(PAGE_SIZE);
            }}
            placeholder="Cari catatan atau kategori…"
            placeholderTextColor={colors.ink3}
            style={styles.searchInput}
            returnKeyType="search"
            maxLength={80}
          />
          {search !== '' ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Hapus pencarian"
              onPress={() => {
                setSearch('');
                setLimit(PAGE_SIZE);
              }}
              hitSlop={space.sm}
            >
              <Text style={styles.clearText}>Hapus</Text>
            </Pressable>
          ) : null}
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.chipsScroll}
          contentContainerStyle={styles.chips}
        >
          {KIND_FILTERS.map((option) => {
            const selected = kindFilter === option.value && categoryFilter === null;
            return (
              <Pressable
                key={option.value}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                onPress={() => selectKind(option.value)}
                style={[styles.chip, selected && styles.chipSelected]}
              >
                <Text style={[styles.chipText, selected && styles.chipTextSelected]}>
                  {option.label}
                </Text>
              </Pressable>
            );
          })}

          {categories.map((category) => {
            const selected = categoryFilter === category.id;
            return (
              <Pressable
                key={category.id}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                onPress={() => toggleCategory(category.id)}
                style={[styles.chip, selected && styles.chipSelected]}
              >
                <Text style={[styles.chipText, selected && styles.chipTextSelected]}>
                  {category.name}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        {loading ? (
          <Text style={styles.empty}>Memuat…</Text>
        ) : rows.length === 0 ? (
          <View style={styles.emptyWrap}>
            <Text style={styles.empty}>
              {hasFilter ? 'Tidak ada transaksi yang cocok.' : 'Belum ada transaksi.'}
            </Text>
            {hasFilter ? (
              <Pressable accessibilityRole="button" onPress={resetFilters} hitSlop={space.sm}>
                <Text style={styles.resetLink}>Reset filter</Text>
              </Pressable>
            ) : null}
          </View>
        ) : (
          <FlatList
            data={rows}
            keyExtractor={(item) => item.key}
            renderItem={renderRow}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.list}
            initialNumToRender={18}
            maxToRenderPerBatch={12}
            windowSize={9}
            removeClippedSubviews
            onEndReached={loadMore}
            onEndReachedThreshold={0.4}
            ListFooterComponent={
              hasMore ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={loadMore}
                  style={({ pressed }) => [styles.loadMore, pressed && styles.rowPressed]}
                >
                  <Text style={styles.loadMoreText}>Muat lebih lama</Text>
                </Pressable>
              ) : undefined
            }
          />
        )}
      </ScreenBody>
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
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      minHeight: size.touch,
    },
    headerSpacer: {
      width: 56,
    },
    label: {
      ...type.label,
      color: c.ink3,
    },
    back: {
      ...type.meta,
      color: c.ink2,
      width: 56,
    },
    searchWrap: {
      marginTop: space.sm,
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: c.sunken,
      borderRadius: radius.md,
      paddingHorizontal: space.md,
      minHeight: size.touch,
      gap: space.sm,
    },
    searchInput: {
      flex: 1,
      ...type.body,
      color: c.ink,
      paddingVertical: space.sm,
    },
    clearText: {
      ...type.meta,
      fontSize: 13,
      color: c.ink2,
    },
    chipsScroll: {
      flexGrow: 0,
      flexShrink: 0,
      marginTop: space.sm,
    },
    chips: {
      gap: space.sm,
      paddingVertical: space.xs,
      alignItems: 'center',
    },
    chip: {
      paddingHorizontal: space.md,
      paddingVertical: 6,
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
      fontSize: 13,
      color: c.ink2,
    },
    chipTextSelected: {
      color: c.bg,
    },
    emptyWrap: {
      marginTop: space.xxl,
      gap: space.md,
    },
    empty: {
      ...type.meta,
      color: c.ink3,
    },
    resetLink: {
      ...type.meta,
      color: c.accent,
    },
    list: {
      paddingBottom: space.huge,
    },
    weekHeader: {
      marginTop: space.xl,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingBottom: space.sm,
      borderBottomWidth: size.hairline,
      borderBottomColor: c.hairline,
    },
    dayHeader: {
      marginTop: space.lg,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    dayLabel: {
      ...type.meta,
      color: c.ink2,
    },
    amounts: {
      flexDirection: 'row',
      gap: space.md,
    },
    row: {
      minHeight: size.touch,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: space.lg,
    },
    rowBorder: {
      borderTopWidth: size.hairline,
      borderTopColor: c.hairline,
    },
    rowPressed: {
      opacity: 0.5,
    },
    rowNote: {
      ...type.body,
      color: c.ink,
      flexShrink: 1,
    },
    loadMore: {
      marginTop: space.xl,
      minHeight: size.touch,
      borderRadius: radius.full,
      borderWidth: size.hairline,
      borderColor: c.hairline,
      alignItems: 'center',
      justifyContent: 'center',
    },
    loadMoreText: {
      ...type.meta,
      color: c.ink2,
    },
  }),
);
