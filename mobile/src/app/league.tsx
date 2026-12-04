import { router } from 'expo-router';
import { Fragment } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { Button, Card, Centered, Header, Muted, Screen } from '@/components/ui';
import { fmt, t } from '@/i18n/ru';
import { League } from '@/lib/api';
import { timeLeft, useLeague } from '@/lib/engagement';
import { NameMedals } from '@/components/medal';
import { colors, fonts, radius, spacing, type } from '@/theme';

const TIER_COLORS = ['#EED9C4', '#E6E8EC', '#F5E6B8', '#DCE8F2', '#E3DCF5'];

/** This week's league group: speaker rating, place, and the table with promotion and demotion zones. */
export default function LeagueScreen() {
  const league = useLeague();

  if (!league.data) {
    return (
      <Screen scroll={false}>
        <Header title={t.league.title} />
        <Centered>
          {league.isError ? (
            <>
              <Muted>{t.common.error}</Muted>
              <Button label={t.common.retry} variant="outline" onPress={() => league.refetch()} />
            </>
          ) : (
            <ActivityIndicator color={colors.muted} />
          )}
        </Centered>
      </Screen>
    );
  }

  const l = league.data;
  if (l.needsNickname) {
    return (
      <Screen scroll={false}>
        <Header title={t.league.title} />
        <Centered>
          <Text style={[type.heading, { textAlign: 'center' }]}>{t.league.needsNickname}</Text>
          <Button label={t.league.chooseNickname} onPress={() => router.push('/nickname')} />
        </Centered>
      </Screen>
    );
  }

  const left = timeLeft(l.endsAt);
  const zone =
    l.rank <= l.promoted ? { text: t.league.promoZone, color: colors.success }
    : l.groupSize > l.promoted + l.demoted && l.rank > l.groupSize - l.demoted ? { text: t.league.demoZone, color: colors.danger }
    : { text: t.league.safeZone, color: colors.muted };

  return (
    <Screen>
      <Header title={t.league.title} />
      <Card style={{ gap: spacing(1.75) }}>
        <View style={styles.headRow}>
          <View style={[styles.badge, { backgroundColor: TIER_COLORS[l.tier] ?? colors.fill }]}>
            <Text style={styles.badgeText}>{l.tier + 1}</Text>
          </View>
          <View style={{ gap: 2, flex: 1 }}>
            <Text style={type.heading}>{fmt(t.league.league, { name: l.tierName })}</Text>
            <Muted>{left.d > 0 ? fmt(t.league.endsIn, { d: left.d }) : t.league.endsToday}</Muted>
          </View>
        </View>
        <View style={{ flexDirection: 'row', gap: spacing(1.25) }}>
          <Stat
            label={t.league.rating}
            value={l.rating.toLocaleString('ru-RU')}
            note={fmt(t.league.ratingChange, { sign: l.ratingChange >= 0 ? '+' : '−', n: Math.abs(l.ratingChange) })}
            noteColor={l.ratingChange >= 0 ? colors.success : colors.danger}
          />
          <Stat label={t.league.place} value={fmt(t.league.placeValue, { rank: l.rank, size: l.groupSize })} note={zone.text} noteColor={zone.color} />
        </View>
        <Tiers league={l} />
      </Card>

      <Card style={{ gap: 2 }}>
        <View style={styles.tableHead}>
          <Text style={type.overline}>{t.league.points}</Text>
          <Text style={type.overline}>{fmt(t.league.topGoesUp, { n: l.promoted })}</Text>
        </View>
        {l.members.map((m) => (
          <Fragment key={m.rank}>
            {m.rank === l.promoted + 1 && <Divider text={t.league.promotion} color={colors.success} />}
            {l.groupSize > l.promoted + l.demoted && m.rank === l.groupSize - l.demoted + 1 && (
              <Divider text={t.league.demotion} color={colors.danger} />
            )}
            <View style={[styles.row, m.isMe && styles.rowMe]}>
              <Text style={[styles.rank, m.isMe && { color: '#1F3F9E' }]}>{m.rank}</Text>
              <View style={[styles.avatar, m.isMe && { backgroundColor: colors.chart }]}>
                <Text style={[styles.avatarText, m.isMe && { color: colors.white }]}>{m.nickname[0]?.toUpperCase()}</Text>
              </View>
              <View style={styles.nameRow}>
                <Text style={[type.body, { flexShrink: 1 }, m.isMe && { fontFamily: fonts.semibold }]} numberOfLines={1}>
                  {m.isMe ? `${t.league.you} · ${m.nickname}` : m.nickname}
                </Text>
                <NameMedals badge={m.badge} award={m.award} owner={m.nickname} />
              </View>
              <Text style={styles.points}>{m.points}</Text>
            </View>
          </Fragment>
        ))}
        {l.members.every((m) => m.points === 0) && <Muted style={{ marginTop: spacing(1) }}>{t.league.emptyGroup}</Muted>}
      </Card>

      <Card style={{ gap: spacing(1) }}>
        <Text style={type.heading}>{t.league.howTitle}</Text>
        <Text style={[type.small, { color: '#3A3A3C', lineHeight: 19 }]}>{t.league.howText}</Text>
      </Card>
    </Screen>
  );
}

