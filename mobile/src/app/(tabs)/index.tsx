import { useQuery } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Animated, {
  cancelAnimation, Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withRepeat, withTiming,
} from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';

import { CategoriesSheet } from '@/components/categories-sheet';
import { FounderWelcome } from '@/components/founder-welcome';
import { MicIcon } from '@/components/icons';
import { BadgeAvatar } from '@/components/medal';
import { Pill } from '@/components/ui';
import { fmt, t } from '@/i18n/ru';
import { api } from '@/lib/api';
import { useBilling } from '@/lib/billing';
import { recordDaily, timeLeft, useDaily, useLeague } from '@/lib/engagement';
import { useAvatar } from '@/lib/local-prefs';
import { usePullRefresh } from '@/lib/refresh';
import { useTourStep, useTourTarget } from '@/lib/tour';
import { useCategories } from '@/lib/use-categories';
import { colors, fonts, radius, shadow, spacing, type } from '@/theme';

const GOLD = '#C9971F';
/** Soft tints for the initials of people who answered the day's topic. */
const FACES = [['#DDF6F2', '#12594F'], ['#F1E6FF', '#4E2591'], ['#FFF4CC', '#8A6410']];
const METAL = ['#B87333', '#8E9AA6', '#D4A62A', '#4FA3C7', '#7A3FD1'];

