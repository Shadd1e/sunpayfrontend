import { useEffect, useRef, useState, useCallback } from 'react';
import { Stack, useRouter, useSegments } from 'expo-router';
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
import { logger } from '../lib/logger';
import ErrorBoundary from '../components/ErrorBoundary';

SplashScreen.preventAutoHideAsync();

const SESSION_TIMEOUT_MS = 15 * 60 * 1000; // 15 minutes
const TERMS_KEY_PREFIX = 'sunpay_terms_accepted_v2';

// Keep these available in Expo Go as well as EAS builds. The anon key is a
// public client key; never put a service-role/secret key here.
const SUPABASE_URL  = 'https://ndvwrdunisfhvospvufo.supabase.co';
const SUPABASE_ANON = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im5kdndyZHVuaXNmaHZvc3B2dWZvIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzYzNjQyNzksImV4cCI6MjA5MTk0MDI3OX0.dzcPcNcbEgeo0zcq3zxghiWY3DcvIZSzr-SECmEcdmQ';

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
  const [businessName, setBusinessName] = useState('');
  const router = useRouter();
  const segments = useSegments();
  const segmentsRef = useRef(segments);
  const bootstrapped = useRef(false);
  const bootStarted = useRef(false);
  const routing = useRef(false);
  const lastActiveTime = useRef<number>(Date.now());

  const refreshRole = useCallback(async () => {
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      const { data } = await supabase
        .from('profiles')
        .select('role, sunpay_id, daily_limit, is_verified, business_name')
        .eq('id', user.id)
        .single();
      if (data) {
        setRole((data.role as UserRole) ?? 'user');
        setSunpayId(data.sunpay_id ?? '');
        setDailyLimit(data.daily_limit ?? null);
        setIsVerified(data.is_verified ?? false);
        setBusinessName(data.business_name ?? '');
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

  // Keep route information current without making the auth/bootstrap effect
  // restart every time navigation changes.
  useEffect(() => {
    segmentsRef.current = segments;
  }, [segments]);

  const routeAfterAuth = useCallback(async (session?: any) => {
    if (routing.current) return;
    routing.current = true;

    try {
      const activeSession = session ?? (await supabase.auth.getSession()).data.session;
      const currentTop = segmentsRef.current[0];

      if (!activeSession) {
        setRole(null);
        if (currentTop !== '(auth)') router.replace('/(auth)');
        return;
      }

      // A recovery link can establish a temporary authenticated session. Do not
      // let the global auth router pull the user away from reset-password.
      if (currentTop === 'reset-password') return;

      const termsKey = `${TERMS_KEY_PREFIX}:${activeSession.user.id}`;
      const accepted = await AsyncStorage.getItem(termsKey);
      const destination = accepted ? '/(tabs)' : '/terms-accept';

      // Never replace the current route with itself. This is important because
      // auth/session events can occur while the user is already in the app.
      if (accepted && currentTop === '(tabs)') return;
      if (!accepted && currentTop === 'terms-accept') return;

      router.replace(destination);
    } catch (error) {
      logger.warn('[layout] auth routing failed:', error);
      if (segmentsRef.current[0] !== '(auth)') router.replace('/(auth)');
    } finally {
      routing.current = false;
    }
  }, [router]);

  useEffect(() => {
    // Do not make the native splash screen depend forever on Google Fonts,
    // Supabase, or any other network/resource operation. This was the main
    // cause of the "SunPay logo forever / blank screen" symptom in Expo Go.
    if (bootStarted.current) return;
    bootStarted.current = true;

    let alive = true;
    let splashHidden = false;

    const hideSplash = async () => {
      if (splashHidden) return;
      splashHidden = true;
      await SplashScreen.hideAsync().catch(() => {});
    };

    // Absolute safety net: Expo Go must never be trapped behind the native
    // splash if a startup dependency hangs.
    const splashTimeout = setTimeout(() => {
      if (alive) {
        logger.warn('[layout] startup timeout; hiding splash and allowing app to render');
        void hideSplash();
      }
    }, 5000);

    const bootstrap = async () => {
      try {
        const { data: { session } } = await Promise.race([
          supabase.auth.getSession(),
          new Promise<any>((resolve) => setTimeout(() => resolve({ data: { session: null } }), 4500)),
        ]);

        if (!alive) return;

        if (session) {
          await refreshRole();
          if (alive) await routeAfterAuth(session);
        } else if (alive && segmentsRef.current[0] !== '(auth)') {
          router.replace('/(auth)');
        }
      } catch (error) {
        logger.warn('[layout] startup failed:', error);
        if (alive && segmentsRef.current[0] !== '(auth)') {
          router.replace('/(auth)');
        }
      } finally {
        if (alive) {
          bootstrapped.current = true;
          clearTimeout(splashTimeout);
          await hideSplash();
        }
      }
    };

    void bootstrap();

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (!bootstrapped.current) return;

      if (event === 'SIGNED_OUT' || !session) {
        setRole(null);
        if (segmentsRef.current[0] !== '(auth)') {
          router.replace('/(auth)');
        }
        return;
      }

      if (event === 'SIGNED_IN') {
        lastActiveTime.current = Date.now();

        if (session.access_token) {
          void processPendingReferral(session.access_token);
        }

        void (async () => {
          await refreshRole();
          await routeAfterAuth(session);
        })();
      }
    });

    return () => {
      alive = false;
      clearTimeout(splashTimeout);
      subscription.unsubscribe();
    };
  }, [refreshRole, routeAfterAuth, router]);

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

  // Font loading is visual enhancement, not a reason to render a blank app.
  // React Native will use its fallback font until Lexend is ready.
  const isDark = theme === 'dark';
  const colors = isDark ? Colors.dark : Colors.light;
  const toggleTheme = () => setTheme(prev => (prev === 'dark' ? 'light' : 'dark'));

  return (
    <ErrorBoundary>
      <RoleContext.Provider value={{ role, sunpayId, businessName, dailyLimit, isVerified, refreshRole }}>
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
            <Stack.Screen name="profile/referral" />
            <Stack.Screen name="card/get-card" />
            <Stack.Screen name="autowash/index" />
            <Stack.Screen name="settings"          options={{ animation: 'slide_from_right' }} />
            <Stack.Screen name="services/airtime"     options={{ animation: 'slide_from_right' }} />
            <Stack.Screen name="services/data"        options={{ animation: 'slide_from_right' }} />
            <Stack.Screen name="services/electricity" options={{ animation: 'slide_from_right' }} />
            <Stack.Screen name="services/cable"       options={{ animation: 'slide_from_right' }} />
          </Stack>
        </ThemeContext.Provider>
      </RoleContext.Provider>
    </ErrorBoundary>
  );
}
