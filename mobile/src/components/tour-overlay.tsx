import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated, { Easing, FadeIn, FadeInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';

import { fmt, t } from '@/i18n/ru';
import { locate, ProfileTab, Rect, setProfileTab, tour, useTourStep } from '@/lib/tour';
import { colors, fonts, radius, spacing } from '@/theme';

type Tab = '/' | '/path' | '/history' | '/profile';
type Step = { key: keyof typeof t.tour.steps; tab: Tab; targets: string[]; round?: boolean; radius?: number; profileTab?: ProfileTab };

/** In the order the tour tells about them. The first target found on screen is lit up. */
const STEPS: Step[] = [
  { key: 'plus', tab: '/', targets: ['plus'], round: true },
  { key: 'daily', tab: '/', targets: ['daily'] },
  { key: 'rating', tab: '/', targets: ['daily-foot', 'daily'], radius: 30 },
  { key: 'path', tab: '/path', targets: ['path-chapter', 'tab-path'] },
  { key: 'history', tab: '/history', targets: ['tab-history'], radius: 18 },
  { key: 'profile', tab: '/profile', targets: ['profile-header', 'tab-profile'], profileTab: 'overview' },
  { key: 'subscription', tab: '/profile', targets: ['subscription', 'profile-tabs', 'profile-header'], profileTab: 'subscription' },
  { key: 'awards', tab: '/profile', targets: ['awards', 'profile-tabs'], profileTab: 'awards' },
];

const DIM = 'rgba(8, 8, 10, 0.74)';
const GAP = 14;
const CARD_X = spacing(2.5);

/** The whole screen with a rounded rectangle cut out of it (even-odd fill). */
function dimPath(W: number, H: number, hole: (Rect & { r: number }) | null) {
  const outer = `M0 0H${W}V${H}H0Z`;
  if (!hole) return outer;
  const { x, y, w, h } = hole;
  const r = Math.min(hole.r, w / 2, h / 2);
  return `${outer} M${x + r} ${y}H${x + w - r}A${r} ${r} 0 0 1 ${x + w} ${y + r}V${y + h - r}A${r} ${r} 0 0 1 ${x + w - r} ${y + h}`
    + `H${x + r}A${r} ${r} 0 0 1 ${x} ${y + h - r}V${y + r}A${r} ${r} 0 0 1 ${x + r} ${y}Z`;
}

export function TourOverlay() {
  const step = useTourStep();
  const { width: W, height: H } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [hole, setHole] = useState<(Rect & { r: number; step: number }) | null>(null);

  useEffect(() => {
    if (step === null) return;
    const s = STEPS[step];
    let cancelled = false;
    router.navigate(s.tab);
    if (s.profileTab) setProfileTab(s.profileTab);
    (async () => {
      await new Promise((res) => setTimeout(res, 140));
      const found = await locate(s.targets, H, () => cancelled);
      if (cancelled) return;
      const pad = s.round ? 6 : 5;
      const next = found
        ? {
            x: found.x - pad, y: found.y - pad, w: found.w + pad * 2, h: found.h + pad * 2,
            r: s.round ? (found.h + pad * 2) / 2 : s.radius ?? radius.card + pad,
          }
        : { x: W / 2, y: H * 0.4, w: 0, h: 0, r: 0 };
      setHole({ ...next, step });
    })();
    return () => {
      cancelled = true;
    };
  }, [step, W, H]);

  if (step === null) return null;
  const s = STEPS[step];
  const text = t.tour.steps[s.key];
  const last = step === STEPS.length - 1;
  // Only the hole found for this step: until then the card waits, so it never points at the previous element.
  const lit = hole?.step === step ? hole : null;

  const go = (n: number) => {
    Haptics.selectionAsync();
    if (n >= STEPS.length) finish();
    else tour.go(n);
  };
  const finish = () => {
    tour.stop();
    setProfileTab('overview');
    router.navigate('/');
  };

  // The card goes to the side of the hole with more room; the arrow points at the hole's centre.
  let card: { top?: number; bottom?: number } = { bottom: insets.bottom + spacing(12) };
  let arrowUp = true;
  let arrowLeft = W / 2 - CARD_X - 8;
  if (lit && lit.w > 0) {
    const below = H - (lit.y + lit.h);
    arrowUp = below >= lit.y;
    card = arrowUp ? { top: lit.y + lit.h + GAP } : { bottom: H - lit.y + GAP };
    arrowLeft = Math.min(Math.max(lit.x + lit.w / 2 - CARD_X - 8, 22), W - CARD_X * 2 - 38);
  }

  return (
    <Animated.View entering={FadeIn.duration(280)} style={StyleSheet.absoluteFill} onStartShouldSetResponder={() => true}>
      {/* One still shape with a rounded cut-out: nothing behind the card moves or blinks. */}
      <Svg pointerEvents="none" width={W} height={H} style={StyleSheet.absoluteFill}>
        <Path d={dimPath(W, H, lit && lit.w > 0 ? lit : null)} fill={DIM} fillRule="evenodd" />
      </Svg>
      {lit && lit.w > 0 && (
        <View pointerEvents="none" style={[styles.ring,
          { left: lit.x - 3, top: lit.y - 3, width: lit.w + 6, height: lit.h + 6, borderRadius: lit.r + 3 }]} />
      )}

      {lit && (
        <Animated.View
          key={step}
          entering={FadeInDown.duration(340).delay(120).easing(Easing.bezier(0.22, 1, 0.36, 1))}
          style={[styles.card, card]}>
          {lit.w > 0 && <View style={[styles.arrow, arrowUp ? { top: -7 } : { bottom: -7 }, { left: arrowLeft }]} />}

          <View style={styles.head}>
            <View style={styles.progress}>
              {STEPS.map((_, i) => (
                <View key={i} style={[styles.seg, i <= step && styles.segOn]} />
              ))}
            </View>
            {!last && (
              <Pressable onPress={finish} hitSlop={10}>
                <Text style={styles.skip}>{t.tour.skip}</Text>
              </Pressable>
            )}
          </View>

          <Text style={styles.count}>{fmt(t.tour.counter, { n: step + 1, total: STEPS.length })}</Text>
          <Text style={styles.title}>{text.title}</Text>
          <Text style={styles.text}>{text.text}</Text>

          <View style={styles.actions}>
            {step > 0 ? (
              <Pressable onPress={() => go(step - 1)} hitSlop={8} style={({ pressed }) => [styles.back, pressed && { opacity: 0.6 }]}>
                <Text style={styles.backText}>{t.tour.back}</Text>
              </Pressable>
            ) : (
              <View />
            )}
            <Pressable
              onPress={() => go(step + 1)}
              style={({ pressed }) => [styles.next, pressed && { transform: [{ scale: 0.96 }] }]}
              accessibilityRole="button">
              <Text style={styles.nextText}>{last ? t.tour.done : t.tour.next}</Text>
            </Pressable>
          </View>
        </Animated.View>
      )}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  ring: { position: 'absolute', borderWidth: 2, borderColor: 'rgba(255,255,255,0.6)' },
  card: {
    position: 'absolute',
    left: CARD_X,
    right: CARD_X,
    backgroundColor: colors.white,
    borderRadius: 24,
    padding: spacing(2.5),
    paddingTop: spacing(2),
    gap: spacing(0.75),
    shadowColor: '#000',
    shadowOpacity: 0.28,
    shadowRadius: 30,
    shadowOffset: { width: 0, height: 14 },
    elevation: 12,
  },
  arrow: { position: 'absolute', width: 16, height: 16, borderRadius: 3, backgroundColor: colors.white, transform: [{ rotate: '45deg' }] },
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing(2), marginBottom: spacing(1) },
  progress: { flex: 1, flexDirection: 'row', gap: 4 },
  seg: { flex: 1, height: 3, borderRadius: 2, backgroundColor: colors.fill },
  segOn: { backgroundColor: colors.ink },
  skip: { fontFamily: fonts.medium, fontSize: 13, color: colors.muted },
  count: { fontFamily: fonts.semibold, fontSize: 11, letterSpacing: 1.2, textTransform: 'uppercase', color: colors.faint },
  title: { fontFamily: fonts.bold, fontSize: 22, lineHeight: 27, letterSpacing: -0.6, color: colors.ink },
  text: { fontFamily: fonts.regular, fontSize: 15, lineHeight: 22, color: colors.muted },
  actions: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: spacing(1.25) },
  back: { paddingVertical: spacing(1), paddingRight: spacing(1) },
  backText: { fontFamily: fonts.semibold, fontSize: 15, color: colors.ink },
  next: { height: 46, paddingHorizontal: spacing(3), borderRadius: 23, backgroundColor: colors.ink, alignItems: 'center', justifyContent: 'center' },
  nextText: { fontFamily: fonts.semibold, fontSize: 15, color: colors.white },
});