export default function Home() {
  const me = useQuery({ queryKey: ['me'], queryFn: api.me });
  const categories = useCategories();
  const allCategories = useCategories(undefined, { includeHidden: true });
  const genres = useQuery({ queryKey: ['genres'], queryFn: api.genres });
  const daily = useDaily();
  const league = useLeague();
  const billing = useBilling();
  const avatar = useAvatar();
  const dailyRef = useTourTarget('daily');
  const footRef = useTourTarget('daily-foot');
  const pull = usePullRefresh(() => Promise.all([me.refetch(), daily.refetch(), league.refetch(), billing.refetch()]));
  const [filterOpen, setFilterOpen] = useState(false);
  const [open, setOpen] = useState<'genre' | 'theme' | null>(null);

  const start = (params?: { category?: string; genre?: string }) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    router.push(params ? { pathname: '/topic', params } : '/topic');
  };
  const toggle = (what: 'genre' | 'theme') => {
    Haptics.selectionAsync();
    setOpen((o) => (o === what ? null : what));
  };

  const today = new Date().toLocaleDateString('ru-RU', { weekday: 'long', day: 'numeric', month: 'long' });
  const streak = me.data?.streakDays ?? 0;
  const l = league.data;
  const showLeague = !!l && !l.needsNickname && l.groupSize >= 2;
  const d = daily.data;

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl {...pull} />
        }>
        <View style={styles.header}>
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={styles.overline}>{today}</Text>
            <Text style={styles.hello}>{t.home.hello}</Text>
          </View>
          <BadgeAvatar name={me.data?.nickname ?? ''} badge={billing.data?.plan} size={46} avatar={avatar}
            onPress={() => router.push('/profile')} />
        </View>

        {(streak > 0 || showLeague) && (
          <View style={styles.chips}>
            {streak > 0 && (
              <View style={styles.chip}>
                <Svg width={14} height={14} viewBox="0 0 24 24">
                  <Path d="M12 2c1 4 5 6 5 11a5 5 0 0 1-10 0c0-2 1-3.5 2-4.5 0 2 1 3 2 3 0-3-1-6 1-9.5z" fill="#E8590C" />
                </Svg>
                <Text style={styles.chipText}>{fmt(t.home.streak, { n: streak })}</Text>
              </View>
            )}
            {showLeague && (
              <Pressable style={styles.chip} onPress={() => router.push('/league')} hitSlop={4}>
                <View style={[styles.dot, { backgroundColor: METAL[l!.tier] ?? METAL[0] }]} />
                <Text style={styles.chipText}>{fmt(t.home.leagueChip, { name: l!.tierName, rank: l!.rank })}</Text>
              </Pressable>
            )}
          </View>
        )}

        <View style={styles.hero}>
          <Waves />
          <Text style={[styles.overline, styles.heroLabel]}>{t.home.heroLabel}</Text>
          <View style={styles.halo2}>
            <View style={styles.halo1}>
              <Pressable
                onPress={() => start()}
                accessibilityRole="button"
                accessibilityLabel={t.home.heroButton}
                style={({ pressed }) => [styles.mic, { transform: [{ scale: pressed ? 0.94 : 1 }] }]}>
                <MicIcon size={38} color={colors.ink} />
              </Pressable>
            </View>
          </View>
          <View style={{ alignItems: 'center', gap: 4 }}>
            <Text style={styles.heroTitle}>{t.home.heroButton}</Text>
            <Text style={styles.heroText}>{t.home.heroText}</Text>
          </View>
        </View>

        {d && (
          <View ref={dailyRef} collapsable={false}>
            <Pressable onPress={() => router.push('/daily')} style={({ pressed }) => [styles.daily, pressed && { opacity: 0.9 }]}
              accessibilityRole="button">
              <View style={styles.row}>
                <View style={styles.dailyLabel}>
                  <View style={[styles.dot, { width: 6, height: 6, backgroundColor: GOLD }]} />
                  <Text style={[styles.overline, { color: '#8A6410' }]}>{t.daily.title}</Text>
                </View>
                <Text style={type.label}>{fmt(t.daily.endsIn, timeLeft(d.endsAt))}</Text>
              </View>
              <Text style={styles.dailyTopic}>{d.topic.text}</Text>
              <View style={styles.dailyFoot} ref={footRef} collapsable={false}>
                {d.leaders.length > 0 && (
                  <View style={{ flexDirection: 'row' }}>
                    {d.leaders.slice(0, 3).map((p, i) => (
                      <View key={p.nickname} style={[styles.face, { backgroundColor: FACES[i][0] }, i > 0 && { marginLeft: -8 }]}>
                        <Text style={[styles.faceText, { color: FACES[i][1] }]}>{p.nickname[0]?.toUpperCase()}</Text>
                      </View>
                    ))}
                  </View>
                )}
                <Text style={[type.small, { flex: 1 }, d.participants === 0 && !d.mine && { color: GOLD, fontFamily: fonts.semibold }]}
                  numberOfLines={1}>
                  {d.mine
                    ? fmt(t.daily.homeDone, { score: d.mine.score, rank: d.mine.rank })
                    : d.participants === 0
                      ? t.daily.beFirst
                      : fmt(t.home.dailyCrowd, { n: d.participants, best: d.leaders[0]?.score ?? '–' })}
                </Text>
                {!d.mine && (
                  <Pressable style={styles.answer} onPress={() => recordDaily(d.topic)} hitSlop={6}>
                    <Text style={styles.answerText}>{t.home.answer}</Text>
                  </Pressable>
                )}
              </View>
            </Pressable>
          </View>
        )}

        <View style={{ gap: spacing(1.25) }}>
          <Text style={styles.section}>{t.home.practice}</Text>
          <View style={styles.practice}>
            <PracticeButton label={t.home.byGenre} active={open === 'genre'} onPress={() => toggle('genre')} />
            <PracticeButton label={t.home.byTheme} active={open === 'theme'} onPress={() => toggle('theme')} />
            <PracticeButton label={t.home.randomShort} onPress={() => start()} />
          </View>
          {open === 'genre' && (
            <View style={styles.pills}>
              {genres.data?.map((g) => <Pill key={g.name} label={g.name} onPress={() => start({ genre: g.name })} />)}
            </View>
          )}
          {open === 'theme' && (
            <View style={styles.pills}>
              {categories.map((c) => <Pill key={c.name} label={c.name} onPress={() => start({ category: c.name })} />)}
              <Pill label={fmt(t.home.filter, { on: categories.length, all: allCategories.length })} onPress={() => setFilterOpen(true)} />
            </View>
          )}
        </View>
      </ScrollView>
      <CategoriesSheet visible={filterOpen} onClose={() => setFilterOpen(false)} />
      <FounderWelcome plan={billing.data?.plan} />
    </SafeAreaView>
  );
}

const WAVE = 156;
const WAVE_MS = 4200;

/**
 * Rings that slowly spread from the microphone like sound, staggered; still for people who turned motion down,
 * and during the tour, where motion behind the dim only distracts.
 */
function Waves() {
  const reduced = useReducedMotion();
  const touring = useTourStep() !== null;
  return (
    <View pointerEvents="none" style={styles.waves}>
      {[0, 1, 2].map((i) => <Wave key={i} delay={(WAVE_MS / 3) * i} still={reduced || touring} index={i} />)}
    </View>
  );
}

