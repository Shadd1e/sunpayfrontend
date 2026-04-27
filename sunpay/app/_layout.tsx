import { useEffect, useRef, useState, useCallback } from 'react';
import { Stack, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import { AppState, AppStateStatus } from 'react-native';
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

export default function RootLayout() {
  const [theme, setTheme] = useState<'dark' | 'light'>('light');
  const [role, setRole]   = useState<UserRole>(null);
  const [sunpayId, setSunpayId]         = useState('');
  const [businessName, setBusinessName] = useState('');
  const [dailyLimit, setDailyLimit]     = useState<number | null>(null);
  const router = useRouter();
  const navigated = useRef(false);
  const lastActiveTime = useRef<number>(Date.now());

  const refreshRole = useCallback(async () => {
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      const { data } = await supabase
        .from('profiles')
        .select('role, sunpay_id, business_name, daily_limit')
        .eq('id', user.id)
        .single();
      if (data) {
        setRole((data.role as UserRole) ?? 'user');
        setSunpayId(data.sunpay_id ?? '');
        setBusinessName(data.business_name ?? '');
        setDailyLimit(data.daily_limit ?? null);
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

  async function routeAfterAuth(userRole?: UserRole) {
    const accepted = await AsyncStorage.getItem(TERMS_KEY);
    if (!accepted) {
      router.replace('/terms-accept');
      return;
    }
    const r = userRole ?? role;
    if (r === 'pending_merchant') {
      router.replace('/pending-merchant');
    } else {
      router.replace('/(tabs)');
    }
  }

  useEffect(() => {
    if (!fontsLoaded) return;

    supabase.auth.getSession().then(async ({ data: { session } }) => {
      if (session) {
        await refreshRole();
        const { data } = await supabase
          .from('profiles')
          .select('role')
          .eq('id', session.user.id)
          .single();
        const r = (data?.role as UserRole) ?? 'user';
        await routeAfterAuth(r);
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
        await refreshRole();
        const { data } = await supabase
          .from('profiles')
          .select('role')
          .eq('id', session.user.id)
          .single();
        const r = (data?.role as UserRole) ?? 'user';
        if (r === 'pending_merchant') {
          router.replace('/pending-merchant');
        } else {
          router.replace('/(tabs)');
        }
      } else {
        setRole(null);
        router.replace('/(auth)');
      }
    });

    return () => subscription.unsubscribe();
  }, [fontsLoaded]);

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
    <RoleContext.Provider value={{ role, sunpayId, businessName, dailyLimit, refreshRole }}>
      <ThemeContext.Provider value={{ theme, toggleTheme, colors, isDark }}>
        <StatusBar style={isDark ? 'light' : 'dark'} />
        <Stack
          screenOptions={{ headerShown: false, animation: 'slide_from_right', gestureEnabled: false }}
        >
          <Stack.Screen name="(auth)"           options={{ gestureEnabled: false }} />
          <Stack.Screen name="(tabs)"           options={{ gestureEnabled: false }} />
          <Stack.Screen name="terms-accept"     options={{ gestureEnabled: false }} />
          <Stack.Screen name="pending-merchant" options={{ gestureEnabled: false }} />
          <Stack.Screen name="topup"    options={{ animation: 'slide_from_bottom', presentation: 'modal' }} />
          <Stack.Screen name="qrpay"    options={{ animation: 'slide_from_bottom', presentation: 'modal' }} />
          <Stack.Screen name="transfer" options={{ animation: 'slide_from_bottom', presentation: 'modal' }} />
          <Stack.Screen name="set-pin"  options={{ animation: 'slide_from_bottom', presentation: 'modal' }} />
          <Stack.Screen name="profile/edit" />
          <Stack.Screen name="profile/password" />
          <Stack.Screen name="profile/notifications" />
          <Stack.Screen name="profile/support" />
          <Stack.Screen name="merchant/index"    options={{ animation: 'slide_from_right' }} />
          <Stack.Screen name="merchant/qr-detail" options={{ animation: 'slide_from_right' }} />
          <Stack.Screen name="settings"          options={{ animation: 'slide_from_right' }} />
        </Stack>
      </ThemeContext.Provider>
    </RoleContext.Provider>
  );
}
