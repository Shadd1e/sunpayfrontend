// hooks/useEntrance.ts
// Opay-style spring entrance animation.
// Usage:
//   const { style } = useEntrance();               // whole screen
//   const { style } = useEntrance({ delay: 80 });  // staggered element

import { useEffect, useRef } from 'react';
import { Animated } from 'react-native';

interface EntranceOptions {
  delay?: number;       // ms before animation starts
  fromY?: number;       // starting translateY offset (default 28)
  fromScale?: number;   // starting scale (default 0.96)
}

export function useEntrance(opts: EntranceOptions = {}) {
  const { delay = 0, fromY = 28, fromScale = 0.96 } = opts;
  const opacity   = useRef(new Animated.Value(0)).current;
  const translateY = useRef(new Animated.Value(fromY)).current;
  const scale      = useRef(new Animated.Value(fromScale)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.timing(opacity, {
        toValue: 1, duration: 320, delay,
        useNativeDriver: true,
      }),
      Animated.spring(translateY, {
        toValue: 0, tension: 52, friction: 9, delay,
        useNativeDriver: true,
      }),
      Animated.spring(scale, {
        toValue: 1, tension: 52, friction: 9, delay,
        useNativeDriver: true,
      }),
    ]).start();
  }, []);

  return {
    style: { opacity, transform: [{ translateY }, { scale }] } as const,
  };
}

// Staggered entrance for a list of items — each item appears 45ms after the last.
export function useStaggeredEntrance(count: number, baseDelay = 0) {
  const anims = useRef(
    Array.from({ length: count }, () => ({
      opacity:    new Animated.Value(0),
      translateY: new Animated.Value(16),
    }))
  ).current;

  useEffect(() => {
    const animations = anims.map((a, i) =>
      Animated.parallel([
        Animated.timing(a.opacity,    { toValue: 1, duration: 260, delay: baseDelay + i * 45, useNativeDriver: true }),
        Animated.spring(a.translateY, { toValue: 0, tension: 60, friction: 9, delay: baseDelay + i * 45, useNativeDriver: true }),
      ])
    );
    Animated.parallel(animations).start();
  }, [count]);

  return anims.map(a => ({
    opacity: a.opacity,
    transform: [{ translateY: a.translateY }],
  }));
}

// Press feedback — scale down on press, spring back on release.
export function usePressScale(to = 0.95) {
  const scale = useRef(new Animated.Value(1)).current;
  const onPressIn  = () => Animated.spring(scale, { toValue: to,  tension: 200, friction: 10, useNativeDriver: true }).start();
  const onPressOut = () => Animated.spring(scale, { toValue: 1,   tension: 200, friction: 10, useNativeDriver: true }).start();
  return { scale, onPressIn, onPressOut };
}
