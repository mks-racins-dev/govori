import { useQuery } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { ReactNode, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { CategoriesSheet } from '@/components/categories-sheet';
import { FounderWelcome } from '@/components/founder-welcome';
import { ArrowIcon, ChevronIcon } from '@/components/icons';
import { BadgeAvatar } from '@/components/medal';
import { Pill } from '@/components/ui';
import { fmt, t } from '@/i18n/ru';
import { api } from '@/lib/api';
import { useBilling } from '@/lib/billing';
import { dailyCrowd, recordDaily, timeLeft, useDaily, useLeague, useLevels } from '@/lib/engagement';
import { useCategories } from '@/lib/use-categories';
import { colors, fonts, radius, shadow, spacing, type } from '@/theme';

export default function Home() {
  const me = useQuery({ queryKey: ['me'], queryFn: api.me });
  const categories = useCategories();
  const allCategories = useCategories(undefined, { includeHidden: true });
  const [filterOpen, setFilterOpen] = useState(false);
  const [open, setOpen] = useState<'genre' | 'theme' | null>(null);
  const genres = useQuery({ queryKey: ['genres'], queryFn: api.genres });
  const daily = useDaily();
  const levels = useLevels();
  const league = useLeague();
  const billing = useBilling();

  const start = (params?: { category?: string; genre?: string }) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    router.push(params ? { pathname: '/topic', params } : '/topic');
  };
  const toggle = (what: 'genre' | 'theme') => setOpen((o) => (o === what ? null : what));

  const today = new Date().toLocaleDateString('ru-RU', { weekday: 'long', day: 'numeric', month: 'long' });
  const nickname = me.data?.nickname;
  const overline = me.data?.streakDays ? fmt(t.home.streak, { n: me.data.streakDays }) : today;

  const chapter = levels.data?.chapters.find((c) => c.levels.some((l) => l.state === 'current'));
  const level = chapter?.levels.find((l) => l.state === 'current');

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={me.isRefetching}
            onRefresh={() => {
              me.refetch();
              daily.refetch();
              levels.refetch();
              league.refetch();
              billing.refetch();
            }}
          />
        }>
        <View style={styles.topRow}>
          <View style={styles.top}>
            <Text style={type.overline}>{overline}</Text>
            <Text style={styles.hello}>{t.home.hello}</Text>
          </View>
          <BadgeAvatar name={nickname ?? ''} badge={billing.data?.plan} size={46} onPress={() => router.push('/profile')} />
        </View>

        {daily.data && (
          <Pressable
            onPress={() => router.push('/daily')}
            style={({ pressed }) => [styles.daily, pressed && { opacity: 0.92 }]}
            accessibilityRole="button">
            <View style={styles.dailyMeta}>
              <Text style={styles.dailyLabel}>{t.daily.title}</Text>
              <Text style={styles.dailyLabel}>{fmt(t.daily.endsIn, timeLeft(daily.data.endsAt))}</Text>
            </View>
            <Text style={styles.dailyTopic}>{daily.data.topic.text}</Text>
            <View style={styles.dailyFoot}>
              <Text style={[styles.dailyNote, !daily.data.mine && daily.data.participants === 0 && styles.dailyFirst]}>
                {daily.data.mine
                  ? fmt(t.daily.homeDone, { score: daily.data.mine.score, rank: daily.data.mine.rank })
                  : dailyCrowd(daily.data)}
              </Text>
              {!daily.data.mine && (
                <Pressable style={styles.dailyButton} onPress={() => recordDaily(daily.data!.topic)} hitSlop={6}>
                  <Text style={styles.dailyButtonText}>{t.daily.record}</Text>
                </Pressable>
              )}
            </View>
          </Pressable>
        )}

        {/* Alone in the league group: compete with yourself instead of an empty table. */}
        {league.data && !league.data.needsNickname && league.data.groupSize < 2 && (
          <View style={styles.best}>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={type.overline}>{t.personalBest.title}</Text>
              {me.data?.bestScore != null ? (
                <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: spacing(1) }}>
                  <Text style={styles.bestScore}>{me.data.bestScore.toLocaleString('ru-RU')}</Text>
                  <Text style={type.small}>{t.personalBest.best}</Text>
                </View>
              ) : (
                <Text style={type.small}>{t.personalBest.first}</Text>
              )}
            </View>
            <Pressable onPress={() => start()} style={({ pressed }) => [styles.bestButton, pressed && { opacity: 0.85 }]}
              accessibilityRole="button">
              <Text style={styles.bestButtonText}>{t.personalBest.beat}</Text>
            </Pressable>
          </View>
        )}


        {levels.data && (
          <View style={styles.path}>
            <View style={styles.pathMeta}>
              <Text style={type.overline}>{t.levels.homeTitle}</Text>
              <Text style={type.small}>{fmt(t.levels.homeCount, { passed: levels.data.passed, total: levels.data.total })}</Text>
            </View>
            {chapter && (
              <View style={styles.steps}>
                {chapter.levels.map((l) => (
                  <View
                    key={l.id}
                    style={[
                      styles.step,
                      l.state === 'passed' && { backgroundColor: colors.ink },
                      l.state === 'current' && { backgroundColor: colors.accent },
                    ]}
                  />
                ))}
              </View>
            )}
            {level ? (
              <View style={{ gap: spacing(0.75) }}>
                <Text style={styles.levelTitle}>{fmt(t.levels.homeLevel, { n: level.number, title: level.title })}</Text>
                <Text style={type.small}>
                  {level.hint}
                  {level.required > 1 ? ` ${fmt(t.levels.progress, { done: level.progress, need: level.required })}` : ''}
                </Text>
              </View>
            ) : (
              <Text style={styles.levelTitle}>{t.levels.finished}</Text>
            )}
            <Pressable
              onPress={() => router.push('/levels')}
              style={({ pressed }) => [styles.pathButton, pressed && { opacity: 0.85 }]}
              accessibilityRole="button">
              <Text style={styles.pathButtonText}>{t.levels.homeContinue}</Text>
            </Pressable>
          </View>
        )}

        <Text style={styles.section}>{t.home.practice}</Text>
        <View style={styles.practice}>
          <PracticeRow
            mark={String(genres.data?.length ?? '')}
            title={t.home.byGenre}
            text={t.home.byGenreText}
            open={open === 'genre'}
            onPress={() => toggle('genre')}>
            {genres.data?.map((g) => (
              <Pill key={g.name} label={g.name} onPress={() => start({ genre: g.name })} />
            ))}
          </PracticeRow>
          <PracticeRow
            mark={String(allCategories.length)}
            title={t.home.byTheme}
            text={categories.map((c) => c.name).join(', ')}
            open={open === 'theme'}
            onPress={() => toggle('theme')}>
            {categories.map((c) => (
              <Pill key={c.name} label={c.name} onPress={() => start({ category: c.name })} />
            ))}
            <Pill label={fmt(t.home.filter, { on: categories.length, all: allCategories.length })} onPress={() => setFilterOpen(true)} />
          </PracticeRow>
          <PracticeRow mark="?" title={t.home.random} text={t.home.randomText} onPress={() => start()} />
        </View>
      </ScrollView>
      <CategoriesSheet visible={filterOpen} onClose={() => setFilterOpen(false)} />
      <FounderWelcome plan={billing.data?.plan} />
    </SafeAreaView>
  );
}

