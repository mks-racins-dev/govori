import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import type { PurchasesStoreProduct } from 'react-native-purchases';

import { Button, Header, Muted, Screen } from '@/components/ui';
import { fmt, t } from '@/i18n/ru';
import { formatDate } from '@/lib/format';
import * as WebBrowser from 'expo-web-browser';
import { PRIVACY_URL } from '@/lib/api';
import { billingKey, buy, loadProducts, PACK, PLANS, PlanId, restore, STORE_NAME, storeAvailable, TERMS_URL, useBilling } from '@/lib/billing';
import { colors, fonts, radius, spacing, type } from '@/theme';

/**
 * Subscription plans and the recordings pack. `reason` says why it opened: the free recording is used up
 * ("free") or the month's quota is ("limit"); without one the user opened it from the profile.
 */
export default function Paywall() {
  const { reason } = useLocalSearchParams<{ reason?: 'free' | 'limit' }>();
  const queryClient = useQueryClient();
  const billing = useBilling();
  const userId = billing.data?.userId;
  const [selected, setSelected] = useState<PlanId>('govori_ye');
  const [busy, setBusy] = useState<string | null>(null);

  const products = useQuery({
    queryKey: ['store-products', userId],
    queryFn: () => loadProducts(userId!),
    enabled: storeAvailable && !!userId,
    staleTime: 10 * 60_000,
  });

  const done = async (status: Awaited<ReturnType<typeof buy>>) => {
    if (!status) return; // cancelled
    queryClient.setQueryData(billingKey, status);
    if (status.remaining > 0) router.back();
  };

  const purchase = async (product: PurchasesStoreProduct, key: string) => {
    if (!userId) return;
    setBusy(key);
    try {
      await done(await buy(userId, product));
    } catch {
      Alert.alert(t.billing.purchaseFailed);
    } finally {
      setBusy(null);
    }
  };

  const restorePurchases = async () => {
    if (!userId) return;
    setBusy('restore');
    try {
      const status = await restore(userId);
      queryClient.setQueryData(billingKey, status);
      Alert.alert(status.plan || status.extraRecordings > 0 ? t.billing.restored : t.billing.nothingRestored);
      if (status.remaining > 0) router.back();
    } catch {
      Alert.alert(t.common.error);
    } finally {
      setBusy(null);
    }
  };

  const status = billing.data;
  const title = reason === 'free' ? t.billing.freeUsedTitle : reason === 'limit' ? t.billing.limitTitle : t.billing.title;
  const p = products.data;
  const chosen = p?.[selected];
  const trial = !!chosen && (!!chosen.defaultOption?.freePhase || chosen.introPrice?.price === 0);

  return (
    <Screen
      footer={
        storeAvailable && (
          <View style={styles.footer}>
            <Button
              label={trial ? t.billing.trialCta : t.billing.subscribe}
              onPress={() => chosen && purchase(chosen, selected)}
              loading={busy === selected}
              disabled={!chosen || (!!busy && busy !== selected) || status?.plan === selected}
            />
            <Muted style={styles.terms}>{fmt(t.billing.terms, { store: STORE_NAME })}</Muted>
            <View style={styles.links}>
              <Pressable onPress={() => WebBrowser.openBrowserAsync(TERMS_URL)} hitSlop={8}>
                <Text style={styles.smallLink}>{t.billing.termsOfUse}</Text>
              </Pressable>
              <Pressable onPress={() => WebBrowser.openBrowserAsync(PRIVACY_URL)} hitSlop={8}>
                <Text style={styles.smallLink}>{t.billing.privacy}</Text>
              </Pressable>
            </View>
            <Pressable onPress={restorePurchases} disabled={!!busy} hitSlop={8}>
              <Text style={styles.link}>{busy === 'restore' ? '…' : t.billing.restore}</Text>
            </Pressable>
          </View>
        )
      }>
      <Header />
      <Text style={type.title}>{title}</Text>
      {reason === 'limit' && status ? (
        <Text style={type.body}>{fmt(t.billing.limitText, { date: formatDate(status.resetsAt) })}</Text>
      ) : reason === 'free' ? (
        <Text style={type.body}>{t.billing.freeUsedText}</Text>
      ) : null}

      <View style={{ gap: spacing(0.75) }}>
        {t.billing.perks.map((perk) => (
          <Text key={perk} style={[type.body, { color: '#3A3A3C' }]}>
            ✓ {perk}
          </Text>
        ))}
      </View>

      {!storeAvailable ? (
        <Muted>{t.billing.unavailable}</Muted>
      ) : products.isPending ? (
        <ActivityIndicator color={colors.muted} style={{ marginVertical: spacing(4) }} />
      ) : products.isError ? (
        <View style={{ gap: spacing(1.5) }}>
          <Muted>{t.billing.loadFailed}</Muted>
          <Button label={t.common.retry} variant="outline" onPress={() => products.refetch()} />
        </View>
      ) : (
        <View style={{ gap: spacing(1.75), marginTop: spacing(1) }}>
          {PLANS.map((plan) => {
            const product = p?.[plan.id];
            if (!product) return null;
            const active = selected === plan.id;
            const badge = 'yearly' in plan ? t.billing.yearBadge : 'popular' in plan ? t.billing.popular : null;
            return (
              <Pressable
                key={plan.id}
                accessibilityRole="radio"
                accessibilityState={{ selected: active }}
                onPress={() => setSelected(plan.id)}
                style={[styles.plan, active && styles.planActive]}>
                {badge && (
                  <View style={[styles.badge, 'yearly' in plan && { backgroundColor: colors.chart }]}>
                    <Text style={styles.badgeText}>{badge}</Text>
                  </View>
                )}
                <View style={styles.planRow}>
                  <Text style={styles.planName}>{t.billing.plans[plan.id]}</Text>
                  <Text style={styles.planName}>
                    {product.priceString}
                    {` ${'yearly' in plan ? t.billing.year : t.billing.month}`}
                  </Text>
                </View>
                <View style={styles.planRow}>
                  <Text style={type.small}>{fmt(t.billing.perMonth, { n: plan.recordings })}</Text>
                  {'yearly' in plan && !!product.pricePerMonthString && (
                    <Text style={type.small}>{fmt(t.billing.yearPerMonth, { price: product.pricePerMonthString })}</Text>
                  )}
                </View>
              </Pressable>
            );
          })}

          {/* Packs top up an existing plan; without one, a subscription is the better offer. */}
          {status?.plan && p?.[PACK.id] && (
            <View style={styles.pack}>
              <View style={{ flex: 1 }}>
                <Text style={styles.planName}>{fmt(t.billing.pack, { n: PACK.recordings })}</Text>
                <Text style={type.small}>{t.billing.packHint}</Text>
              </View>
              <Button
                small
                variant="outline"
                label={p[PACK.id].priceString}
                loading={busy === PACK.id}
                disabled={!!busy && busy !== PACK.id}
                onPress={() => purchase(p[PACK.id], PACK.id)}
              />
            </View>
          )}
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  footer: { paddingHorizontal: spacing(2.5), paddingTop: spacing(1.5), paddingBottom: spacing(4), gap: spacing(1.25) },
  terms: { textAlign: 'center', fontSize: 12, lineHeight: 17 },
  link: { textAlign: 'center', fontFamily: fonts.medium, fontSize: 14, color: colors.ink, textDecorationLine: 'underline' },
  links: { flexDirection: 'row', justifyContent: 'center', gap: spacing(2.5) },
  smallLink: { fontFamily: fonts.regular, fontSize: 12, color: colors.ink, textDecorationLine: 'underline' },
  plan: {
    backgroundColor: colors.card,
    borderRadius: radius.tile,
    borderWidth: 1,
    borderColor: colors.line,
    paddingHorizontal: spacing(2.25),
    paddingVertical: spacing(2),
    gap: 4,
  },
  planActive: { borderWidth: 2, borderColor: colors.ink },
  planRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: spacing(1) },
  planName: { fontFamily: fonts.semibold, fontSize: 17, color: colors.ink },
  badge: {
    position: 'absolute',
    top: -11,
    left: spacing(2),
    backgroundColor: colors.ink,
    borderRadius: radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  badgeText: { fontFamily: fonts.semibold, fontSize: 11, letterSpacing: 0.8, color: colors.white, textTransform: 'uppercase' },
  pack: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing(1.5),
    backgroundColor: colors.card,
    borderRadius: radius.tile,
    padding: spacing(2),
  },
});
