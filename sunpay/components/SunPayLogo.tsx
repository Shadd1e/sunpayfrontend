import { Image, StyleSheet } from 'react-native';

interface SunPayLogoProps {
  variant?: 'dark' | 'light';
  width?: number;
  height?: number;
}

const LOGOS = {
  dark:  require('../assets/logo-dark.png'),
  light: require('../assets/logo-light.png'),
};

export default function SunPayLogo({ variant = 'dark', width = 80, height }: SunPayLogoProps) {
  const size = height ?? width;
  return (
    <Image
      source={LOGOS[variant]}
      style={{ width, height: size, borderRadius: size * 0.18 }}
      resizeMode="contain"
    />
  );
}
