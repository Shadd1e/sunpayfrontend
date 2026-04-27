import Constants from 'expo-constants';
import { supabase } from './api';

const isExpoGo = Constants.appOwnership === 'expo';

// Lazy-load expo-notifications only when NOT in Expo Go
// This prevents the module from crashing at import time
function getNotifications() {
  if (isExpoGo) return null;
  try {
    return require('expo-notifications');
  } catch {
    return null;
  }
}

// Set handler only if available
if (!isExpoGo) {
  const N = getNotifications();
  if (N) {
    N.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowAlert: true,
        shouldPlaySound: true,
        shouldSetBadge: false,
      }),
    });
  }
}

export async function requestPermission(): Promise<boolean> {
  const N = getNotifications();
  if (!N) return false;
  try {
    const { status: existing } = await N.getPermissionsAsync();
    if (existing === 'granted') return true;
    const { status } = await N.requestPermissionsAsync();
    return status === 'granted';
  } catch {
    return false;
  }
}

export async function savePushToken(userId: string): Promise<void> {
  const N = getNotifications();
  if (!N) return;
  try {
    const granted = await requestPermission();
    if (!granted) return;
    const token = await N.getExpoPushTokenAsync();
    await supabase.from('profiles').update({ push_token: token.data }).eq('id', userId);
  } catch (e) {
    console.warn('[SunPay] push token save failed:', e);
  }
}

export async function scheduleLocal(title: string, body: string): Promise<void> {
  const N = getNotifications();
  if (!N) return;
  try {
    await N.scheduleNotificationAsync({
      content: { title, body, sound: true },
      trigger: null,
    });
  } catch (e) {
    console.warn('[SunPay] local notification failed:', e);
  }
}