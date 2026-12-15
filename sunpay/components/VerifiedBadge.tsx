import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Colors, Fonts } from '../constants/theme';
import Icon from './Icon';

type Props = {
  level?: 'email' | 'identity' | 'strong';
  compact?: boolean;
  showLabel?: boolean;
};

const COPY = {
  email: { label: 'Email verified', color: Colors.blue, bg: Colors.blueDim },
  identity: { label: 'Identity verified', color: Colors.green, bg: Colors.greenDim },
  strong: { label: 'Identity verified', color: Colors.green, bg: Colors.greenDim },
};

export default function VerifiedBadge({ level = 'identity', compact = false, showLabel = true }: Props) {
  const c = COPY[level];
  return (
    <View style={[s.wrap, { backgroundColor: c.bg }, compact && s.compact]}>
      <View style={[s.tick, { backgroundColor: c.color }]}>
        <Icon name="check" size={compact ? 8 : 9} color="#fff" strokeWidth={2.5} />
      </View>
      {showLabel && <Text style={[s.label, { color: c.color }, compact && s.compactLabel]}>{c.label}</Text>}
    </View>
  );
}

export function VerificationLevel({ emailVerified, bvnVerified, ninVerified }: { emailVerified?: boolean; bvnVerified?: boolean; ninVerified?: boolean }) {
  if (bvnVerified || ninVerified) return <VerifiedBadge level="identity" />;
  if (emailVerified) return <VerifiedBadge level="email" />;
  return null;
}

const s = StyleSheet.create({
  wrap: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 6, paddingHorizontal: 8, paddingVertical: 5, borderRadius: 999 },
  compact: { paddingHorizontal: 5, paddingVertical: 3, gap: 3 },
  tick: { width: 15, height: 15, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  label: { fontFamily: Fonts.lexend.semiBold, fontSize: 11 },
  compactLabel: { fontSize: 10 },
});
