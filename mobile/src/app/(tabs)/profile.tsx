import { useQuery } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { Linking, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Circle, Path } from 'react-native-svg';

import { AwardMedal, BadgeAvatar, Medal } from '@/components/medal';
import { fmt, t } from '@/i18n/ru';
import { api, BillingStatus, Me, RubricKey } from '@/lib/api';
import { MANAGE_URL, PlanId, useBilling } from '@/lib/billing';
import { useAchievements, useLeague } from '@/lib/engagement';
import { formatDate } from '@/lib/format';
import { useAvatar } from '@/lib/local-prefs';
import { usePullRefresh } from '@/lib/refresh';
import { ProfileTab, setProfileTab, useProfileTab, useTourTarget } from '@/lib/tour';
import { colors, fonts, shadow, spacing } from '@/theme';

const BLUE = colors.chart;
const GOLD = '#C9971F';
const CRITERIA: RubricKey[] = ['thought', 'support', 'conclusion', 'coherence', 'delivery'];
const num = (n: number | null | undefined) => (n == null ? '–' : n.toLocaleString('ru-RU'));

export default function Profile() {
  const me = useQuery({ queryKey: ['me'], queryFn: api.me });
  const billing = useBilling();
  const awards = useAchievements();
  const league = useLeague();
  const tab = useProfileTab();
  const tabsRef = useTourTarget('profile-tabs');
  const pull = usePullRefresh(() => Promise.all([me.refetch(), billing.refetch(), awards.refetch(), league.refetch()]));
  const showSubscription = !!billing.data?.enabled;
  const current: ProfileTab = tab === 'subscription' && !showSubscription ? 'overview' : tab;

  const tabs: { key: ProfileTab; label: string }[] = [
    { key: 'overview', label: t.profile.tabs.overview },
    { key: 'awards', label: t.profile.tabs.awards },
    ...(showSubscription ? [{ key: 'subscription' as const, label: t.profile.tabs.subscription }] : []),
  ];

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl {...pull} />
        }>
        <View style={styles.topBar}>
          <Pressable onPress={() => router.push('/settings')} style={styles.gear} accessibilityRole="button"
            accessibilityLabel={t.settings.title} hitSlop={6}>
            <Svg width={20} height={20} viewBox="0 0 24 24" fill="none">
              <Circle cx={12} cy={12} r={3} stroke={colors.ink} strokeWidth={1.8} />
              <Path
                d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z"
                stroke={colors.ink} strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" />
            </Svg>
          </Pressable>
        </View>

        <Header me={me.data} billing={billing.data} />

        <View ref={tabsRef} collapsable={false} style={styles.tabs} accessibilityRole="tablist">
          {tabs.map((x) => {
            const on = current === x.key;
            return (
              <Pressable key={x.key} onPress={() => { Haptics.selectionAsync(); setProfileTab(x.key); }}
                style={[styles.tab, on && styles.tabOn]} accessibilityRole="tab" accessibilityState={{ selected: on }}>
                <Text style={[styles.tabText, on && styles.tabTextOn]}>{x.label}</Text>
              </Pressable>
            );
          })}
        </View>

        {current === 'overview' && <Overview me={me.data} />}
        {current === 'awards' && <Awards />}
        {current === 'subscription' && billing.data && <Subscription status={billing.data} />}
      </ScrollView>
    </SafeAreaView>
  );
}

