import { Tabs } from 'expo-router';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { useTheme } from '../../hooks/useTheme';
import { Colors, Fonts } from '../../constants/theme';
import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';

const TABS = [
  {
    name: 'index',
    label: 'Home',
    icon: (active: boolean, color: string) => (
      <View style={{ alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ fontSize: 20, color }}>⌂</Text>
      </View>
    ),
  },
  {
    name: 'history',
    label: 'History',
    icon: (active: boolean, color: string) => (
      <View style={{ alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ fontSize: 18, color }}>☰</Text>
      </View>
    ),
  },
  {
    name: 'services',
    label: 'Services',
    icon: (active: boolean, color: string) => (
      <View style={{ alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ fontSize: 18, color }}>✦</Text>
      </View>
    ),
  },
  {
    name: 'card',
    label: 'My Card',
    icon: (active: boolean, color: string) => (
      <View style={{ alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ fontSize: 18, color }}>▬</Text>
      </View>
    ),
  },
  {
    name: 'profile',
    label: 'Profile',
    icon: (active: boolean, color: string) => (
      <View style={{ alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ fontSize: 18, color }}>◉</Text>
      </View>
    ),
  },
];

function CustomTabBar({ state, descriptors, navigation }: BottomTabBarProps) {
  const { colors, isDark } = useTheme();

  return (
    <View style={[tabStyles.bar, { backgroundColor: colors.nav, borderTopColor: colors.border }]}>
      {state.routes.map((route, index) => {
        const tab = TABS[index];
        const isFocused = state.index === index;
        const color = isFocused ? Colors.gold : colors.text3;

        return (
          <TouchableOpacity
            key={route.key}
            style={tabStyles.tab}
            onPress={() => {
              if (!isFocused) navigation.navigate(route.name);
            }}
            activeOpacity={0.7}
          >
            {tab?.icon(isFocused, color)}
            <Text style={[tabStyles.label, { color }]}>{tab?.label}</Text>
            {isFocused && <View style={tabStyles.dot} />}
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

const tabStyles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    paddingTop: 10,
    paddingBottom: 28,
    borderTopWidth: 1,
  },
  tab: {
    flex: 1,
    alignItems: 'center',
    gap: 4,
    position: 'relative',
  },
  label: {
    fontFamily: Fonts.lexend.bold,
    fontSize: 9.5,
    letterSpacing: 0.3,
  },
  dot: {
    position: 'absolute',
    bottom: -8,
    width: 20,
    height: 2,
    borderRadius: 2,
    backgroundColor: Colors.gold,
  },
});

export default function TabsLayout() {
  return (
    <Tabs
      tabBar={props => <CustomTabBar {...props} />}
      screenOptions={{ headerShown: false }}
    >
      <Tabs.Screen name="index" />
      <Tabs.Screen name="history" />
      <Tabs.Screen name="services" />
      <Tabs.Screen name="card" />
      <Tabs.Screen name="profile" />
    </Tabs>
  );
}
