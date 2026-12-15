// supabase/functions/_shared/slack.ts
// SunPay Slack observability client.
// Requires SLACK_BOT_TOKEN in Supabase secrets.
// The bot must be a member of the target public channels.

type SlackChannel =
  | 'alerts'
  | 'users'
  | 'transactions'
  | 'providers'
  | 'admin'
  | 'dev';

type Level = 'info' | 'warn' | 'error';

const CHANNELS: Record<SlackChannel, string | undefined> = {
  alerts: Deno.env.get('SLACK_CHANNEL_ALERTS'),
  users: Deno.env.get('SLACK_CHANNEL_USERS'),
  transactions: Deno.env.get('SLACK_CHANNEL_TRANSACTIONS'),
  providers: Deno.env.get('SLACK_CHANNEL_PROVIDERS'),
  admin: Deno.env.get('SLACK_CHANNEL_ADMIN'),
  dev: Deno.env.get('SLACK_CHANNEL_DEV'),
};

function mask(value: unknown): unknown {
  if (typeof value !== 'string') return value;

  if (value.includes('@')) {
    const [name, domain] = value.split('@');
    return `${name.slice(0, 2)}•••@${domain}`;
  }

  if (value.length > 12) {
    return `${value.slice(0, 6)}••••${value.slice(-4)}`;
  }

  return value;
}

const SENSITIVE =
  /pass(word)?|otp|token|secret|api[_-]?key|authorization|cookie|bvn|nin|face|biometric|card(number)?|cvv|pin/i;

function sanitize(
  data: Record<string, unknown> | undefined,
): Record<string, unknown> {
  if (!data) return {};

  const out: Record<string, unknown> = {};

  for (const [key, value] of Object.entries(data)) {
    if (SENSITIVE.test(key)) continue;

    if (Array.isArray(value)) {
      out[key] = value.slice(0, 20).map(mask);
    } else if (value && typeof value === 'object') {
      out[key] = sanitize(value as Record<string, unknown>);
    } else {
      out[key] = mask(value);
    }
  }

  return out;
}

function channelFor(fn: string, step: string): SlackChannel {
  if (fn === 'admin-credit') return 'admin';

  if (
    fn.includes('webhook') ||
    fn.includes('vtpass') ||
    fn.includes('breet') ||
    fn.includes('flw-')
  ) {
    return 'providers';
  }

  if (
    [
      'transfer',
      'nfc-tap',
      'bill-quote',
      'bill-pay-suncredits',
      'initiate-topup',
      'breet-topup',
    ].includes(fn)
  ) {
    return 'transactions';
  }

  if (
    [
      'send-otp',
      'process-referral',
      'security-suspend',
      'observability-event',
    ].includes(fn)
  ) {
    return 'users';
  }

  if (step === 'uncaught_exception') return 'dev';

  return 'dev';
}

function shouldSendInfo(fn: string, step: string): boolean {
  if (fn === 'security-suspend' || fn === 'observability-event') {
    return true;
  }

  if (fn === 'send-otp') {
    return ['sent', 'otp_sent', 'completed'].includes(step);
  }

  if (fn === 'transfer') {
    return step === 'completed';
  }

  if (fn === 'nfc-tap') {
    return ['coins_deducted', 'seconds_pushed'].includes(step);
  }

  if (
    ['bill-pay-suncredits', 'breet-topup', 'initiate-topup'].includes(fn)
  ) {
    return ['completed', 'fulfilled', 'credited', 'success'].includes(step);
  }

  if (fn === 'bill-quote') {
    return step === 'order_created';
  }

  if (fn === 'process-referral') {
    return step === 'completed';
  }

  if (fn === 'admin-credit') {
    return [
      'credit_completed',
      'bulk_credit_completed',
      'god_mode_access_granted',
    ].includes(step);
  }

  if (fn.includes('webhook')) {
    return ['credited', 'pool_credited', 'fulfilled'].includes(step);
  }

  return false;
}

function emoji(level: Level): string {
  if (level === 'error') return '🔴';
  if (level === 'warn') return '🟠';
  return '🟢';
}

export async function sendSlackEvent(params: {
  fn: string;
  step: string;
  level: Level;
  order_ref?: string;
  user_id?: string;
  data?: Record<string, unknown>;
}) {
  const token = Deno.env.get('SLACK_BOT_TOKEN');

  if (!token) return;

  const primary = channelFor(params.fn, params.step);
  const targets: SlackChannel[] = [];

  if (
    params.level !== 'info' ||
    shouldSendInfo(params.fn, params.step)
  ) {
    targets.push(primary);
  }

  if (params.level === 'warn' || params.level === 'error') {
    targets.push('alerts');
  }

  const unique = [...new Set(targets)];
  const safeData = sanitize(params.data);

  const lines: string[] = [];

  lines.push(
    `${emoji(params.level)} *${params.fn} · ${params.step}*`,
  );

  if (params.user_id) {
    lines.push(
      `*User:* \`${params.user_id.slice(0, 8)}…\``,
    );
  }

  if (params.order_ref) {
    lines.push(
      `*Ref:* \`${params.order_ref}\``,
    );
  }

  if (Object.keys(safeData).length > 0) {
    lines.push(
      `*Details:* \`${JSON.stringify(safeData)}\``,
    );
  }

  const message = lines.join('\n');

  await Promise.all(
    unique.map(async (key) => {
      const channel = CHANNELS[key];

      if (!channel) return;

      try {
        await fetch('https://slack.com/api/chat.postMessage', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json; charset=utf-8',
          },
          body: JSON.stringify({
            channel,
            text: message,
          }),
        });
      } catch (_) {
        // Observability must never break a financial operation.
      }
    }),
  );
}