import { Tabs } from 'expo-router';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { useTheme } from '../../hooks/useTheme';
import { useRole } from '../../hooks/useRole';
import { Colors, Fonts } from '../../constants/theme';
import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import Icon, { IconName } from '../../components/Icon';

const TAB_MAP: Record<string, { label: string; icon: IconName }> = {
  index:    { label: 'Home',     icon: 'home'     },
  history:  { label: 'History',  icon: 'history'  },
  services: { label: 'Services', icon: 'services' },
  card:     { label: 'My Card',  icon: 'card'     },
  merchant: { label: 'Merchant', icon: 'store'    },
  profile:  { label: 'Profile',  icon: 'profile'  },
};

const TAB_ORDER = ['index', 'history', 'services', 'card', 'merchant', 'profile'];

function CustomTabBar({ state, navigation }: BottomTabBarProps) {
  const { colors } = useTheme();
  const { role } = useRole();

  const visibleRoutes = state.routes
    .filter(r => TAB_MAP[r.name] && (r.name !== 'merchant' || role === 'merchant'))
    .sort((a, b) => TAB_ORDER.indexOf(a.name) - TAB_ORDER.indexOf(b.name));

  return (
    <View style={[s.bar, { backgroundColor: colors.nav, borderTopColor: colors.border }]}>
      {visibleRoutes.map((route) => {
        const tab = TAB_MAP[route.name];
        const focused = state.routes[state.index]?.name === route.name;
        const color = focused ? Colors.gold : colors.text3;

        return (
          <TouchableOpacity
            key={route.key}
            style={s.tab}
            onPress={() => { if (!focused) navigation.navigate(route.name); }}
            activeOpacity={0.7}
          >
            {focused && <View style={s.indicator} />}
            <Icon name={tab.icon} size={22} color={color} strokeWidth={focused ? 2.2 : 1.6} />
            <Text style={[s.label, { color }]}>{tab.label}</Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

const s = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    paddingTop: 12,
    paddingBottom: 30,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  tab: {
    flex: 1,
    alignItems: 'center',
    gap: 4,
    position: 'relative',
  },
  label: {
    fontFamily: Fonts.lexend.bold,
    fontSize: 9,
    letterSpacing: 0.2,
  },
  indicator: {
    position: 'absolute',
    top: -12,
    width: 24,
    height: 2.5,
    borderRadius: 2,
    backgroundColor: Colors.gold,
  },
});

export default function TabsLayout() {
  return (
    <Tabs
      tabBar={props => <CustomTabBar {...props} />}
      screenOptions={{ headerShown: false }}
    />
  );
}
