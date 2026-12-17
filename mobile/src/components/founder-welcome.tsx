import { File, Paths } from 'expo-file-system';
import * as Haptics from 'expo-haptics';
import { useEffect, useState } from 'react';
import { Modal, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  FadeIn,
  FadeInDown,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';

import { Medal } from '@/components/medal';
import { t } from '@/i18n/ru';
import { useTourStep } from '@/lib/tour';
import { colors, fonts, radius, spacing } from '@/theme';

const GOLD = '#C9971F';
const SEEN = 'founder-welcome-seen';

/** Whether this device has shown the welcome. expo-file-system has no web implementation, hence localStorage. */
const seen = {
  get(): boolean {
    if (Platform.OS === 'web') return globalThis.localStorage?.getItem(SEEN) === '1';
    return new File(Paths.document, SEEN).exists;
  },
  set() {
    if (Platform.OS === 'web') globalThis.localStorage?.setItem(SEEN, '1');
    else new File(Paths.document, SEEN).write('1');
  },
};

/** Rays behind the medal: a ring of thin wedges. */
function Rays() {
  const wedges = Array.from({ length: 18 }, (_, i) => {
    const a = (i * 20 * Math.PI) / 180;
    const b = a + (8 * Math.PI) / 180;
    return `M150 150 L${150 + 150 * Math.cos(a)} ${150 + 150 * Math.sin(a)} L${150 + 150 * Math.cos(b)} ${150 + 150 * Math.sin(b)} Z`;
  }).join(' ');
  return (
    <Svg width={300} height={300} viewBox="0 0 300 300">
      <Path d={wedges} fill={GOLD} opacity={0.22} />
    </Svg>
  );
}

const SPARKS = [
  { top: 40, left: 30, size: 6, delay: 0 },
  { top: 10, left: 220, size: 6, delay: 400 },
  { top: 230, left: 10, size: 4, delay: 800 },
  { top: 200, left: 260, size: 6, delay: 200 },
  { top: 120, left: 280, size: 4, delay: 600 },
];

function Spark({ top, left, size, delay }: (typeof SPARKS)[number]) {
  const o = useSharedValue(0);
  useEffect(() => {
    o.value = withDelay(delay, withRepeat(withSequence(withTiming(1, { duration: 700 }), withTiming(0.15, { duration: 900 })), -1));
  }, [o, delay]);
  const style = useAnimatedStyle(() => ({ opacity: o.value, transform: [{ scale: 0.6 + o.value * 0.6 }] }));
  return <Animated.View style={[styles.spark, { top, left, width: size, height: size, borderRadius: size / 2 }, style]} />;
}

/**
 * Shown once to founders after the move to subscriptions: their medal pops in over turning rays,
 * then the text that they keep Pro for good.
 */
export function FounderWelcome({ plan }: { plan: string | null | undefined }) {
  const [dismissed, setDismissed] = useState(seen.get);
  // Waits for the tour to end, so the two never cover each other.
  const touring = useTourStep() !== null;
  const open = plan === 'founder' && !dismissed && !touring;
  const scale = useSharedValue(0);
  const spin = useSharedValue(0);

  useEffect(() => {
    if (!open) return;
    scale.value = withDelay(250, withSpring(1, { damping: 9, stiffness: 120 }));
    spin.value = withRepeat(withTiming(360, { duration: 24000, easing: Easing.linear }), -1);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
  }, [open, scale, spin]);

  const medal = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  const rays = useAnimatedStyle(() => ({ opacity: scale.value, transform: [{ rotate: `${spin.value}deg` }] }));

  const close = () => {
    seen.set();
    setDismissed(true);
  };

  if (!open) return null;
  return (
    <Modal visible transparent animationType="fade" onRequestClose={close} statusBarTranslucent>
      <View style={styles.screen}>
        <View style={styles.stage}>
          <Animated.View style={[StyleSheet.absoluteFill, styles.center, rays]}>
            <Rays />
          </Animated.View>
          {SPARKS.map((s, i) => (
            <Spark key={i} {...s} />
          ))}
          <Animated.View style={medal}>
            <Medal badge="founder" size={150} />
          </Animated.View>
        </View>

        <Animated.Text entering={FadeInDown.delay(700).duration(500)} style={styles.title}>
          {t.founderWelcome.title}
        </Animated.Text>
        <Animated.Text entering={FadeInDown.delay(900).duration(500)} style={styles.text}>
          {t.founderWelcome.text}
        </Animated.Text>
        <Animated.View entering={FadeInDown.delay(1100).duration(500)} style={styles.perk}>
          <Medal badge="founder" size={28} />
          <View style={{ flex: 1 }}>
            <Text style={styles.perkTitle}>{t.founderWelcome.perk}</Text>
            <Text style={styles.perkNote}>{t.founderWelcome.perkNote}</Text>
          </View>
        </Animated.View>

        <Animated.View entering={FadeIn.delay(1500)} style={styles.footer}>
          <Pressable onPress={close} style={({ pressed }) => [styles.button, pressed && { opacity: 0.85 }]} accessibilityRole="button">
            <Text style={styles.buttonText}>{t.founderWelcome.ok}</Text>
          </Pressable>
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: '#0B0B0B',
    alignItems: 'center',
    paddingHorizontal: spacing(3.5),
    paddingTop: spacing(8),
    paddingBottom: spacing(5),
  },
  stage: { width: 300, height: 300, alignItems: 'center', justifyContent: 'center' },
  center: { alignItems: 'center', justifyContent: 'center' },
  spark: { position: 'absolute', backgroundColor: '#FFE28A' },
  title: { fontFamily: fonts.bold, fontSize: 28, letterSpacing: -0.8, color: colors.white, marginTop: spacing(2), textAlign: 'center' },
  text: { fontFamily: fonts.regular, fontSize: 15, lineHeight: 22, color: '#CFCFCF', textAlign: 'center', marginTop: spacing(1.5) },
  perk: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing(1.25),
    marginTop: spacing(3),
    borderWidth: 1,
    borderColor: GOLD,
    borderRadius: 14,
    paddingHorizontal: spacing(2),
    paddingVertical: spacing(1.5),
    alignSelf: 'stretch',
  },
  perkTitle: { fontFamily: fonts.semibold, fontSize: 14, color: colors.white },
  perkNote: { fontFamily: fonts.regular, fontSize: 13, color: '#AAAAAA' },
  footer: { marginTop: 'auto', alignSelf: 'stretch' },
  button: { height: 54, borderRadius: radius.pill, backgroundColor: GOLD, alignItems: 'center', justifyContent: 'center' },
  buttonText: { fontFamily: fonts.semibold, fontSize: 16, color: colors.ink },
});
