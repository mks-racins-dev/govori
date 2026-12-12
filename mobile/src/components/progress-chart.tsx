import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Defs, LinearGradient, Line, Path, Stop } from 'react-native-svg';

import { fmt as tpl, t } from '@/i18n/ru';
import type { Progress } from '@/lib/progress';
import { colors, fonts, shadow, spacing } from '@/theme';

const H = 96;
const PAD = 6;
const BLUE = colors.chart;

const num = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1).replace('.', ','));

/** A smooth curve through the points, as cubic segments with horizontal tangents. */
function curve(pts: { x: number; y: number }[]) {
  return pts
    .map((p, i) => {
      if (i === 0) return `M${p.x} ${p.y}`;
      const q = pts[i - 1];
      const mid = (q.x + p.x) / 2;
      return `C${mid} ${q.y} ${mid} ${p.y} ${p.x} ${p.y}`;
    })
    .join(' ');
}

/** Average score over the period with its change, and the trend as a soft area chart. */
export function ProgressChart({ progress, by, onBy }: {
  progress: Progress; by: 'week' | 'month'; onBy: (by: 'week' | 'month') => void;
}) {
  const [w, setW] = useState(0);
  const { points, delta, unit, span, average } = progress;
  const values = points.map((p) => p.value);
  const lo = Math.max(0, Math.floor(Math.min(...values)) - 1);
  const hi = Math.min(10, Math.ceil(Math.max(...values)) + 1);
  const pts = points.map((p, i) => ({
    x: PAD + (i * (w - PAD * 2)) / Math.max(1, points.length - 1),
    y: PAD + ((hi - p.value) * (H - PAD * 2)) / Math.max(1, hi - lo),
  }));
  const line = curve(pts);
  const last = pts[pts.length - 1];
  const caption = unit === 'attempt'
    ? tpl(t.history.avgAttempts, { n: span })
    : tpl(unit === 'month' ? t.history.avgMonths : t.history.avgWeeks, { n: span });

  return (
    <View style={styles.card}>
      <View style={styles.head}>
        <View style={{ gap: 2 }}>
          <Text style={styles.overline}>{caption}</Text>
          <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8 }}>
            <Text style={styles.value}>{num(average)}</Text>
            {delta !== 0 && (
              <Text style={[styles.delta, { color: delta > 0 ? colors.success : colors.danger }]}>
                {`${delta > 0 ? '▲' : '▼'} ${num(Math.abs(delta))}`}
              </Text>
            )}
          </View>
        </View>
        <View style={styles.toggle}>
          {(['week', 'month'] as const).map((k) => (
            <Pressable key={k} onPress={() => onBy(k)} style={[styles.toggleItem, by === k && styles.toggleOn]}
              accessibilityRole="button" accessibilityState={{ selected: by === k }}>
              <Text style={[styles.toggleText, by === k && { color: colors.ink, fontFamily: fonts.semibold }]}>
                {k === 'week' ? t.history.byWeek : t.history.byMonth}
              </Text>
            </Pressable>
          ))}
        </View>
      </View>
      <View onLayout={(e) => setW(e.nativeEvent.layout.width)} style={{ height: H }}>
        {w > 0 && (
          <Svg width={w} height={H}>
            <Defs>
              <LinearGradient id="area" x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor={BLUE} stopOpacity={0.18} />
                <Stop offset="1" stopColor={BLUE} stopOpacity={0.02} />
              </LinearGradient>
            </Defs>
            {[0.25, 0.6, 0.95].map((f) => (
              <Line key={f} x1={0} x2={w} y1={H * f} y2={H * f} stroke="#F0F0F3" strokeWidth={1} />
            ))}
            <Path d={`${line} L${last.x} ${H} L${pts[0].x} ${H} Z`} fill="url(#area)" />
            <Path d={line} fill="none" stroke={BLUE} strokeWidth={2.5} strokeLinecap="round" />
            <Circle cx={last.x} cy={last.y} r={4.5} fill={colors.white} stroke={BLUE} strokeWidth={2.5} />
          </Svg>
        )}
      </View>
      <View style={styles.labels}>
        {points.map((p, i) => (
          <Text key={i} style={styles.label}>{p.label}</Text>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.card, borderRadius: 26, padding: 18, paddingBottom: 14, gap: 10, ...shadow },
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  overline: { fontFamily: fonts.semibold, fontSize: 12, letterSpacing: 1, textTransform: 'uppercase', color: '#6E6E76' },
  value: { fontFamily: fonts.bold, fontSize: 34, letterSpacing: -1, color: colors.ink },
  delta: { fontFamily: fonts.semibold, fontSize: 13 },
  toggle: { flexDirection: 'row', backgroundColor: colors.bg, borderRadius: 12, padding: 3 },
  toggleItem: { height: 28, paddingHorizontal: 10, borderRadius: 9, justifyContent: 'center' },
  toggleOn: { backgroundColor: colors.card, shadowColor: '#000', shadowOpacity: 0.08, shadowRadius: 2, shadowOffset: { width: 0, height: 1 }, elevation: 1 },
  toggleText: { fontFamily: fonts.medium, fontSize: 12, color: '#6E6E76' },
  labels: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: spacing(0.25) },
  label: { fontFamily: fonts.medium, fontSize: 11, color: '#8E8E96' },
});
