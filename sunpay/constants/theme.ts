export const Colors = {
  gold: '#F5A623',
  goldLight: '#FFD180',
  goldDim: 'rgba(245,166,35,0.12)',
  goldDim2: 'rgba(245,166,35,0.05)',
  navy: '#14213D',
  navySoft: '#1D2E4F',
  blue: '#4F7CFF',
  blueDim: 'rgba(79,124,255,0.12)',
  green: '#20B26B',
  greenDim: 'rgba(32,178,107,0.12)',
  amber: '#E89A16',
  amberDim: 'rgba(232,154,22,0.12)',
  red: '#E5484D',
  redDim: 'rgba(229,72,77,0.12)',

  dark: {
    bg: '#080B11',
    bg2: '#0D111A',
    bg3: '#131925',
    bg4: '#1A2230',
    text: '#F5F7FA',
    text2: '#A5ADBB',
    text3: '#697386',
    border: 'rgba(255,255,255,0.075)',
    card: '#101620',
    nav: '#0A0E15',
  },

  light: {
    bg: '#F7F8FA',
    bg2: '#F0F2F5',
    bg3: '#E9EDF2',
    bg4: '#DDE3EA',
    text: '#101828',
    text2: '#667085',
    text3: '#98A2B3',
    border: 'rgba(16,24,40,0.075)',
    card: '#FFFFFF',
    nav: '#FFFFFF',
  },
};

export const Fonts = {
  lexend: {
    light: 'Lexend_300Light',
    regular: 'Lexend_400Regular',
    medium: 'Lexend_500Medium',
    semiBold: 'Lexend_600SemiBold',
    bold: 'Lexend_700Bold',
    extraBold: 'Lexend_800ExtraBold',
  },
  mono: 'DM_Mono',
};

/**
 * Type scale — use these instead of picking font sizes per screen.
 * Nothing in the app should go below `micro` (11px); body copy is 15px.
 */
export const Type = {
  display:  { fontFamily: Fonts.lexend.extraBold, fontSize: 34, letterSpacing: -1 },
  title:    { fontFamily: Fonts.lexend.extraBold, fontSize: 22, letterSpacing: -0.5 },
  heading:  { fontFamily: Fonts.lexend.bold,      fontSize: 17, letterSpacing: -0.2 },
  body:     { fontFamily: Fonts.lexend.regular,   fontSize: 15 },
  bodyBold: { fontFamily: Fonts.lexend.semiBold,  fontSize: 15 },
  label:    { fontFamily: Fonts.lexend.semiBold,  fontSize: 13 },
  caption:  { fontFamily: Fonts.lexend.regular,   fontSize: 12, lineHeight: 17 },
  micro:    { fontFamily: Fonts.lexend.semiBold,  fontSize: 11 },
  button:   { fontFamily: Fonts.lexend.extraBold, fontSize: 15, letterSpacing: 0.2 },
} as const;

export const Space = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 28,
} as const;

/** Format a naira amount with kobo: 12500.5 → "12,500.50". */
export function formatNaira(n: number | null | undefined, opts?: { kobo?: boolean }): string {
  if (n === null || n === undefined || isNaN(n)) return '—';
  const kobo = opts?.kobo ?? true;
  return n.toLocaleString('en-NG', {
    minimumFractionDigits: kobo ? 2 : 0,
    maximumFractionDigits: kobo ? 2 : 0,
  });
}

export const Radius = {
  sm: 10,
  md: 14,
  lg: 18,
  xl: 24,
  full: 100,
};

export const Shadow = {
  card: {
    shadowColor: '#101828',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.08,
    shadowRadius: 22,
    elevation: 5,
  },
  gold: {
    shadowColor: '#F5A623',
    shadowOffset: { width: 0, height: 7 },
    shadowOpacity: 0.22,
    shadowRadius: 16,
    elevation: 7,
  },
};