function Stat({ label, value, note, noteColor }: { label: string; value: string; note: string; noteColor: string }) {
  return (
    <View style={styles.stat}>
      <Text style={type.small}>{label}</Text>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={[styles.statNote, { color: noteColor }]}>{note}</Text>
    </View>
  );
}

function Tiers({ league }: { league: League }) {
  return (
    <View style={styles.tiers} accessibilityLabel={league.tierName}>
      {league.tiers.map((name, i) => (
        <Fragment key={name}>
          {i > 0 && <View style={[styles.tierLine, i <= league.tier && { backgroundColor: colors.ink }]} />}
          <Text style={[styles.tierName, i === league.tier && { color: colors.ink, fontFamily: fonts.bold }]}>
            {t.league.tiersShort[i] ?? name}
          </Text>
        </Fragment>
      ))}
    </View>
  );
}

function Divider({ text, color }: { text: string; color: string }) {
  return (
    <View style={styles.divider}>
      <View style={[styles.dividerLine, { backgroundColor: color }]} />
      <Text style={[styles.dividerText, { color }]}>{text}</Text>
      <View style={[styles.dividerLine, { backgroundColor: color }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  nameRow: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6 },
  headRow: { flexDirection: 'row', alignItems: 'center', gap: spacing(1.75) },
  badge: { width: 64, height: 64, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  badgeText: { fontFamily: fonts.bold, fontSize: 26, color: colors.ink },
  stat: { flex: 1, backgroundColor: colors.fill, borderRadius: radius.input, padding: spacing(1.5), gap: 2 },
  statValue: { fontFamily: fonts.bold, fontSize: 22, letterSpacing: -0.5, color: colors.ink },
  statNote: { fontFamily: fonts.semibold, fontSize: 12 },
  tiers: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  tierLine: { flex: 1, height: 2, backgroundColor: colors.line },
  tierName: { fontFamily: fonts.semibold, fontSize: 11, color: colors.muted },
  tableHead: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: spacing(1) },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing(1.5), height: 50 },
  rowMe: { backgroundColor: colors.accentTint, borderRadius: 16, paddingHorizontal: spacing(1.5), marginHorizontal: -spacing(1.5) },
  rank: { width: 26, fontFamily: fonts.bold, color: colors.muted },
  avatar: { width: 34, height: 34, borderRadius: 17, backgroundColor: colors.fill, alignItems: 'center', justifyContent: 'center' },
  avatarText: { fontFamily: fonts.semibold, fontSize: 13, color: colors.ink },
  points: { fontFamily: fonts.bold, fontSize: 15, color: colors.ink },
  divider: { flexDirection: 'row', alignItems: 'center', gap: spacing(1), paddingVertical: spacing(1) },
  dividerLine: { flex: 1, height: 1 },
  dividerText: { fontFamily: fonts.semibold, fontSize: 11, letterSpacing: 1, textTransform: 'uppercase' },
});
