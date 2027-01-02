import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { AppState, AppStateStatus } from 'react-native';

import { fmt, t } from '@/i18n/ru';

import TopicScreen from '../app/topic';

// Difficulty 1 gives 10 seconds to prepare.
const mockTopic = { id: 7, text: 'Тема', category: 'Работа', difficulty: 1 };
const mockQuery = { data: mockTopic, isPending: false, isError: false, refetch: jest.fn() };

jest.mock('expo-haptics', () => ({
  notificationAsync: jest.fn(),
  selectionAsync: jest.fn(),
  NotificationFeedbackType: { Success: 'success' },
}));
jest.mock('expo-router', () => ({ router: { replace: jest.fn() }, useLocalSearchParams: () => ({}) }));
jest.mock('@tanstack/react-query', () => ({ useQuery: () => mockQuery }));
jest.mock('@/lib/api', () => ({ api: {} }));
jest.mock('@/lib/billing', () => ({ useBilling: () => ({ data: undefined }), isOutOfRecordings: () => false }));

// Keep the visual components out of the way: the test only cares about behaviour.
jest.mock('react-native-svg', () => ({ __esModule: true, default: () => null, Path: () => null }));
jest.mock('@/components/icons', () => ({ MicArt: () => null, ShuffleIcon: () => null }));
jest.mock('@/components/ui', () => {
  const { Pressable, Text, View } = jest.requireActual('react-native');
  return {
    Screen: ({ children, footer }: any) => (
      <View>
        {children}
        {footer}
      </View>
    ),
    Header: () => null,
    Badge: () => null,
    Centered: ({ children }: any) => <View>{children}</View>,
    Muted: ({ children }: any) => <Text>{children}</Text>,
    Button: ({ label, onPress, disabled }: any) => (
      <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress}>
        <Text>{label}</Text>
      </Pressable>
    ),
  };
});

const { router } = jest.requireMock('expo-router');

const listeners = new Set<(state: AppStateStatus) => void>();
const originalState = AppState.currentState;

const setAppState = (state: AppStateStatus) =>
  act(async () => {
    AppState.currentState = state;
    listeners.forEach((l) => l(state));
  });
// One second at a time, as on the phone, so the screen renders between ticks.
const wait = async (seconds: number) => {
  for (let i = 0; i < seconds; i++) await act(async () => jest.advanceTimersByTime(1000));
};
const press = (label: string) => act(async () => void (await fireEvent.press(screen.getByText(label))));
const expectLeft = (s: number) => expect(screen.getByText(fmt(t.topic.autoStart, { s }))).toBeTruthy();

beforeEach(async () => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  listeners.clear();
  AppState.currentState = 'active';
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_, listener) => {
    listeners.add(listener as (state: AppStateStatus) => void);
    return { remove: () => listeners.delete(listener as (state: AppStateStatus) => void) } as any;
  });
  await render(<TopicScreen />);
});
afterEach(() => {
  jest.useRealTimers();
  AppState.currentState = originalState;
});

it('a pause keeps the seconds left, and resuming goes on from them', async () => {
  await wait(4);
  expectLeft(6);
  await press(t.topic.pause);
  await wait(30);
  expect(router.replace).not.toHaveBeenCalled();
  await press(t.topic.resume);
  expectLeft(6);
  await wait(5);
  expect(router.replace).not.toHaveBeenCalled();
  await wait(1);
  expect(router.replace).toHaveBeenCalledTimes(1);
});

it('a paused countdown is still paused after the app comes back', async () => {
  await wait(4);
  await press(t.topic.pause);
  await setAppState('background');
  await wait(30);
  await setAppState('active');
  await wait(30);
  expect(screen.getByText(t.topic.paused)).toBeTruthy();
  expect(router.replace).not.toHaveBeenCalled();
  await press(t.topic.resume);
  expectLeft(6);
});

// Android can keep timers running in the background, where the recording would start unseen.
it('the countdown waits while the app is in the background', async () => {
  await wait(4);
  await setAppState('background');
  await wait(30);
  expect(router.replace).not.toHaveBeenCalled();
  await setAppState('active');
  expectLeft(6);
  await wait(6);
  expect(router.replace).toHaveBeenCalledTimes(1);
});

it('the end of the countdown opens one recording, even if the screen stays for a while', async () => {
  await wait(15);
  expect(router.replace).toHaveBeenCalledTimes(1);
  expect(router.replace).toHaveBeenCalledWith({ pathname: '/record', params: { topicId: '7', topicText: 'Тема' } });
});

it('pressing start twice and the countdown ending open one recording', async () => {
  await wait(9);
  await press(t.topic.start);
  await press(t.topic.start);
  await wait(3);
  expect(router.replace).toHaveBeenCalledTimes(1);
});
