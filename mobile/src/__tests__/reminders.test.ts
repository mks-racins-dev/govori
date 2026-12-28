import * as Notifications from 'expo-notifications';

import { t } from '@/i18n/ru';
import { scheduleReminders } from '@/lib/reminders';

jest.mock('expo-notifications', () => ({
  setNotificationHandler: jest.fn(),
  getPermissionsAsync: jest.fn(async () => ({ status: 'granted', canAskAgain: true })),
  cancelAllScheduledNotificationsAsync: jest.fn(async () => {}),
  scheduleNotificationAsync: jest.fn(async () => 'id'),
  SchedulableTriggerInputTypes: { DATE: 'date' },
}));
jest.mock('@/lib/local-prefs', () => ({ remindersOff: { get: () => false, set: jest.fn() } }));

const schedule = Notifications.scheduleNotificationAsync as jest.Mock;

/** The reminders planned when the app is opened at `now`. */
async function planAt(now: Date, answeredToday = false) {
  jest.setSystemTime(now);
  schedule.mockClear();
  await scheduleReminders(answeredToday);
  return schedule.mock.calls.map(([request]) => ({
    title: request.content.title as string,
    date: request.trigger.date as Date,
  }));
}

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

// An invalid date crashes the iOS app natively, where no try/catch can stop it.
test('every reminder of a year has a valid future date on a reminder day and hour', async () => {
  for (let i = 0; i < 365; i++) {
    const now = new Date(2026, 11, 17 + i, 9);
    const planned = await planAt(now);
    expect(planned).toHaveLength(12);
    for (const { date } of planned) {
      expect(date.getTime()).toBeGreaterThan(now.getTime());
      expect([1, 3, 5]).toContain(date.getDay());
      expect(date.getHours()).toBe(16);
    }
  }
});

test('no text comes back until all have been shown', async () => {
  const byDay = new Map<number, string>();
  for (const i of [0, 28]) {
    for (const { date, title } of await planAt(new Date(2026, 11, 17 + i, 9))) byDay.set(date.getTime(), title);
  }
  const titles = [...byDay.values()].slice(0, t.reminders.length);
  expect(new Set(titles).size).toBe(t.reminders.length);
});

// The app plans again every time the day's topic loads, so a day must not change its reminder.
test('planning again gives each day the same hour and text', async () => {
  const byDay = new Map<string, string>();
  for (let i = 0; i < 365; i++) {
    for (const { date, title } of await planAt(new Date(2026, 11, 17 + i, 9))) {
      const day = date.toDateString();
      const reminder = `${date.getHours()}:00 ${title}`;
      expect(reminder).toBe(byDay.get(day) ?? reminder);
      byDay.set(day, reminder);
    }
  }
});

// 28 December 2026 is a Monday, so the next reminder day is Wednesday the 30th.
test.each([
  ['it is already 16:00', new Date(2026, 11, 28, 16), false],
  ['the topic is already answered', new Date(2026, 11, 28, 9), true],
])('Monday gets no reminder when %s', async (_, now, answeredToday) => {
  const [first] = await planAt(now, answeredToday);
  expect(first.date).toEqual(new Date(2026, 11, 30, 16));
});

// Day 0 of the count is a Thursday: weeks counted from it would give Friday a text out of turn.
test('texts go in the order of the list, also from one week to the next', async () => {
  const order = t.reminders.map((r) => r.title);
  const byDay = new Map<number, string>();
  for (let i = 0; i < 365; i += 7) {
    for (const { date, title } of await planAt(new Date(2026, 11, 17 + i, 9))) byDay.set(date.getTime(), title);
  }
  const shown = [...byDay.values()].map((title) => order.indexOf(title));
  for (let i = 1; i < shown.length; i++) expect(shown[i]).toBe((shown[i - 1] + 1) % order.length);
});
