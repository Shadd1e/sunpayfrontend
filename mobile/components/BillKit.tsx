/**
 * components/BillKit.tsx
 * Shared building blocks for every bill screen (airtime, data, electricity, cable)
 * so they all look and behave the same:
 *
 *   <BillScreen title balance footer>   header + scroll body + pinned footer
 *   <Field> / <FieldLabel>              labelled input with inline error
 *   <OptionTile> / <Chips> / <Segmented> selection controls (always SunPay gold)
 *   <BalanceLine>                       balance + "not enough" warning + Add money link
 *   useCheckout() + <Checkout>          review sheet → PIN (if set) → processing → result
 */
import { ReactNode, useEffect, useRef, useState } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, ScrollView, TextInput, TextInputProps,
  KeyboardAvoidingView, Platform, Modal, ActivityIndicator, Animated, Share,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as SecureStore from 'expo-secure-store';
import * as Clipboard from 'expo-clipboard';
import { Colors, Fonts, Radius, Shadow, Type, Space, formatNaira } from '../constants/theme';
import { useTheme } from '../hooks/useTheme';
import Icon, { IconName } from './Icon';
import TransactionPinModal, { TX_PIN_KEY } from './TransactionPinModal';
import { hapticSelect, hapticConfirm, hapticSuccess, hapticError } from '../lib/haptics';

type ThemeColors = typeof Colors.dark;

// ─── Screen scaffold ──────────────────────────────────────────────────────────

export function BillScreen({
  title, balance, children, footer,
}: {
  title: string;
  balance: number | null;
  children: ReactNode;
  footer: ReactNode;
}) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const s = scaffold(colors);

  return (
    <KeyboardAvoidingView style={s.root} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={[s.header, { paddingTop: insets.top + Space.md }]}>
        <TouchableOpacity
          style={s.backBtn}
          onPress={() => router.back()}
          activeOpacity={0.72}
          accessibilityRole="button"
          accessibilityLabel="Go back"
        >
          <Icon name="chevron-left" size={20} color={colors.text} strokeWidth={2.5} />
        </TouchableOpacity>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={[Type.title, { color: colors.text }]} numberOfLines={1}>{title}</Text>
          <Text style={[Type.caption, { color: colors.text3, marginTop: 2 }]}>Secure bill payment</Text>
        </View>
        <View style={s.balChip} accessibilityLabel={`Wallet balance ${formatNaira(balance)} naira`}>
          <Icon name="wallet" size={14} color={Colors.gold} />
          <Text style={s.balChipText}>₦{formatNaira(balance)}</Text>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={s.scroll}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {children}
      </ScrollView>

      <View style={[s.footer, { paddingBottom: Math.max(insets.bottom, Space.lg) }]}>
        {footer}
      </View>
    </KeyboardAvoidingView>
  );
}

const scaffold = (colors: ThemeColors) => StyleSheet.create({
  root:    { flex: 1, backgroundColor: colors.bg },
  header:  { flexDirection: 'row', alignItems: 'center', gap: Space.md, paddingHorizontal: Space.xl, paddingBottom: Space.md, borderBottomWidth: 1, borderBottomColor: colors.border },
  backBtn: { width: 44, height: 44, borderRadius: 16, backgroundColor: colors.bg3, alignItems: 'center', justifyContent: 'center' },
  balChip: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: Colors.goldDim, borderRadius: Radius.full, paddingHorizontal: 12, paddingVertical: 9 },
  balChipText: { fontFamily: Fonts.lexend.bold, fontSize: 12, color: Colors.gold },
  scroll:  { paddingHorizontal: Space.xl, paddingTop: Space.lg, paddingBottom: Space.xxl },
  footer:  { paddingHorizontal: Space.xl, paddingTop: Space.md, borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: colors.card, shadowColor: '#000', shadowOffset: { width: 0, height: -5 }, shadowOpacity: 0.05, shadowRadius: 14, elevation: 10 },
});

// ─── Utility service introduction ──────────────────────────────────────────────

