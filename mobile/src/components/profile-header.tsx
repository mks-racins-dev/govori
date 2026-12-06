import { router } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Svg, { Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';

import { AwardMedal, BadgeAvatar, Medal } from '@/components/medal';
import { fmt, t } from '@/i18n/ru';
import { useAchievements, useLeague } from '@/lib/engagement';
import { colors, fonts, radius, shadow, spacing } from '@/theme';

const GOLD = '#C9971F';
const AVATAR = 76;

/**
 * The top of the profile: a cover band with the avatar over its edge, the plan under the avatar,
 * the nickname with the founder medal, the recordings medals and the league rank.
 */
export function ProfileHeader({ nickname, plan, bestScore }: {
  nickname: string | null | undefined; plan: string | null | undefined; bestScore?: number | null;
}) {
  const awards = useAchievements();
  const league = useLeague();
  const founder = plan === 'founder';
  const planLabel = plan ? t.profileHeader.planShort[plan] : undefined;
  // Alone in the group a rank says nothing, so the personal best stands there instead.
  const alone = !!league.data && league.data.groupSize < 2;
  const showLeague = league.data && !league.data.needsNickname && !alone;
  const owner = nickname ?? '';
  const openBadge = (badge: string) => router.push({ pathname: '/medal', params: { badge, owner } });

  return (
    <View style={styles.card}>
      <Svg width="100%" height={64} preserveAspectRatio="none" viewBox="0 0 100 64">
        <Defs>
          <LinearGradient id="cover" x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor={colors.ink} />
            <Stop offset="1" stopColor={founder ? '#3A2A05' : '#2A2A2E'} />
          </LinearGradient>
        </Defs>
        <Rect x={0} y={0} width={100} height={64} fill="url(#cover)" />
      </Svg>

      <View style={styles.body}>
        <View style={styles.avatarCol}>
          <View style={[styles.avatarRing, founder && { borderColor: GOLD }]}>
            <BadgeAvatar name={owner} badge={null} size={AVATAR - 8} />
          </View>
          {!!planLabel && (
            <Pressable onPress={() => openBadge(plan!)} hitSlop={6} style={[styles.plan, founder && { backgroundColor: GOLD }]}>
              <Text style={styles.planText}>{planLabel}</Text>
            </Pressable>
          )}
        </View>

        <View style={styles.info}>
          <Pressable onPress={() => router.push('/nickname')} hitSlop={6} accessibilityRole="button"
            accessibilityLabel={t.profileHeader.editNickname} style={styles.nickRow}>
            <Text style={[styles.nick, { fontSize: nickSize(nickname) }]} numberOfLines={2}>
              {nickname || t.profileHeader.noNickname}
            </Text>
            <View style={{ flexShrink: 0 }}>
              <PencilIcon />
            </View>
          </Pressable>
          {founder && (
            <Pressable onPress={() => openBadge('founder')} hitSlop={6} style={styles.founder}>
              <Medal badge="founder" size={20} />
              <Text style={styles.founderText}>{t.billing.founder}</Text>
            </Pressable>
          )}
        </View>

        {alone && bestScore != null && (
          <View style={styles.league}>
            <Text style={styles.leagueRank}>{bestScore.toLocaleString('ru-RU')}</Text>
            <Text style={styles.leagueName}>{t.profileHeader.best}</Text>
          </View>
        )}
        {showLeague && (
          <Pressable onPress={() => router.push('/league')} hitSlop={6} style={styles.league}>
            <Text style={styles.leagueRank}>#{league.data!.rank}</Text>
            {league.data!.ratingChange !== 0 && (
              <Text style={[styles.leagueChange, { color: league.data!.ratingChange > 0 ? colors.success : colors.danger }]}>
                {fmt(t.profileHeader.ratingChange, {
                  sign: league.data!.ratingChange > 0 ? '▲' : '▼',
                  n: Math.abs(league.data!.ratingChange),
                })}
              </Text>
            )}
            <Text style={styles.leagueName}>{fmt(t.profileHeader.leagueName, { name: league.data!.tierName })}</Text>
          </Pressable>
        )}
      </View>

      {awards.data && <View style={styles.divider} />}
      {awards.data && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.medals}>
          {awards.data.earned.map((a) => (
            <Pressable key={a.id} hitSlop={4} onPress={() => router.push({ pathname: '/medal', params: { award: a.id } })}>
              <AwardMedal award={a} size={40} />
            </Pressable>
          ))}
          {awards.data.next
            .filter((a) => a.kind === 'recordings')
            .map((a) => (
              <Pressable key={a.id} hitSlop={4} onPress={() => router.push({ pathname: '/medal', params: { award: a.id } })}>
                <AwardMedal award={a} size={40} locked />
              </Pressable>
            ))}
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.card, borderRadius: radius.card, overflow: 'hidden', ...shadow },
  body: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing(1.5), paddingHorizontal: spacing(2) },
  avatarCol: { alignItems: 'center', marginTop: -AVATAR / 2 },
  avatarRing: {
    width: AVATAR,
    height: AVATAR,
    borderRadius: AVATAR / 2,
    borderWidth: 4,
    borderColor: colors.card,
    backgroundColor: colors.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  plan: {
    marginTop: -12,
    backgroundColor: colors.ink,
    borderRadius: radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderWidth: 2,
    borderColor: colors.card,
  },
  planText: { fontFamily: fonts.bold, fontSize: 11, letterSpacing: 1, color: colors.white },
  info: { flex: 1, minWidth: 0, paddingTop: spacing(1), gap: 6 },
  nickRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.line, marginHorizontal: spacing(2), marginTop: spacing(1.5) },
  nick: { flexShrink: 1, fontFamily: fonts.bold, fontSize: 20, letterSpacing: -0.5, color: colors.ink },
  founder: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 6,
    backgroundColor: '#FFF4CC',
    borderRadius: radius.pill,
    paddingLeft: 4,
    paddingRight: 10,
    paddingVertical: 3,
  },
  founderText: { fontFamily: fonts.semibold, fontSize: 12, color: '#8A6410' },
  league: { marginTop: spacing(1), alignItems: 'flex-end' },
  leagueRank: { fontFamily: fonts.bold, fontSize: 26, lineHeight: 30, letterSpacing: -0.6, color: colors.ink },
  leagueChange: { fontFamily: fonts.semibold, fontSize: 11 },
  leagueName: { fontFamily: fonts.medium, fontSize: 10, color: colors.muted, textAlign: 'right' },
  medals: { gap: spacing(1), paddingHorizontal: spacing(2), paddingTop: spacing(1.5), paddingBottom: spacing(2) },
});

/** Nicknames are up to 14 characters; longer ones get a smaller size so they fit beside the avatar and rank; older ones past the limit wrap to a second line. */
function nickSize(nickname: string | null | undefined) {
  const n = nickname?.length ?? 0;
  return n <= 10 ? 20 : n <= 12 ? 17 : n <= 14 ? 15 : 14;
}

/** A small pencil after the nickname: it can be changed by tapping. */
function PencilIcon() {
  return (
    <Svg width={14} height={14} viewBox="0 0 24 24">
      <Path d="M4 20h4L19 9l-4-4L4 16v4Z M13.5 6.5l4 4" stroke={colors.muted} strokeWidth={2} fill="none"
        strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}
