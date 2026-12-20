import { createContext, useContext } from 'react';
import { Colors } from '../constants/theme';

type ThemeType = 'dark' | 'light';

interface ThemeContextType {
  theme: ThemeType;
  toggleTheme: () => void;
  colors: typeof Colors.dark;
  isDark: boolean;
}

export const ThemeContext = createContext<ThemeContextType>({
  theme: 'dark',
  toggleTheme: () => {},
  colors: Colors.dark,
  isDark: true,
});

export const useTheme = () => useContext(ThemeContext);