/** Avatar ringed by the month's recordings used, the nickname, and the league and streak under it. */
function Header({ me, billing }: { me?: Me; billing?: BillingStatus }) {
  const ref = useTourTarget('profile-header');
  const avatar = useAvatar();
  const league = useLeague();
  const nickname = me?.nickname;
  const founder = billing?.plan === 'founder';
  const used = billing?.enabled && billing.monthlyLimit ? Math.min(billing.usedThisMonth / billing.monthlyLimit, 1) : null;
  const r = 46;
  const c = 2 * Math.PI * r;

  const l = league.data;
  const parts = [
    l && !l.needsNickname && l.groupSize >= 2 ? fmt(t.profile.leagueRank, { name: l.tierName, rank: l.rank }) : null,
    me?.streakDays ? fmt(t.home.streak, { n: me.streakDays }) : null,
  ].filter(Boolean);

  return (
    <View ref={ref} collapsable={false} style={styles.header}>
      <View style={{ width: 100, height: 100, alignItems: 'center', justifyContent: 'center' }}>
        <Svg width={100} height={100} style={StyleSheet.absoluteFill}>
          <Circle cx={50} cy={50} r={r} fill="none" stroke={founder ? '#FFF4CC' : '#DCE6FF'} strokeWidth={4} />
          {used !== null && (
            <Circle cx={50} cy={50} r={r} fill="none" stroke={BLUE} strokeWidth={4} strokeLinecap="round"
              strokeDasharray={`${c}`} strokeDashoffset={c * (1 - used)} transform="rotate(-90 50 50)" />
          )}
          {founder && <Circle cx={50} cy={50} r={r} fill="none" stroke={GOLD} strokeWidth={4} />}
        </Svg>
        <BadgeAvatar name={nickname ?? ''} badge={null} size={82} avatar={avatar} onPress={() => router.push('/avatar')} />
      </View>
      <Pressable onPress={() => router.push('/nickname')} hitSlop={6} style={styles.nickRow} accessibilityRole="button"
        accessibilityLabel={t.profileHeader.editNickname}>
        <Text style={styles.nick} numberOfLines={1}>{nickname || t.profileHeader.noNickname}</Text>
        <Svg width={14} height={14} viewBox="0 0 24 24">
          <Path d="M4 20h4L19 9l-4-4L4 16v4Z M13.5 6.5l4 4" stroke={colors.muted} strokeWidth={2} fill="none" strokeLinecap="round" strokeLinejoin="round" />
        </Svg>
      </Pressable>
      {founder && (
        <Pressable onPress={() => router.push({ pathname: '/medal', params: { badge: 'founder', owner: nickname ?? '' } })}
          style={styles.founder} hitSlop={6}>
          <Medal badge="founder" size={18} />
          <Text style={styles.founderText}>{t.billing.founder}</Text>
        </Pressable>
      )}
      {parts.length > 0 && <Text style={styles.sub}>{parts.join(' · ')}</Text>}
    </View>
  );
}

function Overview({ me }: { me?: Me }) {
  const criteria = me?.criteria;
  const keys = criteria ? CRITERIA.filter((k) => criteria[k] != null) : [];
  const weakest = keys.reduce<RubricKey | null>((w, k) => (w === null || criteria![k]! < criteria![w]! ? k : w), null);
  return (
    <>
      <View style={styles.grid}>
        <Tile value={num(me?.attempts)} label={t.profile.attempts} />
        <Tile value={num(me?.averageScore)} label={t.profile.average} />
        <Tile value={num(me?.bestScore)} label={t.profile.best} />
        <Tile value={num(me?.streakDays ?? 0)} label={t.profile.streakShort} dark />
      </View>
      {keys.length > 0 && (
        <View style={styles.card}>
          <View style={styles.cardHead}>
            <Text style={styles.cardTitle}>{t.profile.criteria}</Text>
            <Text style={styles.cardNote}>{t.profile.criteriaOf}</Text>
          </View>
          {keys.map((k) => {
            const v = criteria![k]!;
            const weak = k === weakest && v < 2;
            return (
              <View key={k} style={styles.critRow}>
                <Text style={styles.critLabel}>{t.result.criteria[k]}</Text>
                <View style={styles.track}>
                  <View style={[styles.fill, { width: `${(v / 2) * 100}%` }, weak && { backgroundColor: '#E8590C' }]} />
                </View>
                <Text style={styles.critValue}>{v.toLocaleString('ru-RU')}</Text>
              </View>
            );
          })}
        </View>
      )}
    </>
  );
}

