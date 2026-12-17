import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useEffect, useState } from 'react';
import { Alert, Linking, Platform, Pressable, StyleSheet, Switch, Text, View } from 'react-native';

import { ArrowIcon } from '@/components/icons';
import { Card, Header, Screen } from '@/components/ui';
import { fmt, t } from '@/i18n/ru';
import { api, PRIVACY_URL, SUPPORT_URL } from '@/lib/api';
import { dailyKey } from '@/lib/engagement';
import { remindersEnabled, setRemindersOn } from '@/lib/reminders';
import { useSession } from '@/lib/session';
import { tour } from '@/lib/tour';
import { colors, spacing, type } from '@/theme';

/** Account and app settings, opened from the gear in the profile. */
export default function Settings() {
  const session = useSession();
  const queryClient = useQueryClient();
  const me = useQuery({ queryKey: ['me'], queryFn: api.me });

  const signOut = async () => {
    await session.signOut();
    queryClient.clear();
  };

  const deleteAccount = () =>
    Alert.alert(t.profile.deleteAccount, t.profile.deleteConfirm, [
      { text: t.common.cancel, style: 'cancel' },
      {
        text: t.common.delete,
        style: 'destructive',
        onPress: async () => {
          try {
            await api.deleteAccount();
            await signOut();
          } catch {
            Alert.alert(t.common.error);
          }
        },
      },
    ]);

  // null until the phone answers whether notifications are allowed.
  const [reminders, setReminders] = useState<boolean | null>(null);
  useEffect(() => {
    remindersEnabled().then(setReminders);
  }, []);
  const toggleReminders = async (on: boolean) => {
    setReminders(on);
    const result = await setRemindersOn(on);
    if (result === 'blocked') {
      setReminders(false);
      Alert.alert(t.settings.reminders, t.settings.remindersBlocked, [
        { text: t.common.cancel, style: 'cancel' },
        { text: t.settings.openSettings, onPress: () => Linking.openSettings() },
      ]);
    }
    // Planning again goes through the day's topic, which knows whether today is already answered.
    queryClient.invalidateQueries({ queryKey: dailyKey });
  };

  const nickname = me.data?.nickname;
  return (
    <Screen>
      <Header title={t.settings.title} />
      <Card style={styles.group}>
        <Row label={nickname ? fmt(t.nickname.profileRow, { name: nickname }) : t.nickname.profileRowEmpty}
          onPress={() => router.push('/nickname')} />
        <Row label={t.avatar.title} onPress={() => router.push('/avatar')} />
        <Row label={t.profile.tutorial} last onPress={() => {
          router.dismissAll();
          router.navigate('/');
          tour.start();
        }} />
      </Card>
      {Platform.OS !== 'web' && (
        <Card style={styles.group}>
          <View style={styles.row}>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={type.body}>{t.settings.reminders}</Text>
              <Text style={[type.small, { color: colors.muted }]}>{t.settings.remindersHint}</Text>
            </View>
            <Switch value={reminders ?? false} disabled={reminders === null} onValueChange={toggleReminders}
              trackColor={{ true: colors.ink }} />
          </View>
        </Card>
      )}
      <Card style={styles.group}>
        <Row label={t.profile.support} onPress={() => WebBrowser.openBrowserAsync(SUPPORT_URL)} />
        <Row label={t.profile.privacy} last onPress={() => WebBrowser.openBrowserAsync(PRIVACY_URL)} />
      </Card>
      <Card style={styles.group}>
        <Row label={t.profile.signOut} onPress={signOut} />
        <Row label={t.profile.deleteAccount} onPress={deleteAccount} danger last />
      </Card>
    </Screen>
  );
}

function Row({ label, onPress, danger, last }: { label: string; onPress: () => void; danger?: boolean; last?: boolean }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.row, !last && styles.divider, pressed && { opacity: 0.6 }]}>
      <Text style={[type.body, { flex: 1 }, danger && { color: colors.danger }]} numberOfLines={1}>{label}</Text>
      <ArrowIcon color={danger ? colors.danger : colors.faint} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  group: { paddingVertical: spacing(0.5) },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing(1), paddingVertical: spacing(2) },
  divider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
});
