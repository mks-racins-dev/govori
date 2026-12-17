import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Alert, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Circle, Path as SvgPath } from 'react-native-svg';

import { Button, Centered, Muted } from '@/components/ui';
import { fmt, t } from '@/i18n/ru';
import { Levels } from '@/lib/api';
import { useLevels } from '@/lib/engagement';
import { usePullRefresh } from '@/lib/refresh';
import { useTourTarget } from '@/lib/tour';
import { colors, fonts, spacing } from '@/theme';

const BLUE = colors.chart;
// Nodes snake left and right down the path.
const OFFSETS = [0, 90, 0, -90];
const NODE = 64;
const CURRENT = 96;
const LABEL = 34;
const CARD = 150;
const CHAPTER = 56;

type Level = Levels['chapters'][number]['levels'][number];
type Item =
  | { kind: 'chapter'; key: string; y: number; title: string; done: boolean }
  | { kind: 'level'; key: string; y: number; x: number; level: Level };

/** The speaker's path: chapters per rubric criterion, each with levels passed by ordinary recordings. */
export default function PathScreen() {
  const levels = useLevels();
  const [width, setWidth] = useState(0);
  const pull = usePullRefresh(levels.refetch);

  if (!levels.data) {
    return (
      <SafeAreaView style={styles.screen} edges={['top']}>
        <Centered>
          {levels.isError ? (
            <>
              <Muted>{t.common.error}</Muted>
              <Button label={t.common.retry} variant="outline" onPress={() => levels.refetch()} />
            </>
          ) : (
            <ActivityIndicator color={colors.muted} />
          )}
        </Centered>
      </SafeAreaView>
    );
  }

  const data = levels.data;
  const chapterIndex = data.chapters.findIndex((c) => c.levels.some((l) => l.state === 'current'));
  const current = data.chapters[chapterIndex];

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl {...pull} />}>
        <View style={styles.header}>
          <View style={{ gap: 4 }}>
            {current && (
              <Text style={styles.overline}>{fmt(t.levels.chapterOf, { n: chapterIndex + 1, total: data.chapters.length })}</Text>
            )}
            <Text style={styles.title}>{t.levels.title}</Text>
          </View>
          <Text style={styles.count}>
            {data.passed}
            <Text style={{ color: '#9A9AA2' }}>/{data.total}</Text>
          </Text>
        </View>

        {current ? <ChapterCard chapter={current} /> : <FinishedCard />}

        <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>{width > 0 && <Map data={data} width={width} />}</View>
      </ScrollView>
    </SafeAreaView>
  );
}

function ChapterCard({ chapter }: { chapter: Levels['chapters'][number] }) {
  const ref = useTourTarget('path-chapter');
  const done = chapter.levels.filter((l) => l.state === 'passed').length;
  const r = 22;
  const c = 2 * Math.PI * r;
  return (
    <View ref={ref} collapsable={false} style={styles.chapter}>
      <Svg width={54} height={54} viewBox="0 0 54 54">
        <Circle cx={27} cy={27} r={r} fill="none" stroke="rgba(255,255,255,0.14)" strokeWidth={6} />
        <Circle cx={27} cy={27} r={r} fill="none" stroke={colors.white} strokeWidth={6} strokeLinecap="round"
          strokeDasharray={`${c}`} strokeDashoffset={c * (1 - done / chapter.levels.length)} transform="rotate(-90 27 27)" />
      </Svg>
      <View style={{ flex: 1, gap: 3 }}>
        <Text style={styles.chapterTitle}>{chapter.title}</Text>
        <Text style={styles.chapterText}>{chapter.description}</Text>
      </View>
    </View>
  );
}

function FinishedCard() {
  return (
    <View style={styles.chapter}>
      <Text style={styles.chapterTitle}>{t.levels.finished}</Text>
    </View>
  );
}

/** Lays the chapters and levels out top to bottom, then draws the trail through the level nodes. */
function layout(data: Levels, width: number) {
  const items: Item[] = [];
  let y = 0;
  let i = 0;
  for (const chapter of data.chapters) {
    items.push({ kind: 'chapter', key: chapter.id, y, title: chapter.title, done: chapter.levels.every((l) => l.state === 'passed') });
    y += CHAPTER;
    for (const level of chapter.levels) {
      const x = width / 2 + OFFSETS[i++ % OFFSETS.length];
      const size = level.state === 'current' ? CURRENT : NODE;
      items.push({ kind: 'level', key: level.id, y: y + size / 2, x, level });
      y += size + (level.state === 'current' ? CARD : LABEL) + spacing(2);
    }
  }
  return { items, height: y };
}

