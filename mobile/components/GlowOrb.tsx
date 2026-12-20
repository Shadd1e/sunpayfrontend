import { useEffect, useRef } from 'react';
import { Animated, StyleProp, ViewStyle } from 'react-native';
import Svg, { Defs, RadialGradient, Stop, Ellipse } from 'react-native-svg';
import { useTheme } from '../hooks/useTheme';

interface GlowOrbProps {
  size?: number;
  style?: StyleProp<ViewStyle>;
}

export default function GlowOrb({ size = 500, style }: GlowOrbProps) {
  const { isDark } = useTheme();
  const anim = useRef(new Animated.Value(0)).current;

  // Center color: stronger in light mode so it reads against the pale background
  const centerColor = isDark ? 'rgba(245,166,35,0.18)' : 'rgba(245,166,35,0.35)';

  useEffect(() => {
    Animated.loop(
      Animated.sequence([
        Animated.timing(anim, {
          toValue: 1,
          duration: 1750,
          useNativeDriver: true,
        }),
        Animated.timing(anim, {
          toValue: 0,
          duration: 1750,
          useNativeDriver: true,
        }),
      ])
    ).start();
  }, []);

  const opacity = anim.interpolate({ inputRange: [0, 1], outputRange: [0.4, 0.85] });
  const scale   = anim.interpolate({ inputRange: [0, 1], outputRange: [1.0, 1.2] });

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        { width: size, height: size, opacity, transform: [{ scale }] },
        style,
      ]}
    >
      <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <Defs>
          <RadialGradient id="glowGradient" cx="50%" cy="50%" r="50%">
            <Stop offset="0%" stopColor={centerColor} stopOpacity="1" />
            <Stop offset="70%" stopColor="transparent" stopOpacity="0" />
          </RadialGradient>
        </Defs>
        <Ellipse
          cx={size / 2}
          cy={size / 2}
          rx={size / 2}
          ry={size / 2}
          fill="url(#glowGradient)"
        />
      </Svg>
    </Animated.View>
  );
}
