import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, G, Path, Rect, Text as SvgText } from 'react-native-svg';

import { t } from '@/i18n/ru';
import type { Award } from '@/lib/api';
import { colors, fonts } from '@/theme';

type Tier = { fill: string; dark: string; light: string };

/** Medal colours per badge: founder gold, then plans from biggest to smallest. */
const TIERS: Record<string, Tier> = {
  founder: { fill: '#C9971F', dark: '#8A6410', light: '#FFF4CC' },
  govori_prof: { fill: '#7A3FD1', dark: '#4E2591', light: '#F1E6FF' },
  govori_ye: { fill: '#1E8C7E', dark: '#12594F', light: '#DDF6F2' },
  govori_stand: { fill: '#2F5BEA', dark: '#1F3F9E', light: '#E3EBFF' },
  govori_start: { fill: '#3C9A5A', dark: '#256B3D', light: '#E6F5EA' },
};

export function badgeName(badge: string | null | undefined) {
  if (!badge) return null;
  return badge === 'founder' ? t.billing.founder : (t.billing.plans as Record<string, string>)[badge] ?? null;
}

function Emblem({ badge, color }: { badge: string; color: string }) {
  switch (badge) {
    case 'founder': // crown
      return (
        <G>
          <Path d="M15 28 L16.5 18 L20.5 22.5 L24 15.5 L27.5 22.5 L31.5 18 L33 28 Z" fill={color} />
          <Rect x={15} y={29.5} width={18} height={2.6} rx={1.3} fill={color} />
        </G>
      );
    case 'govori_prof': // diamond
      return <Path d="M24 14 L32 22 L24 32 L16 22 Z" fill={color} />;
    case 'govori_ye': // star
      return (
        <Path
          d="M24 14 L26.6 20.4 L33.4 20.8 L28.1 25.1 L29.9 31.8 L24 28 L18.1 31.8 L19.9 25.1 L14.6 20.8 L21.4 20.4 Z"
          fill={color}
        />
      );
    case 'govori_stand': // two chevrons
      return (
        <Path d="M16 21 L24 15.5 L32 21 M16 28.5 L24 23 L32 28.5" stroke={color} strokeWidth={3.2}
          strokeLinecap="round" strokeLinejoin="round" fill="none" />
      );
    default: // one chevron
      return (
        <Path d="M16 26 L24 19 L32 26" stroke={color} strokeWidth={3.2} strokeLinecap="round" strokeLinejoin="round" fill="none" />
      );
  }
}

/** A medal on a ribbon showing the user's status. Renders nothing without a badge. */
export function Medal({ badge, size = 20 }: { badge: string | null | undefined; size?: number }) {
  const tier = badge ? TIERS[badge] : undefined;
  if (!badge || !tier) return null;
  return (
    <Svg width={size} height={size} viewBox="0 0 48 48" accessibilityLabel={badgeName(badge) ?? undefined}>
      <Path d="M15 30 L10 46 L17 42 L21 47 L24 34 Z M33 30 L38 46 L31 42 L27 47 L24 34 Z" fill={tier.dark} />
      <Circle cx={24} cy={23} r={18} fill={tier.fill} stroke={tier.dark} strokeWidth={3} />
      <Circle cx={24} cy={23} r={13.5} fill="none" stroke="#FFFFFF" strokeOpacity={0.45} strokeWidth={1.5} />
      <Emblem badge={badge} color={tier.light} />
    </Svg>
  );
}

