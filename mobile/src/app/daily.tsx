import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { ActivityIndicator, Pressable, Share, StyleSheet, Text, View } from 'react-native';

import { Button, Card, Centered, Header, Muted, Screen } from '@/components/ui';
import { fmt, t } from '@/i18n/ru';
import { api, Daily } from '@/lib/api';
import { recordDaily, timeLeft, useDaily } from '@/lib/engagement';
import { NameMedals } from '@/components/medal';
import { colors, fonts, radius, spacing, type } from '@/theme';

/** The topic of the day: everyone gets the same one; shows the user's place and the day's leaders. */
export default function DailyScreen() {
  const daily = useDaily();
  const me = useQuery({ queryKey: ['me'], queryFn: api.me });

  if (!daily.data) {
    return (
      <Screen scroll={false}>
        <Header title={t.daily.title} />
        <Centered>
          {daily.isError ? (
            <>
              <Muted>{t.common.error}</Muted>
              <Button label={t.common.retry} variant="outline" onPress={() => daily.refetch()} />
            </>
          ) : (
            <ActivityIndicator color={colors.muted} />
          )}
        </Centered>
      </Screen>
    );
  }

  const d = daily.data;
  const left = timeLeft(d.endsAt);
  const share = () =>
    d.mine &&
    Share.share({ message: fmt(t.daily.shareText, { topic: d.topic.text, score: d.mine.score, p: d.mine.betterThanPercent }) });

  return (
    <Screen>
      <Header title={t.daily.title} />

      <View style={styles.topicCard}>
        <View style={styles.topicMeta}>
          <Text style={styles.metaText}>{new Date(d.date).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' })}</Text>
          <Text style={styles.metaText}>{fmt(t.daily.endsIn, left)}</Text>
        </View>
        <Text style={styles.topicText}>{d.topic.text}</Text>
        <View style={styles.pills}>
          <Text style={styles.pill}>{d.topic.category.toUpperCase()}</Text>
          <Text style={styles.pill}>{fmt(t.daily.participants, { n: d.participants })}</Text>
        </View>
        {!d.mine && (
          <Pressable style={styles.recordButton} onPress={() => recordDaily(d.topic)} accessibilityRole="button">
            <Text style={styles.recordText}>{t.daily.record}</Text>
          </Pressable>
        )}
      </View>

      {d.mine && <ResultCard daily={d} onShare={share} />}

      <Card style={{ gap: 2 }}>
        <Text style={[type.overline, { marginBottom: spacing(1) }]}>{t.daily.leaders}</Text>
        {d.leaders.length === 0 && <Muted>{t.daily.empty}</Muted>}
        {d.leaders.map((l) => (
          <LeaderRow key={l.rank} rank={l.rank} name={l.nickname} score={l.score} me={l.isMe} badge={l.badge} award={l.award} />
        ))}
        {d.me && !d.leaders.some((l) => l.isMe) && (
          <>
            <Text style={styles.gap}>···</Text>
            <LeaderRow rank={d.me.rank} name={d.me.nickname || t.daily.you} score={d.me.score} me badge={d.me.badge} award={d.me.award} />
          </>
        )}
        {d.mine && !me.data?.nickname && (
          <Pressable onPress={() => router.push('/nickname')} hitSlop={8}>
            <Text style={styles.link}>{t.daily.noNickname}</Text>
          </Pressable>
        )}
        <Muted style={{ marginTop: spacing(1) }}>{t.daily.tieBreak}</Muted>
      </Card>
    </Screen>
  );
}

function ResultCard({ daily: d, onShare }: { daily: Daily; onShare: () => void }) {
  const max = Math.max(...d.distribution, 1);
  return (
    <Card style={{ gap: spacing(1.5) }}>
      <Text style={type.overline}>{t.daily.yourResult}</Text>
      <View style={styles.resultRow}>
        <View style={{ flexDirection: 'row', alignItems: 'baseline' }}>
          <Text style={styles.score}>{d.mine!.score}</Text>
          <Text style={styles.scoreOf}>/10</Text>
        </View>
        <View style={{ gap: 2, flex: 1 }}>
          <Text style={[type.body, { fontFamily: fonts.semibold, color: colors.success }]}>
            {fmt(t.daily.betterThan, { p: d.mine!.betterThanPercent })}
          </Text>
          {d.average != null && <Muted>{fmt(t.daily.average, { avg: d.average.toLocaleString('ru-RU') })}</Muted>}
        </View>
      </View>
      <View style={styles.bars} accessibilityLabel={t.daily.distribution}>
        {d.distribution.map((n, i) => (
          <View
            key={i}
            style={[styles.bar, { height: `${Math.max((n / max) * 100, 4)}%` }, i + 1 === d.mine!.score && { backgroundColor: colors.chart }]}
          />
        ))}
      </View>
      <View style={styles.barLegend}>
        <Muted>1</Muted>
        <Muted>{t.daily.distribution}</Muted>
        <Muted>10</Muted>
      </View>
      <Button label={t.daily.share} onPress={onShare} />
      <Button label={t.daily.recordAgain} variant="outline" onPress={() => recordDaily(d.topic)} />
    </Card>
  );
}

function LeaderRow({ rank, name, score, me, badge, award }: {
  rank: number; name: string; score: number; me?: boolean; badge?: string | null; award?: string | null;
}) {
  const medal = rank === 1 ? '#F5E6B8' : rank === 2 ? colors.line : rank === 3 ? '#EED9C4' : colors.fill;
  return (
    <View style={[styles.row, me && styles.rowMe]}>
      <Text style={[styles.rank, me && { color: '#1F3F9E' }]}>{rank}</Text>
      <View style={[styles.avatar, { backgroundColor: me ? colors.chart : medal }]}>
        <Text style={[styles.avatarText, me && { color: colors.white }]}>{name[0]?.toUpperCase()}</Text>
      </View>
      <View style={styles.nameRow}>
        <Text style={[type.body, { flexShrink: 1 }, me && { fontFamily: fonts.semibold }]} numberOfLines={1}>
          {me ? `${t.daily.you} · ${name}` : name}
        </Text>
        <NameMedals badge={badge} award={award} owner={name} />
      </View>
      <Text style={styles.points}>{score}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  nameRow: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6 },
  topicCard: { backgroundColor: colors.ink, borderRadius: radius.card, padding: spacing(2.5), gap: spacing(1.75) },
  topicMeta: { flexDirection: 'row', justifyContent: 'space-between' },
  metaText: { fontFamily: fonts.semibold, fontSize: 12, letterSpacing: 1.2, textTransform: 'uppercase', color: colors.faint },
  topicText: { fontFamily: fonts.semibold, fontSize: 24, lineHeight: 30, letterSpacing: -0.5, color: colors.white },
  pills: { flexDirection: 'row', gap: spacing(1), flexWrap: 'wrap' },
  pill: {
    fontFamily: fonts.semibold,
    fontSize: 12,
    color: colors.white,
    backgroundColor: 'rgba(255,255,255,0.14)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.pill,
    overflow: 'hidden',
  },
  recordButton: { height: 52, borderRadius: radius.pill, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center' },
  recordText: { fontFamily: fonts.semibold, fontSize: 16, color: colors.ink },
  resultRow: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing(2.5) },
  score: { fontFamily: fonts.bold, fontSize: 56, letterSpacing: -2, color: colors.ink },
  scoreOf: { fontFamily: fonts.regular, fontSize: 18, color: colors.muted },
  bars: { height: 64, flexDirection: 'row', alignItems: 'flex-end', gap: 6 },
  bar: { flex: 1, backgroundColor: colors.line, borderRadius: 4 },
  barLegend: { flexDirection: 'row', justifyContent: 'space-between' },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing(1.5), height: 52 },
  rowMe: { backgroundColor: colors.accentTint, borderRadius: 16, paddingHorizontal: spacing(1.5), marginHorizontal: -spacing(1.5) },
  rank: { width: 28, fontFamily: fonts.bold, color: colors.muted },
  avatar: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  avatarText: { fontFamily: fonts.semibold, fontSize: 14, color: colors.ink },
  points: { fontFamily: fonts.bold, fontSize: 15, color: colors.ink },
  gap: { textAlign: 'center', color: colors.muted, letterSpacing: 4 },
  link: { ...type.small, color: colors.chart, fontFamily: fonts.semibold, marginTop: spacing(1) },
});
