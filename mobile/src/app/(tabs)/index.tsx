import { useQuery } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { CategoriesSheet } from '@/components/categories-sheet';
import { DiscArt, MicArt } from '@/components/icons';
import { Badge, Button, Muted, SectionTitle } from '@/components/ui';
import { fmt, t } from '@/i18n/ru';
import { api } from '@/lib/api';
import { recordDaily, timeLeft, useDaily, useLeague, useLevels } from '@/lib/engagement';
import { useCategories } from '@/lib/use-categories';
import { colors, fonts, radius, shadow, spacing, type } from '@/theme';

export default function Home() {
  const me = useQuery({ queryKey: ['me'], queryFn: api.me });
  const categories = useCategories();
  const allCategories = useCategories(undefined, { includeHidden: true });
  const [filterOpen, setFilterOpen] = useState(false);
  const genres = useQuery({ queryKey: ['genres'], queryFn: api.genres });
  const daily = useDaily();
  const levels = useLevels();
  const league = useLeague();

  const start = (params?: { category?: string; genre?: string }) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    router.push(params ? { pathname: '/topic', params } : '/topic');
  };

  const today = new Date().toLocaleDateString('ru-RU', { weekday: 'long', day: 'numeric', month: 'long' });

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
            }}
          />
        }>
        <View style={styles.top}>
          <Text style={type.overline}>{today}</Text>
          <Text style={type.display}>{t.home.hello}</Text>
          {!!me.data?.streakDays && <Muted>🔥 {fmt(t.home.streak, { n: me.data.streakDays })}</Muted>}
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
              <Text style={styles.dailyNote}>
                {daily.data.mine
                  ? fmt(t.daily.homeDone, { score: daily.data.mine.score, rank: daily.data.mine.rank })
                  : fmt(t.daily.participants, { n: daily.data.participants })}
              </Text>
              {!daily.data.mine && (
                <Pressable style={styles.dailyButton} onPress={() => recordDaily(daily.data!.topic)} hitSlop={6}>
                  <Text style={styles.dailyButtonText}>{t.daily.record}</Text>
                </Pressable>
              )}
            </View>
          </Pressable>
        )}

        <View style={styles.pair}>
          <Pressable style={({ pressed }) => [styles.mini, pressed && { opacity: 0.85 }]} onPress={() => router.push('/levels')}>
            <Text style={type.overline}>{t.levels.homeTitle}</Text>
            <Text style={type.heading}>
              {levels.data
                ? fmt(t.levels.homeText, { n: Math.min(levels.data.passed + 1, levels.data.total), total: levels.data.total })
                : '…'}
            </Text>
            <View style={styles.miniTrack}>
              <View style={[styles.miniFill, { width: `${levels.data ? (levels.data.passed / levels.data.total) * 100 : 0}%` }]} />
            </View>
          </Pressable>
          <Pressable style={({ pressed }) => [styles.mini, pressed && { opacity: 0.85 }]} onPress={() => router.push('/league')}>
            <Text style={type.overline}>{t.league.homeTitle}</Text>
            <Text style={type.heading} numberOfLines={2}>
              {league.data && !league.data.needsNickname
                ? fmt(t.league.homeText, { name: t.league.tiersShort[league.data.tier], rank: league.data.rank })
                : t.league.homeNoNick}
            </Text>
          </Pressable>
        </View>

        <SectionTitle>{t.home.featured}</SectionTitle>
        <Pressable onPress={() => start()} style={({ pressed }) => [styles.featured, pressed && { opacity: 0.9 }]}>
          <View style={styles.featuredArt}>
            <MicArt size={84} />
          </View>
          <View style={styles.featuredBody}>
            <Text style={type.small}>{t.home.featuredLabel}</Text>
            <Text style={[type.heading, { marginTop: 2 }]}>{t.home.heroTitle}</Text>
            <Text style={[type.body, { color: colors.muted, marginTop: spacing(1) }]}>{t.home.heroText}</Text>
            <View style={{ flex: 1 }} />
            <View style={{ alignSelf: 'flex-start' }}>
              <Button small variant="outline" label={t.home.heroButton} onPress={() => start()} />
            </View>
          </View>
        </Pressable>

        <SectionTitle
          right={
            <Pressable onPress={() => setFilterOpen(true)} hitSlop={8} accessibilityRole="button">
              <Text style={styles.filterLink}>
                {fmt(t.home.filter, { on: categories.length, all: allCategories.length })}
              </Text>
            </Pressable>
          }>
          {t.home.themes}
        </SectionTitle>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.carousel}
          style={styles.carouselWrap}>
          {categories.map((c) => (
            <Pressable key={c.name} onPress={() => start({ category: c.name })} style={({ pressed }) => [styles.tile, pressed && { opacity: 0.85 }]}>
              <View style={styles.tileArt}>
                <DiscArt size={60} />
                <View style={styles.tileBadge}>
                  <Badge label={c.badge ?? t.home.categoryLabel.toUpperCase()} tone={c.badge ? 'accent' : 'neutral'} />
                </View>
              </View>
              <Text style={[type.label, { marginTop: spacing(2.5) }]}>{t.home.categoryLabel}</Text>
              <Text style={[type.heading, styles.center]}>{c.name}</Text>
              <Text style={[type.small, styles.center, { color: colors.faint }]} numberOfLines={2}>
                {c.description}
              </Text>
            </Pressable>
          ))}
        </ScrollView>

        {!!genres.data?.length && (
          <>
            <SectionTitle>{t.home.genres}</SectionTitle>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.carousel}
              style={styles.carouselWrap}>
              {genres.data.map((g) => {
                const info = t.home.genreInfo[g.name];
                return (
                  <Pressable
                    key={g.name}
                    onPress={() => start({ genre: g.name })}
                    style={({ pressed }) => [styles.genre, pressed && { opacity: 0.85 }]}>
                    <Text style={styles.genreIcon}>{info?.icon ?? '🎤'}</Text>
                    <View style={{ gap: 2 }}>
                      <Text style={styles.genreName}>{g.name}</Text>
                      {!!info && <Text style={styles.genreText}>{info.text}</Text>}
                    </View>
                  </Pressable>
                );
              })}
            </ScrollView>
          </>
        )}
      </ScrollView>
      <CategoriesSheet visible={filterOpen} onClose={() => setFilterOpen(false)} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: spacing(2.5), paddingBottom: spacing(4), gap: spacing(1.5) },
  top: { gap: spacing(0.5), marginTop: spacing(1), marginBottom: spacing(1) },
  featured: {
    flexDirection: 'row',
    backgroundColor: colors.card,
    borderRadius: radius.card,
    overflow: 'hidden',
    minHeight: 180,
    ...shadow,
  },
  daily: { backgroundColor: colors.ink, borderRadius: radius.card, padding: spacing(2.5), gap: spacing(1.5) },
  dailyMeta: { flexDirection: 'row', justifyContent: 'space-between' },
  dailyLabel: { fontFamily: fonts.semibold, fontSize: 12, letterSpacing: 1.2, textTransform: 'uppercase', color: colors.faint },
  dailyTopic: { fontFamily: fonts.semibold, fontSize: 22, lineHeight: 28, letterSpacing: -0.5, color: colors.white },
  dailyFoot: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing(1) },
  dailyNote: { ...type.small, color: colors.faint, flex: 1 },
  dailyButton: { backgroundColor: colors.white, borderRadius: radius.pill, paddingHorizontal: spacing(2), height: 40, justifyContent: 'center' },
  dailyButtonText: { fontFamily: fonts.semibold, fontSize: 14, color: colors.ink },
  pair: { flexDirection: 'row', gap: spacing(1.5) },
  mini: { flex: 1, backgroundColor: colors.card, borderRadius: radius.tile, padding: spacing(2), gap: spacing(0.75), ...shadow },
  miniTrack: { height: 4, borderRadius: 2, backgroundColor: colors.fill, overflow: 'hidden', marginTop: spacing(0.5) },
  miniFill: { height: 4, borderRadius: 2, backgroundColor: colors.ink },
  featuredArt: { width: '36%', backgroundColor: colors.ink, alignItems: 'center', justifyContent: 'center' },
  featuredBody: { flex: 1, padding: spacing(2) },
  carouselWrap: { marginHorizontal: -spacing(2.5) },
  carousel: { paddingHorizontal: spacing(2.5), gap: spacing(1.5), paddingVertical: spacing(0.5) },
  tile: {
    width: 156,
    backgroundColor: colors.card,
    borderRadius: radius.card,
    padding: spacing(2),
    paddingTop: spacing(3),
    alignItems: 'center',
    ...shadow,
  },
  tileArt: { alignItems: 'center' },
  tileBadge: { position: 'absolute', bottom: -10 },
  center: { textAlign: 'center', marginTop: 4 },
  genre: {
    width: 140,
    height: 150,
    backgroundColor: colors.ink,
    borderRadius: radius.card,
    padding: spacing(1.75),
    justifyContent: 'space-between',
  },
  genreIcon: { fontSize: 28 },
  filterLink: { ...type.small, color: colors.accent, fontFamily: fonts.semibold },
  genreName: { ...type.heading, fontSize: 16, lineHeight: 20, color: colors.card },
  genreText: { ...type.small, color: colors.faint },
});
