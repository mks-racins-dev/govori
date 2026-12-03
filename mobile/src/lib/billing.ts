import { useQuery } from '@tanstack/react-query';
import { Platform } from 'react-native';
import Purchases, { PRODUCT_CATEGORY, PurchasesStoreProduct } from 'react-native-purchases';

import { api, BillingStatus } from './api';

/** Store product ids; the backend (Govori.Core/Billing.cs) gives each its recordings. Keep the two in step. */
export const PLANS = [
  { id: 'govori_ye', recordings: 30, yearly: true },
  { id: 'govori_stand', recordings: 30, popular: true },
  { id: 'govori_prof', recordings: 70 },
  { id: 'govori_start', recordings: 8 },
] as const;
export const PACK = { id: 'govori_pack10', recordings: 10 } as const;

export type PlanId = (typeof PLANS)[number]['id'];

const API_KEY = Platform.select({
  android: process.env.EXPO_PUBLIC_REVENUECAT_ANDROID_KEY,
  ios: process.env.EXPO_PUBLIC_REVENUECAT_IOS_KEY,
});

/** Purchases work only in a native build with a RevenueCat key; the web build and Expo Go show no store. */
/** The store's name for texts, and where the user manages or cancels a subscription. */
export const STORE_NAME = Platform.OS === 'ios' ? 'App Store' : 'Google Play';
export const MANAGE_URL =
  Platform.OS === 'ios' ? 'https://apps.apple.com/account/subscriptions' : 'https://play.google.com/store/account/subscriptions';
/** Apple's standard licence agreement; App Review requires a link to terms of use on the paywall. */
export const TERMS_URL = 'https://www.apple.com/legal/internet-services/itunes/dev/stdeula/';

export const storeAvailable = Platform.OS !== 'web' && !!API_KEY;

let configuredFor: string | null = null;

/** Signs the store in as our user, so the backend finds the purchases under the same id. */
async function ensureStore(userId: string) {
  if (!storeAvailable) throw new Error('store unavailable');
  if (configuredFor === null) {
    Purchases.configure({ apiKey: API_KEY!, appUserID: userId });
  } else if (configuredFor !== userId) {
    await Purchases.logIn(userId);
  }
  configuredFor = userId;
}

export const billingKey = ['billing'] as const;

export function useBilling() {
  return useQuery({ queryKey: billingKey, queryFn: api.billing });
}

/** True when the user can't record: billing is on and nothing is left. */
export function isOutOfRecordings(status: BillingStatus | undefined) {
  return !!status && status.enabled && status.remaining <= 0;
}

/** Store products by our id (for Google subscriptions the part before the colon), with local prices. */
export async function loadProducts(userId: string): Promise<Record<string, PurchasesStoreProduct>> {
  await ensureStore(userId);
  const [subs, packs] = await Promise.all([
    Purchases.getProducts(PLANS.map((p) => p.id), PRODUCT_CATEGORY.SUBSCRIPTION),
    Purchases.getProducts([PACK.id], PRODUCT_CATEGORY.NON_SUBSCRIPTION),
  ]);
  return Object.fromEntries([...subs, ...packs].map((p) => [p.identifier.split(':')[0], p]));
}

/** Buys a product, then has the backend read the purchase. Returns null when the user cancelled. */
export async function buy(userId: string, product: PurchasesStoreProduct): Promise<BillingStatus | null> {
  await ensureStore(userId);
  try {
    await Purchases.purchaseStoreProduct(product);
  } catch (e) {
    if ((e as { userCancelled?: boolean }).userCancelled) return null;
    throw e;
  }
  return api.syncBilling();
}

export async function restore(userId: string): Promise<BillingStatus> {
  await ensureStore(userId);
  await Purchases.restorePurchases();
  return api.syncBilling();
}