/** Calm, branded introduction used on electricity and cable payment screens. */
export function BillIntro({
  icon, eyebrow = 'SUNPAY UTILITIES', title, description,
}: {
  icon: IconName; eyebrow?: string; title: string; description: string;
}) {
  const { colors } = useTheme();
  const entrance = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(entrance, { toValue: 1, duration: 420, useNativeDriver: true }).start();
  }, [entrance]);
  const lift = entrance.interpolate({ inputRange: [0, 1], outputRange: [10, 0] });
  return (
    <Animated.View style={{
      opacity: entrance,
      transform: [{ translateY: lift }],
      marginTop: Space.xs,
      marginBottom: Space.xxl,
      padding: Space.lg,
      borderRadius: 24,
      backgroundColor: colors.card,
      borderWidth: 1,
      borderColor: Colors.gold + '35',
      borderLeftWidth: 3,
      borderLeftColor: Colors.gold,
      flexDirection: 'row',
      alignItems: 'center',
      gap: Space.md,
      overflow: 'hidden',
    }}>
      <View style={{
        width: 58, height: 58, borderRadius: 20, backgroundColor: Colors.goldDim,
        alignItems: 'center', justifyContent: 'center',
      }}>
        <Icon name={icon} size={27} color={Colors.gold} />
      </View>
      <View style={{ flex: 1, gap: 5 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Text style={{ fontFamily: Fonts.lexend.bold, fontSize: 10, letterSpacing: 1.15, color: Colors.gold }}>{eyebrow}</Text>
          <View style={{ width: 4, height: 4, borderRadius: 2, backgroundColor: Colors.gold, opacity: 0.65 }} />
          <Text style={{ fontFamily: Fonts.lexend.medium, fontSize: 10, color: colors.text3 }}>SECURE CHECKOUT</Text>
        </View>
        <Text style={{ fontFamily: Fonts.lexend.bold, fontSize: 18, letterSpacing: -0.35, color: colors.text }}>{title}</Text>
        <Text style={[Type.caption, { color: colors.text2, lineHeight: 19 }]}>{description}</Text>
      </View>
    </Animated.View>
  );
}

// ─── Section + fields ─────────────────────────────────────────────────────────

export function Section({ label, hint, children, right }: { label: string; hint?: string; children: ReactNode; right?: ReactNode }) {
  const { colors } = useTheme();
  return (
    <View style={{ marginBottom: Space.xxl - 4 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: Space.sm + 2 }}>
        <Text style={[Type.label, { color: colors.text2 }]}>{label}</Text>
        {right}
      </View>
      {children}
      {!!hint && <Text style={[Type.caption, { color: colors.text3, marginTop: Space.sm }]}>{hint}</Text>}
    </View>
  );
}

export function Field({
  error, left, right, style, ...input
}: TextInputProps & { error?: string; left?: ReactNode; right?: ReactNode }) {
  const { colors } = useTheme();
  const [focused, setFocused] = useState(false);
  const borderColor = error ? Colors.red : focused ? Colors.gold : 'transparent';
  return (
    <View>
      <View style={[fieldStyles.box, { backgroundColor: colors.bg3, borderColor }]}>
        {left}
        <TextInput
          placeholderTextColor={colors.text3}
          {...input}
          onFocus={e => { setFocused(true); input.onFocus?.(e); }}
          onBlur={e => { setFocused(false); input.onBlur?.(e); }}
          style={[fieldStyles.input, { color: colors.text }, style]}
        />
        {right}
      </View>
      {!!error && (
        <View style={fieldStyles.errRow}>
          <Icon name="alert" size={13} color={Colors.red} />
          <Text style={[Type.caption, { color: Colors.red, flex: 1 }]}>{error}</Text>
        </View>
      )}
    </View>
  );
}

const fieldStyles = StyleSheet.create({
  box:    { flexDirection: 'row', alignItems: 'center', borderRadius: Radius.md, borderWidth: 1.5, paddingHorizontal: Space.lg, minHeight: 56 },
  input:  { flex: 1, fontFamily: Fonts.lexend.semiBold, fontSize: 17, paddingVertical: 14, letterSpacing: 0.3 },
  errRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: Space.sm },
});

// ─── Selection controls ───────────────────────────────────────────────────────

