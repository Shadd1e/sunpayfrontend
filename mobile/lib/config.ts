/**
 * Public mobile configuration.
 * These values are bundled into the app and must never contain service-role,
 * Flutterwave secret, VTPass credentials, or any other private server secret.
 */
export const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL ?? '';
export const SUPABASE_ANON_KEY = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? '';

export function assertPublicConfig() {
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
    throw new Error(
      'SunPay is not configured. Set EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY in mobile/.env or your EAS environment.'
    );
  }
  if (!/^https:\/\/.+\.supabase\.co$/.test(SUPABASE_URL)) {
    throw new Error('EXPO_PUBLIC_SUPABASE_URL must be your HTTPS Supabase project URL.');
  }
}
