import { useEffect, useRef, useState, useCallback } from 'react';
import { Stack, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import { AppState, AppStateStatus, Linking } from 'react-native';
import {
  useFonts,
  Lexend_300Light,
  Lexend_400Regular,
  Lexend_500Medium,
  Lexend_600SemiBold,
  Lexend_700Bold,
  Lexend_800ExtraBold,
} from '@expo-google-fonts/lexend';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { ThemeContext } from '../hooks/useTheme';
import { RoleContext, UserRole } from '../hooks/useRole';
import { Colors } from '../constants/theme';
import { supabase } from '../lib/api';
import { TERMS_KEY } from './terms-accept';
import { logger } from '../lib/logger';

SplashScreen.preventAutoHideAsync();

const SESSION_TIMEOUT_MS = 15 * 60 * 1000; // 15 minutes

const SUPABASE_URL  = process.env.EXPO_PUBLIC_SUPABASE_URL!;
const SUPABASE_ANON = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY!;

/**
 * If the user registered with a referral code but required email confirmation
 * before getting a session, we stored the code in AsyncStorage. Process it
 * here on first successful sign-in (fire-and-forget, never blocks routing).
 */
async function processPendingReferral(token: string) {
  try {
    const code = await AsyncStorage.getItem('sunpay_pending_referral');
    if (!code) return;
    await AsyncStorage.removeItem('sunpay_pending_referral');
    fetch(`${SUPABASE_URL}/functions/v1/process-referral`, {
      method: 'POST',
      headers: {
        'Content-Type':  'application/json',
        'Authorization': `Bearer ${token}`,
        'apikey':        SUPABASE_ANON,
      },
      body: JSON.stringify({ referral_code: code }),
    }).catch(e => logger.warn('[layout] pending referral submission failed:', e));
  } catch (_) {}
}

export default function RootLayout() {
  const [theme, setTheme] = useState<'dark' | 'light'>('light');
  const [role, setRole]   = useState<UserRole>(null);
  const [sunpayId, setSunpayId]         = useState('');
  const [dailyLimit, setDailyLimit]     = useState<number | null>(null);
  const [isVerified, setIsVerified]     = useState(false);
  const router = useRouter();
  const navigated = useRef(false);
  const lastActiveTime = useRef<number>(Date.now());

  const refreshRole = useCallback(async () => {
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      const { data } = await supabase
        .from('profiles')
        .select('role, sunpay_id, daily_limit, is_verified')
        .eq('id', user.id)
        .single();
      if (data) {
        setRole((data.role as UserRole) ?? 'user');
        setSunpayId(data.sunpay_id ?? '');
        setDailyLimit(data.daily_limit ?? null);
        setIsVerified(data.is_verified ?? false);
      }
    } catch (_) {}
  }, []);

  const [fontsLoaded] = useFonts({
    Lexend_300Light,
    Lexend_400Regular,
    Lexend_500Medium,
    Lexend_600SemiBold,
    Lexend_700Bold,
    Lexend_800ExtraBold,
  });

  async function routeAfterAuth() {
    const accepted = await AsyncStorage.getItem(TERMS_KEY);
    if (!accepted) {
      router.replace('/terms-accept');
      return;
    }
    router.replace('/(tabs)');
  }

  useEffect(() => {
    if (!fontsLoaded) return;

    supabase.auth.getSession().then(async ({ data: { session } }) => {
      if (session) {
        await refreshRole();
        await routeAfterAuth();
      } else {
        const accepted = await AsyncStorage.getItem(TERMS_KEY);
        if (!accepted) {
          router.replace('/terms-accept');
        } else {
          router.replace('/(auth)');
        }
      }
      navigated.current = true;
      SplashScreen.hideAsync();
    }).catch(async () => {
      const accepted = await AsyncStorage.getItem(TERMS_KEY);
      if (!accepted) {
        router.replace('/terms-accept');
      } else {
        router.replace('/(auth)');
      }
      navigated.current = true;
      SplashScreen.hideAsync();
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange(async (_event, session) => {
      if (!navigated.current) return;
      if (session) {
        lastActiveTime.current = Date.now();
        if (session.access_token) {
          processPendingReferral(session.access_token);
        }
        await refreshRole();
        router.replace('/(tabs)');
      } else {
        setRole(null);
        router.replace('/(auth)');
      }
    });

    return () => subscription.unsubscribe();
  }, [fontsLoaded]);

  // Deep link handler: sunpay://reset-password?access_token=...&refresh_token=...
  useEffect(() => {
    function handleUrl(url: string | null) {
      if (!url) return;
      try {
        const parsed = new URL(url);
        if (parsed.hostname === 'reset-password') {
          const access_token  = parsed.searchParams.get('access_token')  ?? '';
          const refresh_token = parsed.searchParams.get('refresh_token') ?? '';
          router.push({
            pathname: '/reset-password',
            params: { access_token, refresh_token },
          });
        }
      } catch (_) {}
    }

    // Cold-open: app launched via the reset link
    Linking.getInitialURL().then(handleUrl);

    // Warm-open: app already running when link is tapped
    const sub = Linking.addEventListener('url', ({ url }) => handleUrl(url));
    return () => sub.remove();
  }, []);

  // Session timeout: check on app foreground
  useEffect(() => {
    function handleAppStateChange(nextState: AppStateStatus) {
      if (nextState === 'active') {
        const elapsed = Date.now() - lastActiveTime.current;
        if (elapsed > SESSION_TIMEOUT_MS) {
          supabase.auth.getSession().then(({ data: { session } }) => {
            if (session) {
              logger.auth('Session expired due to inactivity');
              supabase.auth.signOut().then(() => {
                setRole(null);
                router.replace('/(auth)');
              });
            }
          });
        }
      } else if (nextState === 'background' || nextState === 'inactive') {
        lastActiveTime.current = Date.now();
      }
    }

    const sub = AppState.addEventListener('change', handleAppStateChange);
    return () => sub.remove();
  }, []);

  if (!fontsLoaded) return null;

  const isDark = theme === 'dark';
  const colors = isDark ? Colors.dark : Colors.light;
  const toggleTheme = () => setTheme(prev => (prev === 'dark' ? 'light' : 'dark'));

  return (
    <RoleContext.Provider value={{ role, sunpayId, dailyLimit, isVerified, refreshRole }}>
      <ThemeContext.Provider value={{ theme, toggleTheme, colors, isDark }}>
        <StatusBar style={isDark ? 'light' : 'dark'} />
        <Stack
          screenOptions={{ headerShown: false, animation: 'slide_from_right', gestureEnabled: false }}
        >
          <Stack.Screen name="(auth)"           options={{ gestureEnabled: false }} />
          <Stack.Screen name="(tabs)"           options={{ gestureEnabled: false }} />
          <Stack.Screen name="terms-accept"     options={{ gestureEnabled: false }} />
          <Stack.Screen name="reset-password"    options={{ gestureEnabled: false }} />
          <Stack.Screen name="topup"    options={{ animation: 'slide_from_bottom', presentation: 'modal' }} />
          <Stack.Screen name="qrpay"    options={{ animation: 'slide_from_bottom', presentation: 'modal' }} />
          <Stack.Screen name="transfer" options={{ animation: 'slide_from_bottom', presentation: 'modal' }} />
          <Stack.Screen name="set-pin"  options={{ animation: 'slide_from_bottom', presentation: 'modal' }} />
          <Stack.Screen name="profile/edit" />
          <Stack.Screen name="profile/password" />
          <Stack.Screen name="profile/notifications" />
          <Stack.Screen name="profile/support" />
          <Stack.Screen name="settings"          options={{ animation: 'slide_from_right' }} />
          <Stack.Screen name="services/airtime"     options={{ animation: 'slide_from_right' }} />
          <Stack.Screen name="services/data"        options={{ animation: 'slide_from_right' }} />
          <Stack.Screen name="services/electricity" options={{ animation: 'slide_from_right' }} />
          <Stack.Screen name="services/cable"       options={{ animation: 'slide_from_right' }} />
        </Stack>
      </ThemeContext.Provider>
    </RoleContext.Provider>
  );
}