/** A selectable card: logo/icon on top, title, optional subtitle. Always SunPay gold when selected. */
export function OptionTile({
  selected, onPress, title, subtitle, media, footer, style, titleStyle, a11yLabel,
}: {
  selected: boolean; onPress: () => void; title: string; subtitle?: string;
  media?: ReactNode; footer?: ReactNode; style?: any; titleStyle?: any; a11yLabel?: string;
}) {
  const { colors } = useTheme();
  return (
    <TouchableOpacity
      onPress={() => { hapticSelect(); onPress(); }}
      activeOpacity={0.8}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={a11yLabel ?? title}
      style={[
        tileStyles.tile,
        { backgroundColor: colors.card, borderColor: selected ? Colors.gold : colors.border },
        selected && { backgroundColor: Colors.goldDim2, shadowColor: Colors.gold, shadowOpacity: 0.08, shadowRadius: 10, elevation: 2 },
        style,
      ]}
    >
      {media}
      <Text style={[tileStyles.title, { color: colors.text }, titleStyle]} numberOfLines={2}>{title}</Text>
      {!!subtitle && <Text style={[Type.caption, { color: colors.text3 }]} numberOfLines={1}>{subtitle}</Text>}
      {footer}
      {selected && (
        <View style={tileStyles.tick}>
          <Icon name="check" size={11} color="#000" strokeWidth={3} />
        </View>
      )}
    </TouchableOpacity>
  );
}

const tileStyles = StyleSheet.create({
  tile:  { borderRadius: 20, borderWidth: 1.25, padding: Space.lg, gap: 5, position: 'relative', minHeight: 66 },
  title: { fontFamily: Fonts.lexend.bold, fontSize: 14 },
  tick:  { position: 'absolute', top: 8, right: 8, width: 20, height: 20, borderRadius: 10, backgroundColor: Colors.gold, alignItems: 'center', justifyContent: 'center' },
});