function trail(points: { x: number; y: number }[]) {
  return points
    .map((p, k) => {
      if (k === 0) return `M${p.x} ${p.y}`;
      const q = points[k - 1];
      const mid = (q.y + p.y) / 2;
      return `C${q.x} ${mid} ${p.x} ${mid} ${p.x} ${p.y}`;
    })
    .join(' ');
}

function Map({ data, width }: { data: Levels; width: number }) {
  const { items, height } = layout(data, width);
  const nodes = items.filter((it): it is Extract<Item, { kind: 'level' }> => it.kind === 'level');
  const reached = nodes.findIndex((n) => n.level.state !== 'passed');
  const donePoints = nodes.slice(0, reached === -1 ? nodes.length : reached + 1);

  return (
    <View style={{ height }}>
      <Svg width={width} height={height} style={StyleSheet.absoluteFill}>
        <SvgPath d={trail(nodes)} fill="none" stroke="#DCDCE1" strokeWidth={3} strokeDasharray="2 9" strokeLinecap="round" />
        {donePoints.length > 1 && <SvgPath d={trail(donePoints)} fill="none" stroke={colors.ink} strokeWidth={3} strokeLinecap="round" />}
      </Svg>

      {items.map((it) =>
        it.kind === 'chapter' ? (
          <View key={it.key} style={[styles.chapterLabelWrap, { top: it.y + 8 }]}>
            <Text style={styles.chapterLabel}>{it.title}{it.done ? ' ✓' : ''}</Text>
          </View>
        ) : (
          <LevelNode key={it.key} item={it} width={width} />
        ),
      )}
    </View>
  );
}

