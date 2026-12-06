import { router, useLocalSearchParams } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import { AwardMedal, AWARDS, Medal, badgeName } from '@/components/medal';
import { Button } from '@/components/ui';
import { t } from '@/i18n/ru';
import { useAchievements } from '@/lib/engagement';
import { colors, fonts, spacing, type } from '@/theme';

const formatDate = (iso: string) => new Date(iso).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' });

/** Explains a medal tapped next to a nickname: a subscription medal (`badge`) or an award (`award`). */
export default function MedalScreen() {
  const { badge, award, owner } = useLocalSearchParams<{ badge?: string; award?: string; owner?: string }>();
  const mine = useAchievements();

  let big: React.ReactNode = null;
  let title = '';
  let text = '';
  const lines: [string, string][] = [];
  if (badge) {
    big = <Medal badge={badge} size={96} />;
    title = badgeName(badge) ?? '';
    text = t.medals.plan[badge] ?? '';
  } else if (award && AWARDS[award]) {
    const info = AWARDS[award];
    const earned = mine.data?.earned.find((a) => a.id === award);
    const ahead = earned ? undefined : mine.data?.next.find((a) => a.id === award);
    const next = mine.data?.next.find((a) => a.kind === info.kind);
    big = <AwardMedal award={info} size={96} locked={!!ahead} />;
    title = info.title;
    text = earned?.description ?? ahead?.description ?? '';
    if (ahead) lines.push([t.medals.progress, `${ahead.done ?? 0} / ${ahead.need}`]);
    if (earned?.earnedAt) lines.push([t.medals.earnedAt, formatDate(earned.earnedAt)]);
    if (earned && next) lines.push([t.medals.next, next.title]);
  }
  if (owner) lines.unshift([t.medals.owner, owner]);

  return (
    <View style={styles.screen}>
      <View style={styles.handle} />
      {big}
      <Text style={styles.title}>{title}</Text>
      {!!text && <Text style={[type.body, styles.text]}>{text}</Text>}
      <View style={styles.lines}>
        {lines.map(([k, v]) => (
          <View key={k} style={styles.line}>
            <Text style={[type.body, { color: colors.muted }]}>{k}</Text>
            <Text style={[type.body, { fontFamily: fonts.semibold }]}>{v}</Text>
          </View>
        ))}
      </View>
      <View style={{ alignSelf: 'stretch', marginTop: 'auto' }}>
        <Button label={t.medals.close} variant="outline" onPress={() => router.back()} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.card, alignItems: 'center', padding: spacing(3), paddingBottom: spacing(5), gap: spacing(1.25) },
  handle: { width: 40, height: 5, borderRadius: 3, backgroundColor: colors.line, marginBottom: spacing(2) },
  title: { fontFamily: fonts.bold, fontSize: 24, color: colors.ink, marginTop: spacing(1) },
  text: { color: colors.muted, textAlign: 'center' },
  lines: { alignSelf: 'stretch', marginTop: spacing(1) },
  line: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: spacing(1.25), borderTopWidth: 1, borderTopColor: colors.fill },
});