function Tile({ value, label, dark }: { value: string; label: string; dark?: boolean }) {
  return (
    <View style={[styles.tile, dark && { backgroundColor: colors.ink }]}>
      <Text style={[styles.tileValue, dark && { color: colors.white }]}>{value}</Text>
      <Text style={[styles.tileLabel, dark && { color: '#A8A8B0' }]}>{label}</Text>
    </View>
  );
}

/** Earned awards as a grid, then the next ones with progress; nothing greyed out. */
function Awards() {
  const ref = useTourTarget('awards');
  const awards = useAchievements();
  if (!awards.data) return null;
  const { earned } = awards.data;
  const next = awards.data.next.filter((a) => !earned.some((e) => e.id === a.id));
  const open = (id: string) => router.push({ pathname: '/medal', params: { award: id } });
  return (
    <View ref={ref} collapsable={false} style={{ gap: spacing(1.5) }}>
      <View style={styles.card}>
        <View style={styles.cardHead}>
          <Text style={styles.cardTitle}>{t.medals.earned}</Text>
          {earned.length > 0 && <Text style={styles.cardNote}>{earned.length}</Text>}
        </View>
        {earned.length === 0 ? (
          <Text style={styles.cardNote}>{t.medals.none}</Text>
        ) : (
          <View style={styles.medals}>
            {earned.map((a) => (
              <Pressable key={a.id} onPress={() => open(a.id)} style={({ pressed }) => [styles.medal, pressed && { opacity: 0.7 }]}>
                <AwardMedal award={a} size={56} />
                <Text style={styles.medalTitle} numberOfLines={2}>{a.title}</Text>
                {a.earnedAt && (
                  <Text style={styles.medalDate}>
                    {new Date(a.earnedAt).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' })}
                  </Text>
                )}
              </Pressable>
            ))}
          </View>
        )}
      </View>
      {next.length > 0 && (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>{t.medals.nextTitle}</Text>
          {next.map((a) => (
            <Pressable key={a.id} onPress={() => open(a.id)} style={styles.nextRow}>
              <AwardMedal award={a} size={44} />
              <View style={{ flex: 1, gap: 6 }}>
                <View style={styles.cardHead}>
                  <Text style={styles.nextTitle}>{a.title}</Text>
                  <Text style={styles.cardNote}>{`${a.done ?? 0} / ${a.need}`}</Text>
                </View>
                <View style={styles.track}>
                  <View style={[styles.fill, { width: `${Math.min((a.done ?? 0) / a.need, 1) * 100}%` }]} />
                </View>
              </View>
            </Pressable>
          ))}
        </View>
      )}
    </View>
  );
}

/** What the user may still record this month, and where to change the plan or buy more. */
function Subscription({ status }: { status: BillingStatus }) {
  const ref = useTourTarget('subscription');
  const founder = status.plan === 'founder';
  const planName = founder ? t.billing.founderPlan
    : status.plan ? t.billing.plans[status.plan as PlanId] ?? status.plan
    : t.billing.noPlan;
  const limit = status.monthlyLimit;
  const r = 38;
  const c = 2 * Math.PI * r;
  const left = limit ? Math.max(limit - status.usedThisMonth, 0) / limit : 1;
  const renews = status.planExpiresAt && new Date(status.planExpiresAt).getFullYear() < 9000 ? formatDate(status.planExpiresAt) : null;

  return (
    <View style={{ gap: spacing(1.5) }}>
      <View ref={ref} collapsable={false} style={styles.sub_card}>
        <View style={styles.cardHead}>
          <Text style={[styles.overline, { color: '#A8A8B0' }]}>{t.billing.yourPlan}</Text>
          <View style={[styles.planPill, founder && { backgroundColor: GOLD }]}>
            <Text style={styles.planPillText}>{planName}</Text>
          </View>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 18 }}>
          <View style={{ width: 92, height: 92, alignItems: 'center', justifyContent: 'center' }}>
            <Svg width={92} height={92} style={StyleSheet.absoluteFill}>
              <Circle cx={46} cy={46} r={r} fill="none" stroke="rgba(255,255,255,0.12)" strokeWidth={8} />
              <Circle cx={46} cy={46} r={r} fill="none" stroke={colors.white} strokeWidth={8} strokeLinecap="round"
                strokeDasharray={`${c}`} strokeDashoffset={c * (1 - left)} transform="rotate(-90 46 46)" />
            </Svg>
            <Text style={styles.remaining}>{status.remaining}</Text>
          </View>
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={styles.subTitle}>{t.billing.left}</Text>
            <Text style={styles.subText}>
              {limit != null
                ? fmt(t.billing.usage, { used: status.usedThisMonth, limit, date: formatDate(status.resetsAt) })
                : founder ? t.billing.founderNote : ''}
            </Text>
          </View>
        </View>
        <View style={{ flexDirection: 'row', gap: spacing(1) }}>
          <Pressable onPress={() => router.push('/paywall')} style={({ pressed }) => [styles.subButton, pressed && { opacity: 0.85 }]}>
            <Text style={styles.subButtonText}>{founder ? t.billing.buyMore : status.plan ? t.billing.changePlanShort : t.billing.choosePlan}</Text>
          </Pressable>
          {!founder && status.plan && (
            <Pressable onPress={() => router.push('/paywall')} style={({ pressed }) => [styles.subGhost, pressed && { opacity: 0.7 }]}>
              <Text style={styles.subGhostText}>{t.billing.buyMore}</Text>
            </Pressable>
          )}
        </View>
      </View>

      <View style={[styles.card, { paddingVertical: 4, gap: 0 }]}>
        {renews && <Line label={t.billing.renewsLabel} value={renews} />}
        <Line label={t.billing.extraLabel} value={String(status.extraRecordings)} last={!(status.plan && !founder && Platform.OS !== 'web')} />
        {status.plan && !founder && Platform.OS !== 'web' && (
          <Line label={t.billing.manageLabel} value={Platform.OS === 'ios' ? 'App Store' : 'Google Play'} accent
            onPress={() => Linking.openURL(MANAGE_URL)} last />
        )}
      </View>
    </View>
  );
}

