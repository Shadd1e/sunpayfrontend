// components/ErrorBoundary.tsx
//
// Wraps the app so an uncaught error during render (or in a React effect)
// shows a recoverable screen instead of silently unmounting everything.
//
// This is what a blank page used to look like: no ErrorBoundary existed
// anywhere in the tree, so any thrown error (e.g. calling a method on an
// undefined import) took the whole app down with it. In local dev that's
// masked by React Native's red-screen overlay, but a published EAS Update
// opened in Expo Go runs like production — no overlay, just a blank screen.
//
// This does NOT fix underlying bugs — it just makes them visible and
// recoverable instead of invisible.

import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView } from 'react-native';
import * as Updates from 'expo-updates';
import { Colors, Fonts, Radius } from '../constants/theme';
import { logger } from '../lib/logger';

interface Props {
  children: React.ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

export default class ErrorBoundary extends React.Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    // Log it. If you have Sentry or similar wired into `logger`, this is
    // the line that turns "app went blank, no idea why" into an actual
    // stack trace you can look up.
    logger.warn('[ErrorBoundary] Uncaught error:', error, info?.componentStack);
  }

  handleTryAgain = () => {
    this.setState({ hasError: false, error: null });
  };

  handleReload = async () => {
    try {
      // Re-fetches and applies the latest published update, then relaunches.
      // Most useful when the crash is caused by a bad published bundle and
      // a fixed one has since gone out.
      await Updates.reloadAsync();
    } catch (e) {
      logger.warn('[ErrorBoundary] Reload failed:', e);
      this.handleTryAgain();
    }
  };

  render() {
    if (this.state.hasError) {
      return (
        <View style={s.root}>
          <ScrollView contentContainerStyle={s.scroll}>
            <Text style={s.emoji}>⚠️</Text>
            <Text style={s.title}>Something went wrong</Text>
            <Text style={s.message}>
              {__DEV__
                ? this.state.error?.message ?? 'Unknown error'
                : "We hit a snag loading this screen. Try again, or reload the app if it keeps happening."}
            </Text>

            {__DEV__ && this.state.error?.stack ? (
              <ScrollView style={s.stackBox} horizontal>
                <Text style={s.stackText}>{this.state.error.stack}</Text>
              </ScrollView>
            ) : null}

            <TouchableOpacity style={s.btnPrimary} onPress={this.handleTryAgain} activeOpacity={0.85}>
              <Text style={s.btnPrimaryText}>Try Again</Text>
            </TouchableOpacity>

            <TouchableOpacity style={s.btnGhost} onPress={this.handleReload} activeOpacity={0.7}>
              <Text style={s.btnGhostText}>Reload App</Text>
            </TouchableOpacity>
          </ScrollView>
        </View>
      );
    }

    return this.props.children;
  }
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#0A0A0A' },
  scroll: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', padding: 32 },
  emoji: { fontSize: 40, marginBottom: 16 },
  title: {
    fontFamily: Fonts.lexend.extraBold,
    fontSize: 18,
    color: '#fff',
    marginBottom: 8,
    textAlign: 'center',
  },
  message: {
    fontFamily: Fonts.lexend.regular,
    fontSize: 13,
    color: '#999',
    textAlign: 'center',
    marginBottom: 20,
    lineHeight: 19,
  },
  stackBox: {
    maxHeight: 140,
    width: '100%',
    backgroundColor: '#151515',
    borderRadius: Radius.md,
    padding: 12,
    marginBottom: 20,
  },
  stackText: {
    fontFamily: 'Courier',
    fontSize: 12,
    color: '#e06c6c',
  },
  btnPrimary: {
    backgroundColor: Colors.gold,
    borderRadius: Radius.lg,
    paddingHorizontal: 32,
    paddingVertical: 15,
    marginBottom: 12,
  },
  btnPrimaryText: { fontFamily: Fonts.lexend.extraBold, fontSize: 14, color: '#000' },
  btnGhost: { paddingVertical: 10 },
  btnGhostText: { fontFamily: Fonts.lexend.regular, fontSize: 13, color: '#999' },
});
