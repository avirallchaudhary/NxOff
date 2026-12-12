import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { NxOffTheme, ThemeMode } from '@nxoff/design-system';
import { formatDeviceSummary } from '@nxoff/device-manager';
import type { NativeDeviceCapabilities } from '@nxoff/shared-types';

interface SettingsScreenProps {
  theme: NxOffTheme;
  themeMode: ThemeMode;
  onChangeTheme: (mode: ThemeMode) => void;
  activeModelName: string | null;
  capabilities: NativeDeviceCapabilities | null;
}

const THEME_OPTIONS: readonly { label: string; value: ThemeMode }[] = [
  { label: 'System', value: 'system' },
  { label: 'Light', value: 'light' },
  { label: 'Dark', value: 'dark' },
];

export function SettingsScreen({
  theme,
  themeMode,
  onChangeTheme,
  activeModelName,
  capabilities,
}: SettingsScreenProps) {
  const summary = capabilities ? formatDeviceSummary(capabilities) : null;

  return (
    <ScrollView
      style={[styles.screen, { backgroundColor: theme.background }]}
      contentContainerStyle={styles.content}
    >
      <Text style={[styles.pageTitle, { color: theme.textPrimary }]}>Settings</Text>

      <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
        <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>Appearance</Text>
        <View style={styles.themeRow}>
          {THEME_OPTIONS.map((opt) => {
            const selected = themeMode === opt.value;
            return (
              <Pressable
                key={opt.value}
                onPress={() => onChangeTheme(opt.value)}
                style={[
                  styles.themeChip,
                  {
                    backgroundColor: selected ? theme.accent : theme.surfaceElevated,
                    borderColor: selected ? theme.accent : theme.border,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.themeChipText,
                    { color: selected ? theme.accentText : theme.textPrimary },
                  ]}
                >
                  {opt.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
        <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>Active Model</Text>
        <Text style={[styles.body, { color: theme.textSecondary }]}>
          {activeModelName ?? 'No model currently loaded'}
        </Text>
      </View>

      <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
        <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>Device & Privacy</Text>
        {summary ? (
          <View style={styles.specList}>
            <Text style={[styles.body, { color: theme.textSecondary }]}>
              Device: {summary.deviceName}
            </Text>
            <Text style={[styles.body, { color: theme.textSecondary }]}>
              OS: {summary.androidLabel}
            </Text>
            <Text style={[styles.body, { color: theme.textSecondary }]}>
              Processor: {summary.socLabel}
            </Text>
            <Text style={[styles.body, { color: theme.textSecondary }]}>
              Installed RAM: {summary.installedRamLabel}
            </Text>
            <Text style={[styles.body, { color: theme.textSecondary }]}>
              Available RAM now: {summary.availableRamLabel}
            </Text>
            <Text style={[styles.body, { color: theme.textSecondary }]}>
              Internal storage: {summary.freeStorageLabel} free of {summary.totalStorageLabel}
            </Text>
          </View>
        ) : (
          <Text style={[styles.body, { color: theme.textSecondary }]}>
            Checking device capabilities...
          </Text>
        )}
        <Text style={[styles.body, { color: theme.textSecondary }]}>
          All AI conversations and chat history stay locally on your phone.
        </Text>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: 20, paddingTop: 52, paddingBottom: 32, gap: 14 },
  pageTitle: { fontSize: 24, fontWeight: '700', marginBottom: 4 },
  card: { borderWidth: 1, borderRadius: 14, padding: 16, gap: 10 },
  cardTitle: { fontSize: 16, fontWeight: '600' },
  specList: { gap: 4 },
  body: { fontSize: 14, lineHeight: 20 },
  themeRow: { flexDirection: 'row', gap: 10 },
  themeChip: {
    flex: 1,
    minHeight: 40,
    borderRadius: 10,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  themeChipText: { fontSize: 14, fontWeight: '500' },
});
