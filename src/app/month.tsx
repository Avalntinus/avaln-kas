import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { listTransactionsBetween, type Transaction } from '@/db/repo';
import { addMonths, formatMonthYear, formatShortDate, monthEnd, todayISO } from '@/lib/date';
import { transactionLabel } from '@/lib/labels';
import { formatRp, formatSignedRp } from '@/lib/money';
import {
  monthExpenseDelta,
  summarizeMonth,
  transactionsInCategory,
  type MonthDelta,
  type MonthSummary,
} from '@/logic/monthly-summary';
import { makeThemedStyles } from '@/theme/theme';
import { radius, size, space, type, type Palette } from '@/theme/tokens';
import { AmountText } from '@/ui/amount-text';
import { Meter } from '@/ui/meter';
import { Screen } from '@/ui/screen';

export default function MonthScreen() {
  const styles = useStyles();
  const [offset, setOffset] = useState(0);
  const [summary, setSummary] = useState<MonthSummary | null>(null);
  const [delta, setDelta] = useState<MonthDelta | null>(null);
  const [monthRows, setMonthRows] = useState<Transaction[]>([]);
  const [expandedCategory, setExpandedCategory] = useState<string | null>(null);
  const [month, setMonth] = useState(addMonths(todayISO(), 0));

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;

      (async () => {
        const start = addMonths(todayISO(), offset);
        const end = monthEnd(start);
        const prevStart = addMonths(start, -1);
        const prevEnd = monthEnd(prevStart);

        const [rows, prevRows] = await Promise.all([
          listTransactionsBetween(start, end),
          listTransactionsBetween(prevStart, prevEnd),
        ]);
        if (cancelled) return;

        const currentSummary = summarizeMonth(rows);
        const previousSummary = summarizeMonth(prevRows);

        setMonth(start);
        setMonthRows(rows);
        setSummary(currentSummary);
        setDelta(monthExpenseDelta(currentSummary.expense, previousSummary.expense));
      })();

      return () => {
        cancelled = true;
      };
    }, [offset]),
  );

  function shiftMonth(nextOffset: number) {
    setOffset(nextOffset);
    setExpandedCategory(null);
  }

  const maxCategory = summary?.categories[0]?.amount ?? 0;

  return (
    <Screen>
      <View style={styles.header}>
        <Pressable accessibilityRole="button" onPress={() => router.back()} hitSlop={space.md}>
          <Text style={styles.back}>Kembali</Text>
        </Pressable>
        <Text style={styles.label}>Bulanan</Text>
        <View style={styles.headerSpacer} />
      </View>

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.content}>
        <View style={styles.monthNav}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Bulan sebelumnya"
            onPress={() => shiftMonth(offset - 1)}
            hitSlop={space.md}
            style={styles.navButton}
          >
            <Text style={styles.navText}>‹</Text>
          </Pressable>
          <Text style={styles.monthLabel}>{formatMonthYear(month)}</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Bulan berikutnya"
            onPress={() => shiftMonth(Math.min(0, offset + 1))}
            disabled={offset >= 0}
            hitSlop={space.md}
            style={styles.navButton}
          >
            <Text style={[styles.navText, offset >= 0 && styles.navDisabled]}>›</Text>
          </Pressable>
        </View>

        {!summary ? (
          <Text style={styles.muted}>Memuat…</Text>
        ) : summary.count === 0 ? (
          <Text style={styles.empty}>Belum ada transaksi di bulan ini.</Text>
        ) : (
          <>
            <Text style={[styles.label, styles.heroLabel]}>Pengeluaran</Text>
            <AmountText value={summary.expense} variant="display" style={styles.heroAmount} />
            <Text style={styles.subline}>
              {`${summary.count} transaksi · masuk ${formatRp(summary.income)}`}
            </Text>
            {delta ? (
              <Text
                style={[
                  styles.delta,
                  delta.diff > 0 && styles.negative,
                  delta.diff < 0 && styles.positive,
                ]}
              >
                {delta.diff === 0
                  ? 'Sama seperti bulan lalu'
                  : delta.diff > 0
                    ? `Naik ${formatRp(delta.diff)} (+${delta.percent}%) dari bulan lalu`
                    : `Turun ${formatRp(Math.abs(delta.diff))} (${delta.percent}%) dari bulan lalu`}
              </Text>
            ) : null}

            <View style={styles.facts}>
              <Fact label="Pemasukan" value={formatRp(summary.income)} tone="accent" />
              <Fact label="Disisihkan ke tabungan" value={formatRp(summary.savedIn)} />
              {summary.savedOut > 0 ? (
                <Fact label="Ditarik dari tabungan" value={formatRp(summary.savedOut)} />
              ) : null}
              <Fact
                label="Selisih bulan ini"
                value={formatSignedRp(summary.net)}
                tone={summary.net < 0 ? 'danger' : 'accent'}
              />
            </View>

            <View style={styles.divider} />

            <View style={styles.sectionHeader}>
              <Text style={styles.label}>Per kategori</Text>
              <Text style={styles.caption}>ketuk untuk rincian</Text>
            </View>

            {summary.categories.map((category) => {
              const expanded = expandedCategory === category.name;
              const items = expanded ? transactionsInCategory(monthRows, category.name) : [];

              return (
                <View key={category.name} style={styles.category}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityState={{ expanded }}
                    onPress={() => setExpandedCategory(expanded ? null : category.name)}
                    style={({ pressed }) => [pressed && styles.pressed]}
                  >
                    <View style={styles.categoryTop}>
                      <Text style={styles.categoryName}>
                        {`${category.name} `}
                        <Text style={styles.categoryCount}>{`· ${category.count}`}</Text>
                      </Text>
                      <View style={styles.categoryRight}>
                        <AmountText value={category.amount} variant="meta" />
                        <Text style={styles.chevron}>{expanded ? '⌄' : '›'}</Text>
                      </View>
                    </View>
                    <Meter
                      ratio={maxCategory > 0 ? category.amount / maxCategory : 0}
                      zone="accent"
                      height={4}
                    />
                  </Pressable>

                  {expanded ? (
                    <View style={styles.drillList}>
                      {items.map((tx, index) => (
                        <Pressable
                          key={tx.id}
                          accessibilityRole="button"
                          onPress={() =>
                            router.push({ pathname: '/add', params: { id: String(tx.id) } })
                          }
                          style={({ pressed }) => [
                            styles.drillRow,
                            index > 0 && styles.drillRowBorder,
                            pressed && styles.pressed,
                          ]}
                        >
                          <View style={styles.drillMain}>
                            <Text style={styles.drillNote} numberOfLines={1}>
                              {transactionLabel(tx)}
                            </Text>
                            <Text style={styles.drillDate}>{formatShortDate(tx.localDate)}</Text>
                          </View>
                          <AmountText value={tx.amount} variant="meta" />
                        </Pressable>
                      ))}
                    </View>
                  ) : null}
                </View>
              );
            })}
          </>
        )}
      </ScrollView>
    </Screen>
  );
}

