/**
 * lib/haptics.ts
 * Thin wrapper around expo-haptics so every screen calls the same three
 * moments consistently, and so haptics fail silently on devices/platforms
 * that don't support them (e.g. some Android devices, web).
 */
import * as Haptics from 'expo-haptics';

/** Light tap — use on selection changes: payment method toggle, tab switch, plan pick. */
export function hapticSelect() {
  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
}

/** Slightly firmer tap — use on primary "commit" actions: buy button press. */
export function hapticConfirm() {
  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
}

/** Success buzz — use once a purchase/top-up actually completes. */
export function hapticSuccess() {
  Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
}

/** Error buzz — use when a purchase/top-up fails validation or the server rejects it. */
export function hapticError() {
  Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
}
