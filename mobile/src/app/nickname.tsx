import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, Pressable, StyleSheet, Switch, Text, TextInput, View } from 'react-native';

import { Button, Card, Header, Screen } from '@/components/ui';
import { fmt, t } from '@/i18n/ru';
import { api, ApiError, NicknameCheck } from '@/lib/api';
import { colors, fonts, radius, spacing, type } from '@/theme';

/** Picks the public nickname for the daily leaderboard and leagues, and whether to appear there at all. */
export default function NicknameScreen() {
  const queryClient = useQueryClient();
  const me = useQuery({ queryKey: ['me'], queryFn: api.me });
  const [value, setValue] = useState<string | null>(null);
  const [show, setShow] = useState<boolean | null>(null);
  const [check, setCheck] = useState<NicknameCheck | null>(null);
  const [saving, setSaving] = useState(false);

  const nickname = value ?? me.data?.nickname ?? '';
  const showInRankings = show ?? me.data?.showInRankings ?? true;
  // Picked once per visit; the number keeps suggestions from all being taken.
  const [suggestions] = useState(() =>
    t.nickname.suggestions.map((s) => fmt(s, { n: Math.floor(10 + Math.random() * 90) })).slice(0, 3),
  );

  // Availability is checked a moment after typing stops.
  useEffect(() => {
    const trimmed = nickname.trim();
    if (!trimmed || trimmed === me.data?.nickname) return;
    let live = true;
    const id = setTimeout(() => {
      api.checkNickname(trimmed).then((c) => live && setCheck(c)).catch(() => {});
    }, 400);
    return () => {
      live = false;
      clearTimeout(id);
    };
  }, [nickname, me.data?.nickname]);

  const unchanged = nickname.trim() === me.data?.nickname;
  const status = unchanged ? null : check;
  const statusText =
    status?.problem === 'taken' ? t.nickname.taken
    : status?.problem === 'format' ? t.nickname.format
    : status?.problem === 'banned' ? t.nickname.banned
    : status?.available ? t.nickname.available
    : null;

  const save = async () => {
    setSaving(true);
    try {
      await api.setNickname(nickname.trim(), showInRankings);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['me'] }),
        queryClient.invalidateQueries({ queryKey: ['daily'] }),
        queryClient.invalidateQueries({ queryKey: ['league'] }),
      ]);
      router.back();
    } catch (e) {
      const problem = e instanceof ApiError && e.status === 409 ? t.nickname.taken
        : e instanceof ApiError && e.status === 400 ? t.nickname.format
        : t.common.error;
      Alert.alert(problem);
    } finally {
      setSaving(false);
    }
  };

  const valid = nickname.trim().length >= 3 && (unchanged || status?.available !== false);

  return (
    <Screen
      footer={
        <View style={styles.footer}>
          <Button label={t.nickname.save} onPress={save} loading={saving} disabled={!valid} />
        </View>
      }>
      <Header />
      <View style={[styles.avatar]}>
        <Text style={styles.avatarText}>{(nickname.trim()[0] ?? '?').toUpperCase()}</Text>
      </View>
      <Text style={[type.title, { textAlign: 'center' }]}>{t.nickname.title}</Text>
      <Text style={[type.body, { textAlign: 'center', color: '#3A3A3C' }]}>{t.nickname.text}</Text>

      <View style={{ gap: spacing(1) }}>
        <Text style={type.label}>{t.nickname.label}</Text>
        <TextInput
          value={nickname}
          onChangeText={(v) => {
            setValue(v);
            setCheck(null);
          }}
          placeholder={t.nickname.placeholder}
          placeholderTextColor={colors.muted}
          autoCapitalize="none"
          autoCorrect={false}
          maxLength={14}
          accessibilityLabel={t.nickname.label}
          style={styles.input}
        />
        {!!statusText && (
          <Text style={[type.small, { color: status?.available ? colors.success : colors.danger }]}>{statusText}</Text>
        )}
      </View>

      <View style={styles.chips}>
        {suggestions.map((s) => (
          <Pressable key={s} onPress={() => setValue(s)} style={styles.chip} accessibilityRole="button">
            <Text style={styles.chipText}>{s}</Text>
          </Pressable>
        ))}
      </View>

      <Card style={styles.switchRow}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={type.body}>{t.nickname.rankings}</Text>
          <Text style={type.small}>{t.nickname.rankingsHint}</Text>
        </View>
        <Switch value={showInRankings} onValueChange={setShow} accessibilityLabel={t.nickname.rankings} />
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  footer: { padding: spacing(2.5), paddingBottom: spacing(5) },
  avatar: {
    width: 88,
    height: 88,
    borderRadius: 44,
    backgroundColor: colors.chart,
    alignSelf: 'center',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { fontFamily: fonts.bold, fontSize: 36, color: colors.white },
  input: {
    height: 52,
    borderRadius: radius.input,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.card,
    paddingHorizontal: spacing(2),
    fontFamily: fonts.medium,
    fontSize: 17,
    color: colors.ink,
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing(1) },
  chip: {
    height: 36,
    paddingHorizontal: spacing(1.75),
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.card,
    justifyContent: 'center',
  },
  chipText: { fontFamily: fonts.medium, fontSize: 14, color: colors.ink },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: spacing(1.5) },
});
