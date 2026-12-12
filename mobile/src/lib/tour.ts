import { createContext, RefObject, useContext, useEffect, useRef, useSyncExternalStore } from 'react';
import { View } from 'react-native';

import { tutorialSeen } from './local-prefs';

/**
 * The guided tour over the real interface. Screens mark elements with useTourTarget(id);
 * the overlay dims everything and lights up the element the current step talks about.
 */

export type Rect = { x: number; y: number; w: number; h: number };
export type TourScroll = { scrollBy: (dy: number) => void };

/** Lets a target inside a scrolling screen be brought into view before it is lit up. */
export const TourScrollContext = createContext<TourScroll | undefined>(undefined);

type Target = { ref: RefObject<View | null>; scroll?: TourScroll };
const targets = new Map<string, Target>();

/** Attach the returned ref (with collapsable={false}) to the element the tour should light up. */
export function useTourTarget(id: string) {
  const ref = useRef<View>(null);
  const scroll = useContext(TourScrollContext);
  useEffect(() => {
    const entry = { ref, scroll };
    targets.set(id, entry);
    return () => {
      if (targets.get(id) === entry) targets.delete(id);
    };
  }, [id, scroll]);
  return ref;
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

function measure(ref: RefObject<View | null>) {
  return new Promise<Rect | null>((resolve) => {
    const node = ref.current;
    if (!node) return resolve(null);
    node.measureInWindow((x, y, w, h) => resolve(w > 0 && h > 0 ? { x, y, w, h } : null));
  });
}

async function find(id: string, screenH: number): Promise<Rect | null> {
  const target = targets.get(id);
  if (!target) return null;
  let rect = await measure(target.ref);
  if (!rect) return null;
  // Keep room for the explanation card: scroll the element to the upper part of the screen.
  if (target.scroll && (rect.y < 80 || rect.y + rect.h > screenH - 300)) {
    target.scroll.scrollBy(rect.y - screenH * 0.18);
    await wait(420);
    rect = (await measure(target.ref)) ?? rect;
  }
  return rect;
}

/** The first of `ids` that is on screen, waiting a little for a freshly opened tab to lay out. */
export async function locate(ids: string[], screenH: number, isCancelled: () => boolean) {
  for (let i = 0; i < 14 && !isCancelled(); i++) {
    const rect = await find(ids[0], screenH);
    if (rect) return rect;
    await wait(70);
  }
  for (const id of ids.slice(1)) {
    if (isCancelled()) return null;
    const rect = await find(id, screenH);
    if (rect) return rect;
  }
  return null;
}

let step: number | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export const tour = {
  start() {
    step = 0;
    emit();
  },
  go(n: number) {
    step = n;
    emit();
  },
  stop() {
    step = null;
    tutorialSeen.set();
    emit();
  },
};

export function useTourStep() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => step,
  );
}

export type ProfileTab = 'overview' | 'awards' | 'subscription';
let profileTab: ProfileTab = 'overview';
const tabListeners = new Set<() => void>();

/** The open tab of the profile; the tour switches it to light up awards or the subscription. */
export function setProfileTab(tab: ProfileTab) {
  profileTab = tab;
  tabListeners.forEach((l) => l());
}

export function useProfileTab() {
  return useSyncExternalStore(
    (l) => {
      tabListeners.add(l);
      return () => tabListeners.delete(l);
    },
    () => profileTab,
  );
}
