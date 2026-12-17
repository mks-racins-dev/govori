import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ProgressChart } from '@/components/progress-chart';
import { Muted } from '@/components/ui';
import { t } from '@/i18n/ru';
import { api, AttemptSummary } from '@/lib/api';
import { formatClock } from '@/lib/format';
import { buildProgress } from '@/lib/progress';
import { usePullRefresh } from '@/lib/refresh';
import { useCategories } from '@/lib/use-categories';
import { colors, fonts, shadow, spacing } from '@/theme';

const HIGH = '8+';

const dayKey = (iso: string) => {
  const d = new Date(iso);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
};

function dayTitle(key: number) {
  const today = dayKey(new Date().toISOString());
  if (key === today) return t.history.today;
  if (key === today - 86_400_000) return t.history.yesterday;
  return new Date(key).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' });
}

/** Recordings grouped by day, newest first. */
function byDay(items: AttemptSummary[]) {
  const groups = new Map<number, AttemptSummary[]>();
  for (const a of items) {
    const k = dayKey(a.createdAt);
    groups.set(k, [...(groups.get(k) ?? []), a]);
  }
  return [...groups.entries()].sort((a, b) => b[0] - a[0]);
}

export default function History() {
  const attempts = useQuery({ queryKey: ['attempts'], queryFn: api.attempts });
  const pull = usePullRefresh(attempts.refetch);
  const [filter, setFilter] = useState<string | null>(null);
  const [by, setBy] = useState<'week' | 'month'>('week');
  const categories = useCategories();
  const data = (attempts.data ?? []).filter((a) =>
    !filter ? true : filter === HIGH ? (a.score ?? 0) >= 8 : a.category === filter,
  );
  const progress = buildProgress(data, by);
  const filters = [
    { key: null, label: t.history.all },
    { key: HIGH, label: t.history.high },
    ...categories.map((c) => ({ key: c.name, label: c.name })),
  ];

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl {...pull} />}>
        <Text style={styles.title}>{t.history.title}</Text>

        {progress && <ProgressChart progress={progress} by={by} onBy={setBy} />}

        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.filters} contentContainerStyle={styles.filtersContent}>
          {filters.map((f) => {
            const on = filter === f.key;
            return (
              <Pressable key={f.label} onPress={() => setFilter(f.key)} style={[styles.chip, on && styles.chipOn]}
                accessibilityRole="button" accessibilityState={{ selected: on }}>
                <Text style={[styles.chipText, on && { color: colors.white, fontFamily: fonts.semibold }]}>{f.label}</Text>
              </Pressable>
            );
          })}
        </ScrollView>

        {attempts.isPending ? (
          <ActivityIndicator color={colors.muted} />
        ) : data.length === 0 ? (
          <Muted style={{ textAlign: 'center', marginTop: spacing(2) }}>{t.home.empty}</Muted>
        ) : (
          byDay(data).map(([key, items]) => (
            <View key={key} style={{ gap: spacing(1) }}>
              <Text style={styles.day}>{dayTitle(key)}</Text>
              <View style={styles.group}>
                {items.map((a, i) => <Row key={a.id} item={a} first={i === 0} />)}
              </View>
            </View>
          ))
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function tone(score: number) {
  if (score >= 8) return { bg: colors.ink, fg: colors.white };
  if (score >= 6) return { bg: '#E3EBFF', fg: '#1F3F9E' };
  return { bg: '#FDE8DC', fg: '#A3400B' };
}

function Row({ item, first }: { item: AttemptSummary; first: boolean }) {
  const done = item.status === 'Done' && item.score !== null;
  const c = done ? tone(item.score!) : { bg: colors.bg, fg: colors.muted };
  return (
    <Pressable onPress={() => router.push(`/attempt/${item.id}`)}
      style={({ pressed }) => [styles.row, !first && styles.divider, pressed && { opacity: 0.6 }]}>
      <View style={[styles.score, { backgroundColor: c.bg }]}>
        {done ? (
          <Text style={[styles.scoreText, { color: c.fg }]}>{String(item.score).replace('.', ',')}</Text>
        ) : item.status === 'Failed' ? (
          <Text style={[styles.scoreText, { color: colors.danger, fontSize: 18 }]}>!</Text>
        ) : (
          <ActivityIndicator color={colors.muted} />
        )}
      </View>
      <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
        <Text style={styles.topic} numberOfLines={1}>{item.topic}</Text>
        <Text style={styles.meta}>
          {item.status === 'Failed' ? t.history.failed : item.status === 'Done' ? `${item.category} · ${formatClock(item.durationSec)}` : t.history.processing}
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: spacing(2.5), paddingTop: spacing(3.5), paddingBottom: spacing(6), gap: spacing(1.75) },
  title: { fontFamily: fonts.bold, fontSize: 30, lineHeight: 34, letterSpacing: -0.9, color: colors.ink },
  // Bleeds to the screen edges so chips scroll under them, while the first chip lines up with the content.
  filters: { marginHorizontal: -spacing(2.5), flexGrow: 0 },
  filtersContent: { gap: spacing(1), paddingHorizontal: spacing(2.5) },
  chip: { height: 34, paddingHorizontal: 14, borderRadius: 17, backgroundColor: colors.card, justifyContent: 'center' },
  chipOn: { backgroundColor: colors.ink },
  chipText: { fontFamily: fonts.medium, fontSize: 13, color: colors.ink },
  day: { fontFamily: fonts.semibold, fontSize: 12, letterSpacing: 1, textTransform: 'uppercase', color: '#6E6E76', paddingLeft: 4, marginTop: spacing(0.5) },
  group: { backgroundColor: colors.card, borderRadius: 22, paddingHorizontal: 14, paddingVertical: 4, ...shadow },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 12 },
  divider: { borderTopWidth: 1, borderTopColor: '#F0F0F3' },
  score: { width: 44, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  scoreText: { fontFamily: fonts.bold, fontSize: 16 },
  topic: { fontFamily: fonts.semibold, fontSize: 15, color: colors.ink },
  meta: { fontFamily: fonts.regular, fontSize: 12, color: '#6E6E76' },
});