/** Quick-pick amount chips. */
export function Chips<T extends string | number>({
  options, value, onChange, format,
}: {
  options: T[]; value: T | null; onChange: (v: T) => void; format?: (v: T) => string;
}) {
  const { colors } = useTheme();
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Space.sm }}>
      {options.map(o => {
        const sel = value === o;
        return (
          <TouchableOpacity
            key={String(o)}
            onPress={() => { hapticSelect(); onChange(o); }}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityState={{ selected: sel }}
            style={[
              chipStyles.chip,
              { backgroundColor: sel ? Colors.gold : colors.bg3 },
            ]}
          >
            <Text style={[chipStyles.text, { color: sel ? '#000' : colors.text }]}>
              {format ? format(o) : String(o)}
            </Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

const chipStyles = StyleSheet.create({
  chip: { paddingHorizontal: Space.lg, paddingVertical: 11, borderRadius: Radius.full, borderWidth: 1, borderColor: 'rgba(16,24,40,0.06)' },
  text: { fontFamily: Fonts.lexend.bold, fontSize: 14 },
});

export function Segmented<T extends string>({
  options, value, onChange,
}: {
  options: { value: T; label: string; icon?: IconName }[]; value: T; onChange: (v: T) => void;
}) {
  const { colors } = useTheme();
  return (
    <View style={[segStyles.row, { backgroundColor: colors.bg3 }]}>
      {options.map(o => {
        const active = o.value === value;
        return (
          <TouchableOpacity
            key={o.value}
            style={[segStyles.btn, active && { backgroundColor: colors.card, ...Shadow.card }]}
            onPress={() => { hapticSelect(); onChange(o.value); }}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
          >
            {o.icon && <Icon name={o.icon} size={14} color={active ? Colors.gold : colors.text3} />}
            <Text style={[segStyles.text, { color: active ? colors.text : colors.text3 }]} numberOfLines={1}>{o.label}</Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

const segStyles = StyleSheet.create({
  row:  { flexDirection: 'row', borderRadius: 16, padding: 4, gap: 4 },
  btn:  { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 12, borderRadius: 13 },
  text: { fontFamily: Fonts.lexend.bold, fontSize: 13 },
});

// ─── Balance line + primary button ────────────────────────────────────────────

export function BalanceLine({ balance, amount, show = true }: { balance: number | null; amount: number | null; show?: boolean }) {
  const router = useRouter();
  const { colors } = useTheme();
  if (!show) return null;
  const short = balance !== null && amount !== null && amount > balance;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: Space.md }}>
      <Text style={[Type.caption, { color: short ? Colors.red : colors.text3 }]}>
        {short ? 'Not enough balance · ' : 'Balance · '}
        <Text style={{ fontFamily: Fonts.lexend.bold, color: short ? Colors.red : colors.text2 }}>₦{formatNaira(balance)}</Text>
      </Text>
      {short && (
        <TouchableOpacity onPress={() => router.push('/topup')} accessibilityRole="link">
          <Text style={[Type.label, { color: Colors.gold }]}>Add money</Text>
        </TouchableOpacity>
      )}
    </View>
  );
}

export function PrimaryButton({
  label, onPress, disabled, loading,
}: { label: string; onPress: () => void; disabled?: boolean; loading?: boolean }) {
  const { colors } = useTheme();
  return (
    <TouchableOpacity
      style={[btnStyles.btn, disabled ? { backgroundColor: colors.bg3 } : { backgroundColor: Colors.gold, ...Shadow.gold }]}
      onPress={onPress}
      disabled={disabled || loading}
      activeOpacity={0.88}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled, busy: !!loading }}
    >
      {loading
        ? <ActivityIndicator color="#000" />
        : <Text style={[Type.button, { color: disabled ? colors.text3 : '#000' }]}>{label}</Text>}
    </TouchableOpacity>
  );
}

const btnStyles = StyleSheet.create({
  btn: { borderRadius: 18, paddingVertical: 17, alignItems: 'center', justifyContent: 'center', minHeight: 58 },
});

// ─── Checkout: review → PIN → processing → result ─────────────────────────────

export type CheckoutResult = {
  ok: boolean;
  /** Shown when ok is false. */
  message?: string;
  reference?: string;
  /** Electricity prepaid token, if the provider returned one. */
  token?: string;
};

export type CheckoutSummary = {
  /** e.g. "MTN Airtime" */
  title: string;
  amount: number;
  media?: ReactNode;
  rows: { label: string; value: string }[];
  /** e.g. "SunCredits wallet" / "Bank transfer" */
  payWith: string;
  /** Wallet payments are PIN-protected (if the user has set a PIN) and show balance-after. */
  fromWallet: boolean;
  /** Label on the confirm button, defaults to "Pay ₦x". */
  confirmLabel?: string;
};

type Stage = 'idle' | 'review' | 'pin' | 'processing' | 'result';

export function useCheckout() {
  const [stage, setStage] = useState<Stage>('idle');
  const [result, setResult] = useState<CheckoutResult | null>(null);
  return {
    stage, result, setStage, setResult,
    open: () => { hapticConfirm(); setResult(null); setStage('review'); },
    close: () => { setStage('idle'); setResult(null); },
  };
}

export function Checkout({
  checkout, summary, balance, execute, onDone, onAgain,
}: {
  checkout: ReturnType<typeof useCheckout>;
  summary: CheckoutSummary | null;
  balance: number | null;
  /** Runs the payment. Return null if it navigated elsewhere (e.g. bank transfer flow). */
  execute: () => Promise<CheckoutResult | null>;
  /** Called after the user dismisses a successful result. */
  onDone: () => void;
  onAgain?: () => void;
}) {
  const { stage, setStage, setResult, result } = checkout;
  // Guards against a double-tap charging twice (state updates are async).
  const busy = useRef(false);

  async function run() {
    if (busy.current) return;
    busy.current = true;
    setStage('processing');
    let r: CheckoutResult | null;
    try {
      r = await execute();
    } catch {
      r = { ok: false, message: 'Something went wrong. Please try again.' };
    }
    busy.current = false;
    if (r === null) { checkout.close(); return; }
    r.ok ? hapticSuccess() : hapticError();
    setResult(r);
    setStage('result');
  }

  async function confirm() {
    if (busy.current || stage !== 'review') return;
    hapticConfirm();
    if (summary?.fromWallet) {
      const pin = await SecureStore.getItemAsync(TX_PIN_KEY).catch(() => null);
      if (pin) { setStage('pin'); return; }
    }
    run();
  }

  if (!summary) return null;

  const close = () => stage !== 'processing' && checkout.close();
  return (
    <Modal
      visible={stage !== 'idle'}
      transparent
      animationType="slide"
      onRequestClose={stage === 'result' ? () => { const ok = result?.ok; checkout.close(); if (ok) onDone(); } : close}
    >
      {stage === 'result' ? (
      <ResultScreen
        result={result}
        summary={summary}
        onDone={() => {
          const ok = result?.ok;
          checkout.close();
          if (ok) onDone();
        }}
        onRetry={() => setStage('review')}
        onAgain={onAgain ? () => { checkout.close(); onDone(); onAgain(); } : undefined}
      />
      ) : (
      <ReviewSheet
        processing={stage === 'processing'}
        summary={summary}
        balance={balance}
        onClose={close}
        onConfirm={confirm}
      />
      )}
      {/* Stacks over the review sheet (never opened while another modal is closing). */}
      <TransactionPinModal
        visible={stage === 'pin'}
        onSuccess={run}
        onCancel={() => setStage('review')}
      />
    </Modal>
  );
}

function ReviewSheet({
  processing, summary, balance, onClose, onConfirm,
}: {
  processing: boolean; summary: CheckoutSummary; balance: number | null;
  onClose: () => void; onConfirm: () => void;
}) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const s = sheet(colors);
  const after = summary.fromWallet && balance !== null ? balance - summary.amount : null;

  return (
      <View style={s.overlay}>
        <TouchableOpacity style={StyleSheet.absoluteFill} activeOpacity={1} onPress={onClose} accessibilityLabel="Close review" />
        <View style={[s.sheet, { paddingBottom: Math.max(insets.bottom, Space.lg) + Space.sm }]}>
          <View style={s.handle} />
          <Text style={[Type.label, { color: colors.text3, textAlign: 'center' }]}>Review payment</Text>

          <View style={s.hero}>
            {summary.media}
            <Text style={[Type.heading, { color: colors.text, marginTop: Space.md }]}>{summary.title}</Text>
            <Text style={[Type.display, { color: colors.text, marginTop: 4 }]}>
              <Text style={{ color: Colors.gold }}>₦</Text>{formatNaira(summary.amount)}
            </Text>
          </View>

          <View style={[s.card, { backgroundColor: colors.bg3 }]}>
            {summary.rows.map(r => <Row key={r.label} label={r.label} value={r.value} colors={colors} />)}
            <Row label="Fee" value="Free" colors={colors} valueColor={Colors.green} />
            <View style={[s.divider, { backgroundColor: colors.border }]} />
            <Row label="Pay with" value={summary.payWith} colors={colors} />
            {after !== null && (
              <Row
                label="Balance after"
                value={`₦${formatNaira(after)}`}
                colors={colors}
                valueColor={after < 0 ? Colors.red : undefined}
              />
            )}
          </View>

          <Text style={[Type.caption, { color: colors.text3, textAlign: 'center', marginBottom: Space.lg }]}>
            Check the details. Bill payments can’t be reversed once sent.
          </Text>

          <PrimaryButton
            label={summary.confirmLabel ?? `Pay ₦${formatNaira(summary.amount)}`}
            onPress={onConfirm}
            loading={processing}
            disabled={after !== null && after < 0}
          />
          {!processing && (
            <TouchableOpacity onPress={onClose} style={{ paddingVertical: Space.md, alignItems: 'center' }}>
              <Text style={[Type.label, { color: colors.text2 }]}>Edit details</Text>
            </TouchableOpacity>
          )}
        </View>
      </View>
  );
}

function Row({ label, value, colors, valueColor }: { label: string; value: string; colors: ThemeColors; valueColor?: string }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: Space.lg, paddingVertical: 7 }}>
      <Text style={[Type.caption, { color: colors.text3, fontSize: 13 }]}>{label}</Text>
      <Text style={[Type.label, { color: valueColor ?? colors.text, flexShrink: 1, textAlign: 'right' }]} numberOfLines={2}>{value}</Text>
    </View>
  );
}

const sheet = (colors: ThemeColors) => StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'flex-end' },
  sheet:   { backgroundColor: colors.card, borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingHorizontal: Space.xl, paddingTop: Space.md },
  handle:  { alignSelf: 'center', width: 40, height: 5, borderRadius: 3, backgroundColor: colors.bg4, marginBottom: Space.md },
  hero:    { alignItems: 'center', paddingVertical: Space.xl },
  card:    { borderRadius: Radius.lg, paddingHorizontal: Space.lg, paddingVertical: Space.sm, marginBottom: Space.lg },
  divider: { height: 1, marginVertical: Space.sm },
});

