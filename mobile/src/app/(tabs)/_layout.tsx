import * as Haptics from 'expo-haptics';
import { router, Tabs } from 'expo-router';
import { ComponentProps, useEffect } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { HomeIcon, JourneyIcon, PathIcon, PlusIcon, UserIcon } from '@/components/icons';
import { t } from '@/i18n/ru';
import { TourOverlay } from '@/components/tour-overlay';
import { tutorialSeen } from '@/lib/local-prefs';
import { tour, useTourTarget } from '@/lib/tour';
import { colors, fonts, spacing } from '@/theme';

type BottomTabBarProps = Parameters<NonNullable<ComponentProps<typeof Tabs>['tabBar']>>[0];

const TABS = {
  index: { label: t.tabs.today, Icon: HomeIcon },
  path: { label: t.tabs.path, Icon: PathIcon },
  history: { label: t.tabs.history, Icon: JourneyIcon },
  profile: { label: t.tabs.profile, Icon: UserIcon },
} as const;

export default function TabsLayout() {
  // First launch: a short walkthrough of the app.
  useEffect(() => {
    if (tutorialSeen.get()) return;
    const id = setTimeout(() => tour.start(), 700);
    return () => clearTimeout(id);
  }, []);

  return (
    <View style={{ flex: 1 }}>
    <Tabs screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: colors.bg } }} tabBar={(p) => <TabBar {...p} />}>
      <Tabs.Screen name="index" />
      <Tabs.Screen name="path" />
      <Tabs.Screen name="history" />
      <Tabs.Screen name="profile" />
    </Tabs>
    <TourOverlay />
    </View>
  );
}

function TabItem({ name, focused, onPress }: { name: keyof typeof TABS; focused: boolean; onPress: () => void }) {
  const ref = useTourTarget(`tab-${name}`);
  const { label, Icon } = TABS[name];
  const color = focused ? colors.ink : colors.muted;
  return (
    <Pressable style={styles.item} onPress={onPress}>
      <View ref={ref} collapsable={false} style={styles.itemInner}>
        <Icon color={color} />
        <Text style={[styles.label, { color, fontFamily: focused ? fonts.semibold : fonts.regular }]}>{label}</Text>
      </View>
    </Pressable>
  );
}

function PlusButton() {
  const ref = useTourTarget('plus');
  return (
    <View style={styles.center}>
      <View ref={ref} collapsable={false} style={{ borderRadius: 28 }}>
        <Pressable
          style={({ pressed }) => [styles.plus, { transform: [{ scale: pressed ? 0.92 : 1 }] }]}
          onPress={() => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
            router.push('/topic');
          }}>
          <PlusIcon size={26} />
        </Pressable>
      </View>
    </View>
  );
}

function TabBar({ state, navigation }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();

  const item = (index: number) => {
    const route = state.routes[index];
    return (
      <TabItem key={route.key} name={route.name as keyof typeof TABS} focused={state.index === index}
        onPress={() => navigation.navigate(route.name)} />
    );
  };

  return (
    <View style={[styles.bar, { paddingBottom: Math.max(insets.bottom, spacing(1.5)) }]}>
      {item(0)}
      {item(1)}
      <PlusButton />
      {item(2)}
      {item(3)}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.bg,
    paddingTop: spacing(1),
    paddingHorizontal: spacing(1),
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.line,
  },
  item: { flex: 1, alignItems: 'center' },
  itemInner: { alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingVertical: 2 },
  center: { width: 72, alignItems: 'center' },
  label: { fontSize: 11 },
  plus: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: colors.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
