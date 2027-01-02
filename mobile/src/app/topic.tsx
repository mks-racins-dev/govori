import { useQuery } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { ActivityIndicator, AppState, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { MicArt, ShuffleIcon } from '@/components/icons';
import { Badge, Button, Centered, Header, Muted, Screen } from '@/components/ui';
import { fmt, t } from '@/i18n/ru';
import { api, Topic } from '@/lib/api';
import { isOutOfRecordings, useBilling } from '@/lib/billing';
import { colors, fonts, radius, shadow, spacing, type } from '@/theme';

const MAX_REROLLS = 2;

/** Harder topics get more time to think: 10 s easy, 15 s medium, 20 s hard. */
function prepSeconds(difficulty: number) {
  return 5 + 5 * Math.min(Math.max(difficulty, 1), 3);
}

function subscribeToAppState(onChange: () => void) {
  const subscription = AppState.addEventListener('change', onChange);
  return () => subscription.remove();
}

const isAppActive = () => AppState.currentState === 'active';

export default function TopicScreen() {
  const { category, genre, daily } = useLocalSearchParams<{ category?: string; genre?: string; daily?: string }>();
  // The topic of the day comes in as a parameter: no random pick and no rerolls.
  const fixed = useMemo(() => (daily ? (JSON.parse(daily) as Topic) : null), [daily]);
  const [rerolls, setRerolls] = useState(0);
  const [exclude, setExclude] = useState<number | undefined>();
  const [secondsLeft, setSecondsLeft] = useState(prepSeconds(1));
  // Paused prep: the countdown waits for as long as the topic needs thinking over.
  const [paused, setPaused] = useState(false);
  // Android can keep timers running in the background, where the recording would start unseen.
  const appActive = useSyncExternalStore(subscribeToAppState, isAppActive);
  const started = useRef(false);
  const billing = useBilling();

  // Nothing left to record with: the paywall opens before the user spends effort on a topic.
  // If the status can't be loaded, the server still refuses the upload, and the record screen opens the paywall.
  const blocked = isOutOfRecordings(billing.data);
  useEffect(() => {
    if (blocked) router.replace({ pathname: '/paywall', params: { reason: billing.data!.plan ? 'limit' : 'free' } });
  }, [blocked, billing.data]);

  const random = useQuery({
    queryKey: ['topic', category, genre, rerolls],
    queryFn: () => api.randomTopic(exclude, category, genre),
    staleTime: Infinity,
    gcTime: 0,
    enabled: !fixed,
  });
  const topic = fixed
    ? ({ data: fixed, isPending: false, isError: false, refetch: random.refetch } as const)
    : random;

  const start = () => {
    // The screen stays until the next one opens: another press or tick must not open a second recording.
    if (!topic.data || started.current) return;
    started.current = true;
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    router.replace({
      pathname: '/record',
      params: { topicId: String(topic.data.id), topicText: topic.data.text },
    });
  };

  // Prep countdown restarts whenever a new topic arrives, then auto-starts recording.
  useEffect(() => {
    if (!topic.data || blocked) return;
    setSecondsLeft(prepSeconds(topic.data.difficulty));
    setPaused(false);
  }, [topic.data, blocked]);

  useEffect(() => {
    if (!topic.data || blocked || paused || !appActive) return;
    const id = setInterval(() => setSecondsLeft((s) => s - 1), 1000);
    return () => clearInterval(id);
  }, [topic.data, blocked, paused, appActive]);

  const togglePause = () => {
    Haptics.selectionAsync();
    setPaused((p) => !p);
  };

  useEffect(() => {
    if (secondsLeft <= 0 && topic.data) start();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [secondsLeft]);

  const reroll = () => {
    setExclude(topic.data?.id);
    setRerolls((r) => r + 1);
  };

  const prepTotal = prepSeconds(topic.data?.difficulty ?? 1);
  const prepProgress = 1 - Math.max(secondsLeft, 0) / prepTotal;

  return (
    <Screen
      scroll={false}
      footer={
        <View style={styles.footer}>
          <Button label={t.topic.start} onPress={start} disabled={!topic.data} />
        </View>
      }>
      <Header />
      {topic.isPending ? (
        <Centered>
          <ActivityIndicator color={colors.muted} />
        </Centered>
      ) : topic.isError ? (
        <Centered>
          <Muted>{t.common.error}</Muted>
          <Button label={t.common.retry} variant="outline" onPress={() => topic.refetch()} />
        </Centered>
      ) : (
        <View style={{ flex: 1, justifyContent: 'center', gap: spacing(3) }}>
          <View style={styles.card}>
            <View style={styles.art}>
              <MicArt size={64} />
            </View>
            <View style={styles.body}>
              <View style={styles.meta}>
                <View style={styles.badges}>
                  {!!topic.data.genre && <Badge label={topic.data.genre.toUpperCase()} />}
                  <Badge label={topic.data.category.toUpperCase()} tone="neutral" />
                </View>
                <Difficulty level={topic.data.difficulty} />
              </View>
              <Text style={[type.title, styles.topic]}>{topic.data.text}</Text>
              {/* The technique this topic is made for; legacy topics have none. */}
              {!!topic.data.technique && (
                <View style={styles.tip}>
                  <Text style={styles.tipLabel}>{`${t.topic.technique} · ${topic.data.technique}`}</Text>
                  {!!topic.data.hint && <Text style={styles.tipText}>{topic.data.hint}</Text>}
                </View>
              )}
              <View style={styles.track}>
                <View style={[styles.trackFill, paused && { backgroundColor: colors.faint }, { width: `${prepProgress * 100}%` }]} />
              </View>
              <View style={styles.prepRow}>
                <Text style={[type.small, { flex: 1 }]}>
                  {paused ? t.topic.paused : fmt(t.topic.autoStart, { s: Math.max(secondsLeft, 0) })}
                </Text>
                <Pressable onPress={togglePause} hitSlop={10} accessibilityRole="button"
                  accessibilityLabel={paused ? t.topic.resume : t.topic.pause}
                  style={({ pressed }) => [styles.pause, paused && styles.pauseOn, pressed && { transform: [{ scale: 0.92 }] }]}>
                  <Svg width={14} height={14} viewBox="0 0 24 24">
                    {paused ? (
                      <Path d="M7 4.5v15l12.5-7.5L7 4.5Z" fill={colors.white} />
                    ) : (
                      <Path d="M7 4h3.5v16H7zM13.5 4H17v16h-3.5z" fill={colors.ink} />
                    )}
                  </Svg>
                  <Text style={[styles.pauseText, paused && { color: colors.white }]}>{paused ? t.topic.resume : t.topic.pause}</Text>
                </Pressable>
              </View>
            </View>
          </View>

          {!fixed && rerolls < MAX_REROLLS && (
            <Pressable style={styles.reroll} onPress={reroll} hitSlop={8}>
              <ShuffleIcon size={18} color={colors.muted} />
              <Text style={[type.label, { fontSize: 14 }]}>
                {t.topic.reroll} · {MAX_REROLLS - rerolls}
              </Text>
            </Pressable>
          )}
        </View>
      )}
    </Screen>
  );
}

function Difficulty({ level }: { level: number }) {
  const label = t.topic.difficulty[Math.min(Math.max(level, 1), 3) - 1];
  return (
    <View style={styles.dots} accessibilityLabel={label}>
      {[1, 2, 3].map((i) => (
        <View key={i} style={[styles.dot, i <= level && { backgroundColor: colors.ink }]} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  meta: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing(1) },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing(0.75), flexShrink: 1 },
  dots: { flexDirection: 'row', gap: 4 },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: colors.line },
  card: { backgroundColor: colors.card, borderRadius: radius.card, overflow: 'hidden', ...shadow },
  art: { height: 112, backgroundColor: colors.ink, alignItems: 'center', justifyContent: 'center' },
  body: { padding: spacing(3), gap: spacing(2), alignItems: 'stretch' },
  topic: { textAlign: 'center', fontSize: 26, lineHeight: 32 },
  track: { height: 2, backgroundColor: colors.line, borderRadius: 1, overflow: 'hidden', marginTop: spacing(1) },
  trackFill: { height: 2, backgroundColor: colors.ink },
  reroll: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing(1) },
  tip: { backgroundColor: colors.fill, borderRadius: 16, paddingVertical: 12, paddingHorizontal: 14, gap: 4 },
  tipLabel: { fontFamily: fonts.semibold, fontSize: 12, letterSpacing: 0.6, textTransform: 'uppercase', color: colors.ink },
  tipText: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 20, color: colors.muted },
  prepRow: { flexDirection: 'row', alignItems: 'center', gap: spacing(1.5) },
  pause: {
    flexDirection: 'row', alignItems: 'center', gap: 6, height: 34, paddingHorizontal: 14, borderRadius: 17,
    backgroundColor: colors.fill,
  },
  pauseOn: { backgroundColor: colors.ink },
  pauseText: { fontFamily: fonts.semibold, fontSize: 13, color: colors.ink },
  footer: { padding: spacing(2.5), paddingBottom: spacing(5) },
});
