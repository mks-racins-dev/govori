import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { Button, Card, Centered, Header, Muted, Screen } from '@/components/ui';
import { fmt, t } from '@/i18n/ru';
import { Levels } from '@/lib/api';
import { useLevels } from '@/lib/engagement';
import { colors, fonts, radius, spacing, type } from '@/theme';

// Nodes snake left and right down the path.
const OFFSETS = [0, 70, 100, 70, 0, -70, -100, -70];

/** The speaker's path: chapters per rubric criterion, each with levels passed by ordinary recordings. */
export default function LevelsScreen() {
  const levels = useLevels();

  if (!levels.data) {
    return (
      <Screen scroll={false}>
        <Header title={t.levels.title} />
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
      </Screen>
    );
  }

  const data = levels.data;
  const current = data.chapters.find((c) => c.levels.some((l) => l.state === 'current'));
  return (
    <Screen>
      <Header title={t.levels.title} right={<Text style={styles.count}>{`${data.passed}/${data.total}`}</Text>} />
      {current ? <ChapterCard chapter={current} /> : <Card><Text style={type.heading}>{t.levels.finished}</Text></Card>}
      <Path data={data} />
    </Screen>
  );
}

function ChapterCard({ chapter }: { chapter: Levels['chapters'][number] }) {
  const done = chapter.levels.filter((l) => l.state === 'passed').length;
  return (
    <Card style={{ gap: spacing(0.75) }}>
      <Text style={type.overline}>{chapter.title}</Text>
      <Text style={type.body}>{chapter.description}</Text>
      <View style={styles.track}>
        <View style={[styles.trackFill, { width: `${(done / chapter.levels.length) * 100}%` }]} />
      </View>
    </Card>
  );
}

function Path({ data }: { data: Levels }) {
  let index = 0;
  return (
    <View style={styles.path}>
      <View style={styles.line} />
      {data.chapters.map((chapter) => (
        <View key={chapter.id} style={{ gap: spacing(3), alignItems: 'center' }}>
          <Text style={styles.chapterTitle}>
            {chapter.title}
            {chapter.levels.every((l) => l.state === 'passed') ? ' ✓' : ''}
          </Text>
          {chapter.levels.map((level) => {
            const offset = OFFSETS[index++ % OFFSETS.length];
            return (
              <View key={level.id} style={{ transform: [{ translateX: offset }], alignItems: 'center', gap: 6 }}>
                {level.state === 'current' ? (
                  <>
                    <View style={styles.currentNode} accessibilityLabel={fmt(t.levels.current, { n: level.number })}>
                      <Text style={styles.currentNumber}>{level.number}</Text>
                    </View>
                    <View style={styles.bubble}>
                      <Text style={styles.bubbleLabel}>{fmt(t.levels.current, { n: level.number })}</Text>
                      <Text style={[type.body, { fontFamily: fonts.semibold }]}>{level.title}</Text>
                      <Text style={type.small}>{level.hint}</Text>
                      {level.required > 1 && (
                        <Text style={[type.small, { color: colors.ink, fontFamily: fonts.semibold }]}>
                          {fmt(t.levels.progress, { done: level.progress, need: level.required })}
                        </Text>
                      )}
                    </View>
                  </>
                ) : (
                  <>
                    <View
                      style={[styles.node, level.state === 'passed' ? styles.passed : styles.locked]}
                      accessibilityLabel={`${level.number}. ${level.title}`}>
                      <Text style={[styles.nodeText, level.state === 'passed' && { color: colors.white }]}>
                        {level.state === 'passed' ? '✓' : level.number}
                      </Text>
                    </View>
                    <Text style={[type.small, { maxWidth: 120, textAlign: 'center' }]} numberOfLines={2}>
                      {level.title}
                    </Text>
                  </>
                )}
              </View>
            );
          })}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  count: { fontFamily: fonts.semibold, fontSize: 13, color: colors.ink },
  track: { height: 6, borderRadius: 3, backgroundColor: colors.fill, overflow: 'hidden', marginTop: spacing(0.5) },
  trackFill: { height: 6, borderRadius: 3, backgroundColor: colors.ink },
  path: { gap: spacing(4), paddingVertical: spacing(2) },
  line: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: '50%',
    width: 2,
    marginLeft: -1,
    backgroundColor: colors.line,
  },
  chapterTitle: {
    fontFamily: fonts.semibold,
    fontSize: 12,
    letterSpacing: 1.2,
    textTransform: 'uppercase',
    color: colors.muted,
    backgroundColor: colors.bg,
    paddingHorizontal: spacing(1),
  },
  node: { width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center' },
  passed: { backgroundColor: colors.ink },
  locked: { backgroundColor: colors.card, borderWidth: 2, borderColor: colors.line },
  nodeText: { fontFamily: fonts.bold, fontSize: 18, color: colors.muted },
  currentNode: {
    width: 88,
    height: 88,
    borderRadius: 44,
    backgroundColor: colors.chart,
    borderWidth: 8,
    borderColor: colors.accentTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  currentNumber: { fontFamily: fonts.bold, fontSize: 26, color: colors.white },
  bubble: { backgroundColor: colors.card, borderRadius: radius.input, padding: spacing(1.75), gap: 4, width: 240 },
  bubbleLabel: { fontFamily: fonts.semibold, fontSize: 11, letterSpacing: 1, textTransform: 'uppercase', color: '#1F3F9E' },
});
