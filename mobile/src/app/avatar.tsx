import { useQuery } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { AvatarArt, PEOPLE } from '@/components/avatar-art';
import { Header, Screen } from '@/components/ui';
import { t } from '@/i18n/ru';
import { api } from '@/lib/api';
import { setAvatar, useAvatar } from '@/lib/local-prefs';
import { colors, fonts, spacing } from '@/theme';

const CELL = 48;

/** Picks the user's avatar: one of the illustrated people. Saved with «Готово». */
export default function AvatarScreen() {
  const saved = useAvatar();
  const me = useQuery({ queryKey: ['me'], queryFn: api.me });
  const name = me.data?.nickname ?? '';
  const known = saved?.startsWith('h:') ? saved : null;
  const [value, setValue] = useState<string | null>(known);

  const pick = (v: string | null) => {
    Haptics.selectionAsync();
    setValue(v);
  };
  const done = () => {
    setAvatar(value);
    router.back();
  };

  return (
    <Screen
      footer={
        <View style={styles.footer}>
          <Pressable onPress={done} style={({ pressed }) => [styles.done, pressed && { opacity: 0.85 }]} accessibilityRole="button">
            <Text style={styles.doneText}>{t.avatar.done}</Text>
          </Pressable>
        </View>
      }>
      <Header title={t.avatar.title} />

      <View style={styles.preview}>
        <View style={styles.previewRing}>
          <AvatarArt value={value} size={112} />
        </View>
        <Text style={styles.name} numberOfLines={1}>{name || t.profileHeader.noNickname}</Text>
      </View>

      <Section title={t.avatar.pick}>
        {PEOPLE.map((p) => {
          const v = `h:${p.id}`;
          return <Cell key={v} selected={value === v} onPress={() => pick(v)} label={p.id}>
            <AvatarArt value={v} size={CELL} />
          </Cell>;
        })}
      </Section>

      <Pressable onPress={() => pick(null)} hitSlop={8} style={styles.reset}>
        <Text style={[styles.resetText, value === null && { color: colors.muted }]}>{t.avatar.reset}</Text>
      </Pressable>
    </Screen>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>{title}</Text>
      <View style={styles.grid}>{children}</View>
    </View>
  );
}

function Cell({ selected, onPress, label, children }: { selected: boolean; onPress: () => void; label: string; children: React.ReactNode }) {
  return (
    <View style={styles.slot}>
      <Pressable onPress={onPress} accessibilityRole="radio" accessibilityState={{ selected }} accessibilityLabel={label}
        style={({ pressed }) => [styles.cell, selected && styles.cellOn, pressed && { transform: [{ scale: 0.94 }] }]}>
        {children}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  preview: { alignItems: 'center', gap: spacing(1.5), marginVertical: spacing(1) },
  previewRing: { padding: 5, borderRadius: 64, backgroundColor: colors.card, shadowColor: '#000', shadowOpacity: 0.08, shadowRadius: 16, shadowOffset: { width: 0, height: 8 }, elevation: 3 },
  name: { fontFamily: fonts.bold, fontSize: 20, letterSpacing: -0.4, color: colors.ink },
  section: { backgroundColor: colors.card, borderRadius: 24, padding: 18, gap: 14 },
  sectionTitle: { fontFamily: fonts.semibold, fontSize: 12, letterSpacing: 1.2, textTransform: 'uppercase', color: '#6E6E76' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 12, marginHorizontal: -4 },
  slot: { width: '20%', alignItems: 'center' },
  cell: { width: CELL + 8, height: CELL + 8, borderRadius: (CELL + 8) / 2, padding: 2, borderWidth: 2, borderColor: 'transparent', alignItems: 'center', justifyContent: 'center' },
  cellOn: { borderColor: colors.ink },
  reset: { alignSelf: 'center', paddingVertical: spacing(1) },
  resetText: { fontFamily: fonts.medium, fontSize: 14, color: colors.ink },
  footer: { paddingHorizontal: spacing(2.5), paddingTop: spacing(1), paddingBottom: spacing(4), backgroundColor: colors.bg },
  done: { height: 52, borderRadius: 26, backgroundColor: colors.ink, alignItems: 'center', justifyContent: 'center' },
  doneText: { fontFamily: fonts.semibold, fontSize: 15, color: colors.white },
});
