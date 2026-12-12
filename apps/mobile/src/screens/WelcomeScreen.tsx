import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { NxOffTheme } from '@nxoff/design-system';
import { NxOffLogo } from '../components/NxOffLogo';

interface WelcomeScreenProps {
  theme: NxOffTheme;
  onGetStarted: () => void;
}

export function WelcomeScreen({ theme, onGetStarted }: WelcomeScreenProps) {
  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <View style={styles.centerBlock}>
        <View style={[styles.logoWrap, { backgroundColor: theme.surfaceElevated, borderColor: theme.border }]}>
          <NxOffLogo size={56} tintColor={theme.textPrimary} />
        </View>
        <Text style={[styles.brand, { color: theme.textPrimary }]}>NxOff</Text>
        <Text style={[styles.headline, { color: theme.textPrimary }]}>
          Your AI. Your device. Your privacy.
        </Text>
        <Text style={[styles.subtitle, { color: theme.textSecondary }]}>
          Run AI conversations directly on your phone. No account required. Your chats stay on your device.
        </Text>
      </View>

      <Pressable
        onPress={onGetStarted}
        style={({ pressed }) => [
          styles.primaryBtn,
          { backgroundColor: theme.accent, opacity: pressed ? 0.85 : 1 },
        ]}
        accessibilityRole="button"
      >
        <Text style={[styles.primaryBtnText, { color: theme.accentText }]}>Get Started</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    paddingHorizontal: 28,
    paddingTop: 72,
    paddingBottom: 40,
    justifyContent: 'space-between',
  },
  centerBlock: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  logoWrap: {
    width: 96,
    height: 96,
    borderRadius: 24,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 20,
  },
  brand: {
    fontSize: 28,
    fontWeight: '700',
    letterSpacing: 0.4,
    marginBottom: 16,
  },
  headline: {
    fontSize: 20,
    fontWeight: '600',
    textAlign: 'center',
    marginBottom: 12,
  },
  subtitle: {
    fontSize: 15,
    lineHeight: 22,
    textAlign: 'center',
    maxWidth: 320,
  },
  primaryBtn: {
    minHeight: 52,
    borderRadius: 14,
    justifyContent: 'center',
    alignItems: 'center',
  },
  primaryBtnText: {
    fontSize: 16,
    fontWeight: '600',
  },
});
