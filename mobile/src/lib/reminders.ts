import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import { t } from '@/i18n/ru';

import { remindersOff } from './local-prefs';


const DAYS = [1, 3, 5]; // Monday, Wednesday, Friday
const HOURS = [16, 19];
const WEEKS = 4;
const DAY = 86_400_000; 

const dayNumber = (d: Date) => Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY);

function plan(now: Date, skipToday: boolean) {
  const out: { date: Date; text: (typeof t.reminders)[number] }[] = [];
  for (let k = 0; k < WEEKS * 7; k++) {
    const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + k);
    if (!DAYS.includes(day.getDay())) continue;
    if (k === 0 && skipToday) continue;
    // Counts reminder days one by one from a fixed Monday (day 0 was a Thursday, hence + 3),
    // so planning again gives each day the same hour and text.
    const seq = Math.floor((dayNumber(day) + 3) / 7) * DAYS.length + DAYS.indexOf(day.getDay());
    day.setHours(HOURS[seq % HOURS.length], 0, 0, 0);
    if (day <= now) continue;
    out.push({ date: day, text: t.reminders[seq % t.reminders.length] });
  }
  return out;
}

Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }),
});

export async function askForReminders() {
  if (Platform.OS === 'web') return;
  const { status, canAskAgain } = await Notifications.getPermissionsAsync();
  if (status === 'granted' || !canAskAgain) return;
  await Notifications.requestPermissionsAsync();
}

export async function remindersEnabled() {
  if (Platform.OS === 'web') return false;
  const { status } = await Notifications.getPermissionsAsync();
  return status === 'granted' && !remindersOff.get();
}


export async function setRemindersOn(on: boolean): Promise<'ok' | 'blocked'> {
  remindersOff.set(!on);
  if (!on || Platform.OS === 'web') return 'ok';
  let { status, canAskAgain } = await Notifications.getPermissionsAsync();
  if (status !== 'granted' && canAskAgain) ({ status } = await Notifications.requestPermissionsAsync());
  if (status === 'granted') return 'ok';
  remindersOff.set(true);
  return 'blocked';
}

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
