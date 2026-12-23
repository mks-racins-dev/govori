import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import { t } from '@/i18n/ru';

import { remindersOff } from './local-prefs';

/**
 * Local reminders to answer the day's topic: Monday, Wednesday and Friday at 16:00 or 19:00.
 * The phone schedules them itself. They are planned a few weeks ahead and planned again whenever
 * the day's topic is loaded, so a day whose topic is already answered gets no reminder.
 */

const DAYS = [1, 3, 5]; // Monday, Wednesday, Friday
const HOURS = [16, 19];
const WEEKS = 4;
const DAY = 86_400_000;

/** A whole number for a calendar day, the same wherever in the day it is taken. */
const dayNumber = (d: Date) => Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY);

/** A stable pseudo-random non-negative number for a day, so planning again keeps the same hour. */
function hash(n: number) {
  let x = (n * 2654435761) >>> 0;
  x ^= x >>> 16;
  return x >>> 0; // ^= leaves a signed number; a negative one would index outside the arrays
}

/** The order the texts take: shuffled once, so no text comes back until all have been shown. */
const ORDER = (() => {
  const idx = t.reminders.map((_, i) => i);
  for (let i = idx.length - 1; i > 0; i--) {
    const j = hash(i + 7) % (i + 1);
    [idx[i], idx[j]] = [idx[j], idx[i]];
  }
  return idx;
})();

/** Reminder days from today on, with the hour and text for each. */
function plan(now: Date, skipToday: boolean) {
  const out: { date: Date; text: (typeof t.reminders)[number] }[] = [];
  for (let k = 0; k < WEEKS * 7; k++) {
    const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + k);
    if (!DAYS.includes(day.getDay())) continue;
    if (k === 0 && skipToday) continue;
    const n = dayNumber(day);
    day.setHours(HOURS[hash(n) % HOURS.length], 0, 0, 0);
    if (day <= now) continue;
    // Reminder days are counted from a fixed start, so each one has its own place in the order.
    const seq = Math.floor(n / 7) * DAYS.length + DAYS.indexOf(day.getDay());
    out.push({ date: day, text: t.reminders[ORDER[seq % ORDER.length]] });
  }
  return out;
}

Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }),
});

/** Asks for permission once, after the first finished recording, when the point of reminders is clear. */
export async function askForReminders() {
  if (Platform.OS === 'web') return;
  const { status, canAskAgain } = await Notifications.getPermissionsAsync();
  if (status === 'granted' || !canAskAgain) return;
  await Notifications.requestPermissionsAsync();
}

/** Whether reminders reach the user now: allowed by the phone and not turned off in the settings. */
export async function remindersEnabled() {
  if (Platform.OS === 'web') return false;
  const { status } = await Notifications.getPermissionsAsync();
  return status === 'granted' && !remindersOff.get();
}

/**
 * The settings switch. Turning on asks for permission if needed; returns 'blocked' when the phone
 * refuses and only its own settings can allow it. The caller plans the reminders again afterwards.
 */
export async function setRemindersOn(on: boolean): Promise<'ok' | 'blocked'> {
  remindersOff.set(!on);
  if (!on || Platform.OS === 'web') return 'ok';
  let { status, canAskAgain } = await Notifications.getPermissionsAsync();
  if (status !== 'granted' && canAskAgain) ({ status } = await Notifications.requestPermissionsAsync());
  if (status === 'granted') return 'ok';
  remindersOff.set(true);
  return 'blocked';
}

/** Plans the reminders again; `answeredToday` leaves today out. Does nothing without permission. */
export async function scheduleReminders(answeredToday: boolean) {
  if (Platform.OS === 'web') return;
  try {
    const { status } = await Notifications.getPermissionsAsync();
    await Notifications.cancelAllScheduledNotificationsAsync();
    if (status !== 'granted' || remindersOff.get()) return;
    for (const { date, text } of plan(new Date(), answeredToday)) {
      await Notifications.scheduleNotificationAsync({
        content: { title: text.title, body: text.body, data: { url: '/daily' } },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date },
      });
    }
  } catch {
    // Reminders are best-effort.
  }
}