function Wave({ delay, still, index }: { delay: number; still: boolean; index: number }) {
  const p = useSharedValue(still ? 0.35 + index * 0.3 : 0);
  useEffect(() => {
    if (still) {
      cancelAnimation(p);
      p.value = 0.35 + index * 0.3;
      return;
    }
    p.value = 0;
    p.value = withDelay(delay, withRepeat(withTiming(1, { duration: WAVE_MS, easing: Easing.out(Easing.quad) }), -1, false));
    return () => cancelAnimation(p);
  }, [p, delay, still, index]);
  const style = useAnimatedStyle(() => ({
    opacity: still ? 0.5 : (1 - p.value) * 0.9,
    transform: [{ scale: 1 + p.value * 2.1 }],
  }));
  return <Animated.View style={[styles.wave, style]} />;
}

function PracticeButton({ label, active, onPress }: { label: string; active?: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={active === undefined ? undefined : { expanded: active }}
      style={({ pressed }) => [styles.practiceButton, active && { backgroundColor: colors.ink }, pressed && { opacity: 0.8 }]}>
      <Text style={[styles.practiceText, active && { color: colors.white }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: spacing(2.5), paddingTop: spacing(3.5), paddingBottom: spacing(4), gap: spacing(2) },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing(1.5) },
  overline: { fontFamily: fonts.semibold, fontSize: 12, letterSpacing: 1.2, textTransform: 'uppercase', color: '#6E6E76' },
  hello: { fontFamily: fonts.bold, fontSize: 30, lineHeight: 34, letterSpacing: -0.9, color: colors.ink },
  chips: { flexDirection: 'row', gap: spacing(1), flexWrap: 'wrap' },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 32, paddingHorizontal: 12, borderRadius: 16, backgroundColor: colors.card },
  chipText: { fontFamily: fonts.semibold, fontSize: 13, color: colors.ink },
  dot: { width: 8, height: 8, borderRadius: 4 },
  hero: {
    backgroundColor: colors.ink, borderRadius: radius.card, padding: spacing(3), alignItems: 'center', gap: 18, overflow: 'hidden',
  },
  // Centred on the microphone: label (≈16) + gap (18) + half the halo.
  waves: { position: 'absolute', left: 0, right: 0, top: spacing(3) + 16 + 18, height: WAVE, alignItems: 'center', justifyContent: 'center' },
  wave: { position: 'absolute', width: WAVE, height: WAVE, borderRadius: WAVE / 2, borderWidth: 1, borderColor: 'rgba(255,255,255,0.16)' },
  heroLabel: { alignSelf: 'flex-start', color: '#9A9AA2' },
  halo2: { width: 156, height: 156, borderRadius: 78, backgroundColor: 'rgba(255,255,255,0.04)', alignItems: 'center', justifyContent: 'center' },
  halo1: { width: 132, height: 132, borderRadius: 66, backgroundColor: 'rgba(255,255,255,0.08)', alignItems: 'center', justifyContent: 'center' },
  mic: { width: 112, height: 112, borderRadius: 56, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center' },
  heroTitle: { fontFamily: fonts.semibold, fontSize: 20, letterSpacing: -0.4, color: colors.white },
  heroText: { fontFamily: fonts.regular, fontSize: 14, color: '#9A9AA2', textAlign: 'center' },
  daily: { backgroundColor: colors.card, borderRadius: 24, paddingVertical: 18, paddingHorizontal: 20, gap: 10, ...shadow },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  dailyLabel: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dailyTopic: { fontFamily: fonts.semibold, fontSize: 19, lineHeight: 24, letterSpacing: -0.4, color: colors.ink },
  dailyFoot: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  face: { width: 26, height: 26, borderRadius: 13, borderWidth: 2, borderColor: colors.card, alignItems: 'center', justifyContent: 'center' },
  faceText: { fontFamily: fonts.semibold, fontSize: 11 },
  answer: { height: 36, paddingHorizontal: 14, borderRadius: 18, backgroundColor: colors.ink, justifyContent: 'center' },
  answerText: { fontFamily: fonts.semibold, fontSize: 13, color: colors.white },
  section: { fontFamily: fonts.semibold, fontSize: 15, color: colors.ink },
  practice: { flexDirection: 'row', gap: spacing(1) },
  practiceButton: { flex: 1, height: 48, borderRadius: 16, backgroundColor: colors.card, alignItems: 'center', justifyContent: 'center' },
  practiceText: { fontFamily: fonts.semibold, fontSize: 14, color: colors.ink },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing(1) },
});