function Fact({
  label,
  value,
  tone = 'muted',
}: {
  label: string;
  value: string;
  tone?: 'muted' | 'accent' | 'danger';
}) {
  const styles = useStyles();
  return (
    <View style={styles.factRow}>
      <Text style={styles.factLabel}>{label}</Text>
      <Text
        style={[
          styles.factValue,
          tone === 'accent' && styles.positive,
          tone === 'danger' && styles.negative,
        ]}
      >
        {value}
      </Text>
    </View>
  );
}

const useStyles = makeThemedStyles((c: Palette) =>
  StyleSheet.create({
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      minHeight: size.touch,
    },
    headerSpacer: {
      width: 56,
    },
    back: {
      ...type.meta,
      color: c.ink2,
      width: 56,
    },
    label: {
      ...type.label,
      color: c.ink3,
    },
    content: {
      paddingBottom: space.huge,
    },
    monthNav: {
      marginTop: space.md,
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
    heroLabel: {
      marginTop: space.lg,
    },
    heroAmount: {
      fontSize: 40,
      lineHeight: 46,
      marginTop: space.xs,
    },
    subline: {
      ...type.meta,
      color: c.ink2,
      marginTop: space.xs,
    },
    delta: {
      ...type.meta,
      fontSize: 13,
      color: c.ink3,
      marginTop: space.xs,
    },
    facts: {
      marginTop: space.lg,
      gap: space.sm,
    },
    factRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    factLabel: {
      ...type.meta,
      color: c.ink2,
    },
    factValue: {
      ...type.meta,
      color: c.ink,
    },
    positive: {
      color: c.accent,
    },
    negative: {
      color: c.danger,
    },
    divider: {
      height: size.hairline,
      backgroundColor: c.hairline,
      marginTop: space.xl,
    },
    sectionHeader: {
      marginTop: space.lg,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    caption: {
      ...type.meta,
      fontSize: 12,
      color: c.ink3,
    },
    category: {
      marginTop: space.lg,
    },
    categoryTop: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: space.xs,
      minHeight: 28,
    },
    categoryName: {
      ...type.body,
      color: c.ink,
    },
    categoryCount: {
      ...type.meta,
      fontSize: 13,
      color: c.ink3,
    },
    categoryRight: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: space.xs,
    },
    chevron: {
      ...type.meta,
      color: c.ink3,
      marginTop: -2,
    },
    pressed: {
      opacity: 0.6,
    },
    drillList: {
      marginTop: space.sm,
      paddingLeft: space.md,
      borderLeftWidth: size.hairline,
      borderLeftColor: c.hairline,
    },
    drillRow: {
      minHeight: size.touch,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: space.md,
    },
    drillRowBorder: {
      borderTopWidth: size.hairline,
      borderTopColor: c.hairline,
    },
    drillMain: {
      flexShrink: 1,
    },
    drillNote: {
      ...type.meta,
      color: c.ink,
    },
    drillDate: {
      ...type.meta,
      fontSize: 12,
      color: c.ink3,
      marginTop: 2,
    },
    muted: {
      ...type.meta,
      color: c.ink2,
      marginTop: space.lg,
    },
    empty: {
      ...type.meta,
      color: c.ink3,
      marginTop: space.xl,
    },
  }),
);