function ResultScreen({
  result, summary, onDone, onRetry, onAgain,
}: {
  result: CheckoutResult | null; summary: CheckoutSummary;
  onDone: () => void; onRetry: () => void; onAgain?: () => void;
}) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const pop = useRef(new Animated.Value(0)).current;
  const [copied, setCopied] = useState<string | null>(null);

  useEffect(() => {
    Animated.spring(pop, { toValue: 1, tension: 60, friction: 6, useNativeDriver: true }).start();
  }, []);

  if (!result) return null;
  const ok = result.ok;
  const tint = ok ? Colors.green : Colors.red;

  async function copy(label: string, text: string) {
    await Clipboard.setStringAsync(text).catch(() => {});
    hapticSelect();
    setCopied(label);
  }

  async function share() {
    const lines = [
      'SunPay receipt',
      summary.title,
      `Amount: ₦${formatNaira(summary.amount)}`,
      ...summary.rows.map(r => `${r.label}: ${r.value}`),
      result?.token ? `Token: ${result.token}` : '',
      result?.reference ? `Reference: ${result.reference}` : '',
      new Date().toLocaleString('en-NG'),
    ].filter(Boolean);
    Share.share({ message: lines.join('\n') }).catch(() => {});
  }

  return (
      <View style={[rs.root, { backgroundColor: colors.bg, paddingTop: insets.top + Space.xxl, paddingBottom: Math.max(insets.bottom, Space.lg) }]}>
        <ScrollView contentContainerStyle={{ alignItems: 'center', paddingHorizontal: Space.xl }}>
          <Animated.View style={[rs.badge, { backgroundColor: tint + '1F', transform: [{ scale: pop }] }]}>
            <View style={[rs.badgeInner, { backgroundColor: tint }]}>
              <Icon name={ok ? 'check' : 'x'} size={34} color="#fff" strokeWidth={3} />
            </View>
          </Animated.View>

          <Text style={[Type.title, { color: colors.text, marginTop: Space.xl, textAlign: 'center' }]}>
            {ok ? 'Payment successful' : 'Payment failed'}
          </Text>
          <Text style={[Type.body, { color: colors.text2, marginTop: Space.sm, textAlign: 'center' }]}>
            {ok ? summary.title : (result.message || 'Something went wrong. You have not been charged.')}
          </Text>
          <Text style={[Type.display, { color: colors.text, marginTop: Space.lg }]}>
            <Text style={{ color: Colors.gold }}>₦</Text>{formatNaira(summary.amount)}
          </Text>

          {ok && !!result.token && (
            <TouchableOpacity
              style={[rs.token, { backgroundColor: Colors.goldDim, borderColor: Colors.gold }]}
              onPress={() => copy('token', result.token!)}
              activeOpacity={0.8}
              accessibilityLabel={`Electricity token ${result.token}. Tap to copy.`}
            >
              <Text style={[Type.micro, { color: Colors.gold }]}>YOUR TOKEN · TAP TO COPY</Text>
              <Text style={[rs.tokenText, { color: colors.text }]} selectable>{result.token}</Text>
              {copied === 'token' && <Text style={[Type.caption, { color: Colors.green }]}>Copied</Text>}
            </TouchableOpacity>
          )}

          {ok && (
            <View style={[rs.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
              {summary.rows.map(r => <Row key={r.label} label={r.label} value={r.value} colors={colors} />)}
              <Row label="Paid with" value={summary.payWith} colors={colors} />
              {!!result.reference && (
                <TouchableOpacity onPress={() => copy('ref', result.reference!)} activeOpacity={0.7}>
                  <Row label={copied === 'ref' ? 'Reference · copied' : 'Reference · tap to copy'} value={result.reference} colors={colors} />
                </TouchableOpacity>
              )}
            </View>
          )}
        </ScrollView>

        <View style={{ paddingHorizontal: Space.xl, gap: Space.sm }}>
          {ok ? (
            <>
              <PrimaryButton label="Done" onPress={onDone} />
              <View style={{ flexDirection: 'row', gap: Space.sm }}>
                <SecondaryButton label="Share receipt" icon="share" onPress={share} colors={colors} />
                {onAgain && <SecondaryButton label="Buy again" icon="transfer" onPress={onAgain} colors={colors} />}
              </View>
            </>
          ) : (
            <>
              <PrimaryButton label="Try again" onPress={onRetry} />
              <SecondaryButton label="Close" onPress={onDone} colors={colors} />
            </>
          )}
        </View>
      </View>
  );
}

function SecondaryButton({ label, icon, onPress, colors }: { label: string; icon?: IconName; onPress: () => void; colors: ThemeColors }) {
  return (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={0.8}
      accessibilityRole="button"
      style={[rs.secondary, { borderColor: colors.border, backgroundColor: colors.card }]}
    >
      {icon && <Icon name={icon} size={15} color={colors.text} />}
      <Text style={[Type.label, { color: colors.text }]}>{label}</Text>
    </TouchableOpacity>
  );
}

const rs = StyleSheet.create({
  root:       { flex: 1 },
  badge:      { width: 104, height: 104, borderRadius: 52, alignItems: 'center', justifyContent: 'center' },
  badgeInner: { width: 72, height: 72, borderRadius: 36, alignItems: 'center', justifyContent: 'center' },
  token:      { alignSelf: 'stretch', alignItems: 'center', gap: 6, borderWidth: 1.5, borderStyle: 'dashed', borderRadius: Radius.lg, padding: Space.lg, marginTop: Space.xl },
  tokenText:  { fontFamily: Fonts.lexend.extraBold, fontSize: 22, letterSpacing: 2, textAlign: 'center' },
  card:       { alignSelf: 'stretch', borderRadius: Radius.lg, borderWidth: 1, paddingHorizontal: Space.lg, paddingVertical: Space.sm, marginTop: Space.xl },
  secondary:  { flex: 1, flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderRadius: Radius.full, paddingVertical: 14 },
});

// ─── Helpers ──────────────────────────────────────────────────────────────────

/** Pull a human-readable result out of the vtpass-bill edge function response. */
export function vtpassResult(raw: Record<string, any> | null | undefined, fallbackError: string): CheckoutResult {
  if (!raw) return { ok: false, message: fallbackError };
  if (raw.error) {
    const msg = String(raw.error);
    return {
      ok: false,
      message: msg.toLowerCase().includes('balance') ? "You don't have enough balance for this payment." : (msg || fallbackError),
    };
  }
  // vtpass-bill returns { ok, order_ref, request_id, data: <VTPass response> }
  const reference = String(raw.order_ref ?? raw.reference ?? raw.request_id ?? raw.data?.requestId ?? '') || undefined;
  const tokenRaw =
    raw.data?.token ?? raw.data?.mainToken ?? raw.data?.purchased_code ??
    raw.token ?? raw.purchased_code;
  const token = tokenRaw ? String(tokenRaw).replace(/^Token\s*:\s*/i, '').trim() : undefined;
  return { ok: true, reference, token };
}

export function phoneError(phone: string): string | undefined {
  const d = phone.replace(/\D/g, '');
  if (!d) return 'Enter a phone number.';
  if (d.length !== 11 || !d.startsWith('0')) return 'Use an 11-digit number starting with 0, e.g. 08012345678.';
  return undefined;
}
