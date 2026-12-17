import { File, Paths } from 'expo-file-system';
import { useSyncExternalStore } from 'react';
import { Platform } from 'react-native';

/** Small per-device values kept in files. expo-file-system has no web implementation, hence localStorage. */
function read(key: string): string | null {
  try {
    if (Platform.OS === 'web') return globalThis.localStorage?.getItem(key) ?? null;
    const file = new File(Paths.document, key);
    return file.exists ? file.textSync() : null;
  } catch {
    return null;
  }
}

function write(key: string, value: string) {
  try {
    if (Platform.OS === 'web') globalThis.localStorage?.setItem(key, value);
    else new File(Paths.document, key).write(value);
  } catch {
    // Best-effort.
  }
}

const AVATAR = 'govori-avatar';
const TUTORIAL = 'govori-tutorial-seen';

/** The chosen avatar, as AvatarArt reads it. */

let avatar = read(AVATAR) || null;
const listeners = new Set<() => void>();

export function setAvatar(value: string | null) {
  avatar = value;
  write(AVATAR, value ?? '');
  listeners.forEach((l) => l());
}

export function useAvatar() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => avatar,
  );
}

export const tutorialSeen = {
  get: () => read(TUTORIAL) === '1',
  set: () => write(TUTORIAL, '1'),
};

const REMINDERS_OFF = 'govori-reminders-off';

/** Whether the user turned the topic-of-the-day reminders off in the settings. */
export const remindersOff = {
  get: () => read(REMINDERS_OFF) === '1',
  set: (off: boolean) => write(REMINDERS_OFF, off ? '1' : ''),
};
