import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { planReminders } from './reminderPlan';

const CHANNEL = 'attendance';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

let queue: Promise<void> = Promise.resolve();

async function apply(todaySwipes: { swipeType: string; createdAt: string }[] | null) {
  const waiting = await Notifications.getAllScheduledNotificationsAsync();
  const clear = () =>
    Promise.all(
      waiting.filter((n) => n.identifier.startsWith('att-')).map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier))
    );
  if (!todaySwipes) {
    await clear();
    return;
  }

  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(CHANNEL, {
      name: 'Attendance reminders',
      importance: Notifications.AndroidImportance.HIGH,
    });
  }
  let perm = await Notifications.getPermissionsAsync();
  if (!perm.granted && perm.canAskAgain) perm = await Notifications.requestPermissionsAsync();
  if (!perm.granted) return;

  await clear();
  for (const r of planReminders(todaySwipes, new Date())) {
    await Notifications.scheduleNotificationAsync({
      identifier: r.id,
      content: { title: r.title, body: r.body, sound: 'default' },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: r.at, channelId: CHANNEL },
    });
  }
}

/**
 * Make the phone's own reminders match today's punches (works without internet, never punches by itself).
 * Pass null to remove them. Runs one at a time and never throws.
 */
export function syncAttendanceReminders(todaySwipes: { swipeType: string; createdAt: string }[] | null): Promise<void> {
  if (Platform.OS === 'web') return Promise.resolve();
  queue = queue.then(() => apply(todaySwipes)).catch((e) => console.warn('[attendance reminders]', e));
  return queue;
}
