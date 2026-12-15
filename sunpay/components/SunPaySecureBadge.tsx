import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { Colors, Fonts, Radius } from '../constants/theme';
import Icon from './Icon';

type Props = {
  onPress?: () => void;
  compact?: boolean;
  showLabel?: boolean;
};

export default function SunPaySecureBadge({ onPress, compact = false, showLabel = true }: Props) {
  return (
    <TouchableOpacity
      style={[s.wrap, compact && s.compact]}
      onPress={onPress}
      activeOpacity={0.7}
      hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
    >
      <View style={[s.iconDot, compact && s.iconDotCompact]}>
        <Icon name="shield" size={compact ? 9 : 10} color={Colors.blue} strokeWidth={2.5} />
      </View>
      {showLabel && (
        <Text style={[s.label, compact && s.compactLabel]} numberOfLines={1}>
          Secure
        </Text>
      )}
    </TouchableOpacity>
  );
}

const s = StyleSheet.create({
  wrap: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: Radius.full,
    backgroundColor: Colors.blueDim,
  },
  compact: {
    paddingHorizontal: 6,
    paddingVertical: 3,
    gap: 3,
  },
  iconDot: {
    width: 14,
    height: 14,
    borderRadius: 7,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconDotCompact: {
    width: 12,
    height: 12,
    borderRadius: 6,
  },
  label: {
    fontFamily: Fonts.lexend.semiBold,
    fontSize: 11,
    color: Colors.blue,
  },
  compactLabel: {
    fontSize: 10,
  },
});