/** A row of free practice: opens its chips below when it has any, else acts at once. */
function PracticeRow({ mark, title, text, open, onPress, children }: {
  mark: string; title: string; text: string; open?: boolean; onPress: () => void; children?: ReactNode;
}) {
  return (
    <View>
      <Pressable
        onPress={onPress}
        style={({ pressed }) => [styles.row, pressed && { opacity: 0.7 }]}
        accessibilityRole="button"
        accessibilityState={children ? { expanded: !!open } : undefined}>
        <View style={styles.mark}>
          <Text style={styles.markText}>{mark}</Text>
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={styles.rowTitle}>{title}</Text>
          <Text style={type.small} numberOfLines={1}>{text}</Text>
        </View>
        {children ? <ChevronIcon size={16} color={colors.muted} up={open} /> : <ArrowIcon size={16} color={colors.muted} />}
      </Pressable>
      {open && <View style={styles.chips}>{children}</View>}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: spacing(2.5), paddingBottom: spacing(4), gap: spacing(2) },
  topRow: { flexDirection: 'row', alignItems: 'center', gap: spacing(1.25), marginTop: spacing(1) },
  top: { flex: 1, gap: spacing(0.5) },
  hello: { ...type.title, fontSize: 28, letterSpacing: -0.8 },
  daily: { backgroundColor: colors.ink, borderRadius: radius.card, padding: spacing(2.5), gap: spacing(1.5) },
  dailyMeta: { flexDirection: 'row', justifyContent: 'space-between' },
  dailyLabel: { fontFamily: fonts.semibold, fontSize: 12, letterSpacing: 1.2, textTransform: 'uppercase', color: colors.faint },
  dailyTopic: { fontFamily: fonts.semibold, fontSize: 22, lineHeight: 28, letterSpacing: -0.5, color: colors.white },
  dailyFoot: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing(1) },
  dailyNote: { ...type.small, color: colors.faint, flex: 1 },
  dailyFirst: { color: '#C9971F', fontFamily: fonts.semibold },
  best: { backgroundColor: colors.card, borderRadius: radius.card, padding: spacing(2.5), flexDirection: 'row', alignItems: 'center', gap: spacing(1.5), ...shadow },
  bestScore: { fontFamily: fonts.bold, fontSize: 30, letterSpacing: -1, color: colors.ink },
  bestButton: { height: 44, borderRadius: radius.pill, backgroundColor: colors.ink, paddingHorizontal: spacing(2), justifyContent: 'center' },
  bestButtonText: { fontFamily: fonts.semibold, fontSize: 14, color: colors.white },
  dailyButton: { backgroundColor: colors.white, borderRadius: radius.pill, paddingHorizontal: spacing(2), height: 40, justifyContent: 'center' },
  dailyButtonText: { fontFamily: fonts.semibold, fontSize: 14, color: colors.ink },
  path: { backgroundColor: colors.card, borderRadius: radius.card, padding: spacing(2.75), gap: spacing(2), ...shadow },
  pathMeta: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  steps: { flexDirection: 'row', gap: 6 },
  step: { flex: 1, height: 8, borderRadius: 4, backgroundColor: colors.line },
  levelTitle: { fontFamily: fonts.semibold, fontSize: 22, lineHeight: 28, letterSpacing: -0.5, color: colors.ink },
  pathButton: { height: 52, borderRadius: radius.pill, backgroundColor: colors.ink, alignItems: 'center', justifyContent: 'center' },
  pathButtonText: { fontFamily: fonts.semibold, fontSize: 15, color: colors.white },
  section: { ...type.heading, marginTop: spacing(0.5) },
  practice: { backgroundColor: colors.card, borderRadius: radius.tile, padding: spacing(0.75), ...shadow },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing(1.75), padding: spacing(1.5), minHeight: 44 },
  mark: { width: 40, height: 40, borderRadius: 12, backgroundColor: colors.fill, alignItems: 'center', justifyContent: 'center' },
  markText: { fontFamily: fonts.semibold, fontSize: 15, color: colors.ink },
  rowTitle: { fontFamily: fonts.semibold, fontSize: 15, color: colors.ink },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing(1), paddingHorizontal: spacing(1.5), paddingBottom: spacing(1.5) },
});