function LevelNode({ item, width }: { item: Extract<Item, { kind: 'level' }>; width: number }) {
  const { level, x, y } = item;

  // Levels are passed by ordinary recordings: the current one starts a recording, the others explain themselves.
  const start = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    router.push('/topic');
  };
  const explain = () => {
    Haptics.selectionAsync();
    const body = level.state === 'passed' ? `${t.levels.passed}\n\n${level.hint}` : `${level.hint}\n\n${t.levels.locked}`;
    Alert.alert(`${level.number}. ${level.title}`, body);
  };

  if (level.state === 'current') {
    return (
      <>
        <Pressable onPress={start} style={({ pressed }) => [styles.current, { left: x - CURRENT / 2, top: y - CURRENT / 2 },
          pressed && { transform: [{ scale: 0.94 }] }]}
          accessibilityRole="button" accessibilityLabel={fmt(t.levels.current, { n: level.number })}>
          <Text style={styles.currentNumber}>{level.number}</Text>
        </Pressable>
        <Pressable onPress={start} style={[styles.bubble, { top: y + CURRENT / 2 + spacing(2), width: width - spacing(4), left: spacing(2) }]}>
          <Text style={styles.bubbleLabel}>{fmt(t.levels.current, { n: level.number })}</Text>
          <Text style={styles.bubbleTitle}>{level.title}</Text>
          <Text style={styles.bubbleHint}>{level.hint}</Text>
          {level.required > 1 && (
            <View style={styles.progressRow}>
              <View style={styles.track}>
                <View style={[styles.fill, { width: `${(level.progress / level.required) * 100}%` }]} />
              </View>
              <Text style={styles.progressText}>{fmt(t.levels.progress, { done: level.progress, need: level.required })}</Text>
            </View>
          )}
          <View style={styles.go}>
            <Text style={styles.goText}>{t.levels.start}</Text>
          </View>
        </Pressable>
      </>
    );
  }

  const passed = level.state === 'passed';
  return (
    <>
      <Pressable onPress={explain}
        style={({ pressed }) => [styles.node, passed ? styles.passed : styles.locked, { left: x - NODE / 2, top: y - NODE / 2 },
          pressed && { opacity: 0.7 }]}
        accessibilityRole="button" accessibilityLabel={`${level.number}. ${level.title}`}>
        {passed ? (
          <Svg width={22} height={22} viewBox="0 0 24 24">
            <SvgPath d="m5 12.5 4.5 4.5L19 7.5" stroke={colors.white} strokeWidth={2.4} fill="none" strokeLinecap="round" strokeLinejoin="round" />
          </Svg>
        ) : (
          <Text style={styles.nodeText}>{level.number}</Text>
        )}
      </Pressable>
      <Text style={[styles.nodeLabel, { left: x - 70, top: y + NODE / 2 + 6 }, passed && { color: colors.ink }]} numberOfLines={1}>
        {level.title}
      </Text>
    </>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: spacing(2.5), paddingTop: spacing(3.5), paddingBottom: spacing(6), gap: spacing(2) },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end' },
  overline: { fontFamily: fonts.semibold, fontSize: 12, letterSpacing: 1.2, textTransform: 'uppercase', color: '#6E6E76' },
  title: { fontFamily: fonts.bold, fontSize: 30, lineHeight: 34, letterSpacing: -0.9, color: colors.ink },
  count: { fontFamily: fonts.semibold, fontSize: 15, color: colors.ink },
  chapter: { backgroundColor: colors.ink, borderRadius: 26, paddingVertical: 18, paddingHorizontal: 20, flexDirection: 'row', alignItems: 'center', gap: 16 },
  chapterTitle: { fontFamily: fonts.semibold, fontSize: 17, color: colors.white },
  chapterText: { fontFamily: fonts.regular, fontSize: 13, lineHeight: 18, color: '#A8A8B0' },
  chapterLabelWrap: { position: 'absolute', left: 0, right: 0, alignItems: 'center' },
  chapterLabel: {
    fontFamily: fonts.semibold, fontSize: 12, letterSpacing: 1.2, textTransform: 'uppercase', color: '#6E6E76',
    backgroundColor: colors.bg, paddingHorizontal: spacing(1.25), paddingVertical: 4, overflow: 'hidden',
  },
  node: { position: 'absolute', width: NODE, height: NODE, borderRadius: NODE / 2, alignItems: 'center', justifyContent: 'center' },
  passed: { backgroundColor: colors.ink },
  locked: { backgroundColor: colors.card, borderWidth: 2, borderColor: '#DCDCE1' },
  nodeText: { fontFamily: fonts.bold, fontSize: 18, color: '#9A9AA2' },
  nodeLabel: { position: 'absolute', width: 140, textAlign: 'center', fontFamily: fonts.medium, fontSize: 12, color: '#8E8E96' },
  current: {
    position: 'absolute', width: CURRENT, height: CURRENT, borderRadius: CURRENT / 2, backgroundColor: BLUE,
    borderWidth: 10, borderColor: '#DCE6FF', alignItems: 'center', justifyContent: 'center',
    shadowColor: BLUE, shadowOpacity: 0.35, shadowRadius: 18, shadowOffset: { width: 0, height: 10 }, elevation: 6,
  },
  currentNumber: { fontFamily: fonts.bold, fontSize: 28, color: colors.white },
  bubble: {
    position: 'absolute', backgroundColor: colors.card, borderRadius: 22, paddingVertical: 16, paddingHorizontal: 18, gap: 6,
    shadowColor: '#000', shadowOpacity: 0.08, shadowRadius: 22, shadowOffset: { width: 0, height: 10 }, elevation: 4,
  },
  bubbleLabel: { fontFamily: fonts.semibold, fontSize: 11, letterSpacing: 1, textTransform: 'uppercase', color: '#1F3F9E' },
  bubbleTitle: { fontFamily: fonts.semibold, fontSize: 17, color: colors.ink },
  bubbleHint: { fontFamily: fonts.regular, fontSize: 13, lineHeight: 18, color: '#6E6E76' },
  progressRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 4 },
  track: { flex: 1, height: 6, borderRadius: 3, backgroundColor: '#EDEDF0', overflow: 'hidden' },
  fill: { height: 6, borderRadius: 3, backgroundColor: BLUE },
  go: { alignSelf: 'flex-start', marginTop: 8, height: 40, paddingHorizontal: 18, borderRadius: 20, backgroundColor: colors.ink, justifyContent: 'center' },
  goText: { fontFamily: fonts.semibold, fontSize: 14, color: colors.white },
  progressText: { fontFamily: fonts.semibold, fontSize: 12, color: colors.ink },
});