/** The user's initial in a circle, ringed in the badge colour, with the medal in the corner. */
export function BadgeAvatar({ name, badge, size = 52, onPress }: {
  name: string; badge: string | null | undefined; size?: number; onPress?: () => void;
}) {
  const ring = badge ? TIERS[badge]?.fill : undefined;
  const label = [name, badgeName(badge)].filter(Boolean).join(' · ');
  return (
    <Pressable onPress={onPress} hitSlop={6} accessibilityRole="button" accessibilityLabel={label}
      style={({ pressed }) => [{ width: size, height: size }, pressed && { opacity: 0.85 }]}>
      <View style={[styles.circle, { width: size, height: size, borderRadius: size / 2 },
        ring && { borderWidth: 3, borderColor: ring }]}>
        <Text style={[styles.initial, { fontSize: size * 0.38 }]}>{name[0]?.toUpperCase() ?? '?'}</Text>
      </View>
      {!!ring && (
        <View style={styles.corner}>
          <Medal badge={badge} size={Math.round(size * 0.5)} />
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  circle: { backgroundColor: colors.line, alignItems: 'center', justifyContent: 'center' },
  initial: { fontFamily: fonts.semibold, color: colors.ink },
  corner: { position: 'absolute', right: -6, bottom: -8 },
});

const METALS: Record<string, Tier> = {
  bronze: { fill: '#B87333', dark: '#7A4A1F', light: '#FBE3CF' },
  silver: { fill: '#8E9AA6', dark: '#5B6570', light: '#F1F4F7' },
  gold: { fill: '#D4A62A', dark: '#8A6410', light: '#FFF4CC' },
  platinum: { fill: '#4FA3C7', dark: '#24667F', light: '#E1F4FB' },
  ruby: { fill: '#C8364A', dark: '#82202F', light: '#FDE3E7' },
};

const HEX = 'M24 3 L42 13.5 V34.5 L24 45 L6 34.5 V13.5 Z';
const ROSETTE =
  'M24 3 L28.5 8.5 L35.5 7.5 L36.5 14.5 L43 18 L39.5 24 L43 30 L36.5 33.5 L35.5 40.5 L28.5 39.5 L24 45 ' +
  'L19.5 39.5 L12.5 40.5 L11.5 33.5 L5 30 L8.5 24 L5 18 L11.5 14.5 L12.5 7.5 L19.5 8.5 Z';

/** An award: a hexagon for recordings milestones, a rosette for scores of 10, with its number on it. */
export function AwardMedal({ award, size = 20, locked = false }: {
  award: Pick<Award, 'label' | 'metal' | 'kind' | 'title'>; size?: number; locked?: boolean;
}) {
  const m = locked ? { fill: colors.line, dark: '#C7C7CC', light: '#8E8E93' } : METALS[award.metal] ?? METALS.bronze;
  const fs = award.label.length <= 2 ? 15 : 12;
  return (
    <Svg width={size} height={size} viewBox="0 0 48 48" accessibilityLabel={award.title}>
      <Path d={award.kind === 'tens' ? ROSETTE : HEX} fill={m.fill} stroke={m.dark} strokeWidth={2.5} />
      <SvgText x={24} y={24 + fs * 0.36} textAnchor="middle" fontWeight="700" fontSize={fs} fill={m.light}>
        {award.label}
      </SvgText>
    </Svg>
  );
}

/** Awards by id, for rankings that only send the id. */
export const AWARDS: Record<string, Pick<Award, 'label' | 'metal' | 'kind' | 'title'>> = {
  rec10: { label: '10', metal: 'bronze', kind: 'recordings', title: '10 выступлений' },
  first10: { label: '10/10', metal: 'ruby', kind: 'tens', title: 'Идеальное выступление' },
  rec50: { label: '50', metal: 'silver', kind: 'recordings', title: '50 выступлений' },
  rec100: { label: '100', metal: 'gold', kind: 'recordings', title: '100 выступлений' },
  rec500: { label: '500', metal: 'platinum', kind: 'recordings', title: '500 выступлений' },
  tens50: { label: '×50', metal: 'gold', kind: 'tens', title: '50 идеальных выступлений' },
  rec1000: { label: '1000', metal: 'ruby', kind: 'recordings', title: '1000 выступлений' },
};

/** The subscription medal and best award after a nickname; each opens a card explaining it. */
export function NameMedals({ badge, award, owner }: { badge?: string | null; award?: string | null; owner: string }) {
  const known = award ? AWARDS[award] : undefined;
  return (
    <>
      {!!badge && TIERS[badge] && (
        <Pressable hitSlop={8} onPress={() => router.push({ pathname: '/medal', params: { badge, owner } })}>
          <Medal badge={badge} />
        </Pressable>
      )}
      {!!known && (
        <Pressable hitSlop={8} onPress={() => router.push({ pathname: '/medal', params: { award: award!, owner } })}>
          <AwardMedal award={known} />
        </Pressable>
      )}
    </>
  );
}
