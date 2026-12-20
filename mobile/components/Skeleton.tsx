import { useEffect, useRef } from 'react';
import { Animated, DimensionValue, View, ViewStyle } from 'react-native';
import { useTheme } from '../hooks/useTheme';

type SkeletonProps = {
  width?: DimensionValue;
  height?: number;
  radius?: number;
  style?: ViewStyle;
};

// A single pulsing placeholder block. Shape it like the content that's
// loading (a line for text, a circle for an avatar/icon, etc.) rather than
// dropping a generic spinner over the whole screen.
export default function Skeleton({ width = '100%', height = 14, radius = 7, style }: SkeletonProps) {
  const { colors } = useTheme();
  const pulse = useRef(new Animated.Value(0.4)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 700, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0.4, duration: 700, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [pulse]);

  return (
    <Animated.View
      style={[
        { width, height, borderRadius: radius, backgroundColor: colors.bg4, opacity: pulse },
        style,
      ]}
    />
  );
}

// Common "list row" shape — icon/avatar + two text lines + a trailing value.
// Reused for transaction rows, QR code rows, payment rows, etc.
export function SkeletonRow({ style }: { style?: ViewStyle }) {
  return (
    <View style={[{ flexDirection: 'row', alignItems: 'center', gap: 12 }, style]}>
      <Skeleton width={38} height={38} radius={12} />
      <View style={{ flex: 1, gap: 6 }}>
        <Skeleton width="55%" height={10} radius={4} />
        <Skeleton width="35%" height={8} radius={4} />
      </View>
      <Skeleton width={50} height={10} radius={4} />
    </View>
  );
}