function Line({ label, value, accent, onPress, last }: { label: string; value: string; accent?: boolean; onPress?: () => void; last?: boolean }) {
  return (
    <Pressable onPress={onPress} disabled={!onPress} style={[styles.line, !last && styles.lineDivider]}>
      <Text style={styles.lineLabel}>{label}</Text>
      <Text style={[styles.lineValue, accent && { color: '#1F3F9E' }]}>{value}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: spacing(2.5), paddingTop: spacing(2), paddingBottom: spacing(6), gap: spacing(2) },
  topBar: { flexDirection: 'row', justifyContent: 'flex-end' },
  gear: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.card, alignItems: 'center', justifyContent: 'center' },
  header: { alignItems: 'center', gap: 8, marginTop: -spacing(3) },
  nickRow: { flexDirection: 'row', alignItems: 'center', gap: 6, maxWidth: '90%' },
  nick: { fontFamily: fonts.bold, fontSize: 22, letterSpacing: -0.5, color: colors.ink, flexShrink: 1 },
  founder: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#FFF4CC', borderRadius: 999, paddingLeft: 4, paddingRight: 10, paddingVertical: 3 },
  founderText: { fontFamily: fonts.semibold, fontSize: 12, color: '#8A6410' },
  sub: { fontFamily: fonts.regular, fontSize: 13, color: '#6E6E76' },
  tabs: { flexDirection: 'row', backgroundColor: '#E6E6EA', borderRadius: 14, padding: 4 },
  tab: { flex: 1, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  tabOn: { backgroundColor: colors.card, shadowColor: '#000', shadowOpacity: 0.1, shadowRadius: 3, shadowOffset: { width: 0, height: 1 }, elevation: 1 },
  tabText: { fontFamily: fonts.medium, fontSize: 13, color: '#5E5E66' },
  tabTextOn: { fontFamily: fonts.semibold, color: colors.ink },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  tile: { width: '48.5%', flexGrow: 1, flexBasis: '45%', backgroundColor: colors.card, borderRadius: 22, padding: 16, gap: 2 },
  tileValue: { fontFamily: fonts.bold, fontSize: 28, letterSpacing: -0.8, color: colors.ink },
  tileLabel: { fontFamily: fonts.regular, fontSize: 13, color: '#6E6E76' },
  card: { backgroundColor: colors.card, borderRadius: 24, paddingVertical: 16, paddingHorizontal: 18, gap: 12, ...shadow },
  cardHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  cardTitle: { fontFamily: fonts.semibold, fontSize: 15, color: colors.ink },
  cardNote: { fontFamily: fonts.regular, fontSize: 12, color: '#6E6E76' },
  critRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  critLabel: { width: 116, fontFamily: fonts.regular, fontSize: 13, color: colors.ink },
  track: { flex: 1, height: 5, borderRadius: 3, backgroundColor: '#F0F0F3', overflow: 'hidden' },
  fill: { height: 5, borderRadius: 3, backgroundColor: colors.ink },
  critValue: { width: 28, textAlign: 'right', fontFamily: fonts.semibold, fontSize: 13, color: colors.ink },
  medals: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  medal: { width: '31%', flexGrow: 1, maxWidth: '33%', backgroundColor: '#F8F8FA', borderRadius: 18, paddingTop: 14, paddingBottom: 12, paddingHorizontal: 6, alignItems: 'center', gap: 8 },
  medalTitle: { fontFamily: fonts.semibold, fontSize: 12, lineHeight: 15, color: colors.ink, textAlign: 'center' },
  medalDate: { fontFamily: fonts.regular, fontSize: 11, color: '#8E8E96' },
  nextRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  nextTitle: { fontFamily: fonts.semibold, fontSize: 14, color: colors.ink, flexShrink: 1 },
  overline: { fontFamily: fonts.semibold, fontSize: 12, letterSpacing: 1.2, textTransform: 'uppercase' },
  sub_card: { backgroundColor: colors.ink, borderRadius: 26, padding: 20, gap: 16 },
  planPill: { height: 26, paddingHorizontal: 10, borderRadius: 13, backgroundColor: BLUE, justifyContent: 'center' },
  planPillText: { fontFamily: fonts.semibold, fontSize: 12, color: colors.white },
  remaining: { fontFamily: fonts.bold, fontSize: 22, color: colors.white },
  subTitle: { fontFamily: fonts.semibold, fontSize: 17, color: colors.white },
  subText: { fontFamily: fonts.regular, fontSize: 13, lineHeight: 18, color: '#A8A8B0' },
  subButton: { flex: 1, height: 44, borderRadius: 22, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center' },
  subButtonText: { fontFamily: fonts.semibold, fontSize: 14, color: colors.ink },
  subGhost: { flex: 1, height: 44, borderRadius: 22, borderWidth: 1, borderColor: 'rgba(255,255,255,0.25)', alignItems: 'center', justifyContent: 'center' },
  subGhostText: { fontFamily: fonts.semibold, fontSize: 14, color: colors.white },
  line: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 14 },
  lineDivider: { borderBottomWidth: 1, borderBottomColor: '#F0F0F3' },
  lineLabel: { fontFamily: fonts.regular, fontSize: 14, color: '#6E6E76' },
  lineValue: { fontFamily: fonts.semibold, fontSize: 14, color: colors.ink },
});
