import { useMemo } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { NxOffTheme } from '@nxoff/design-system';
import {
  evaluateCatalogue,
  formatBytes,
  getCompatibilityBadgeLabel,
  isCompatibilityRunnable,
  type CatalogueEntryWithMeta,
} from '@nxoff/model-manager';
import type { DownloadProgressEvent, NativeDeviceCapabilities } from '@nxoff/shared-types';
import { NxOffLogo } from '../components/NxOffLogo';

interface ModelSetupScreenProps {
  theme: NxOffTheme;
  capabilities: NativeDeviceCapabilities | null;
  downloadingModelId: string | null;
  downloadProgress: DownloadProgressEvent | null;
  errorMessage: string | null;
  onStartDownload: (entry: CatalogueEntryWithMeta) => void;
  onCancelDownload: () => void;
}

export function ModelSetupScreen({
  theme,
  capabilities,
  downloadingModelId,
  downloadProgress,
  errorMessage,
  onStartDownload,
  onCancelDownload,
}: ModelSetupScreenProps) {
  const evaluated = useMemo(
    () => (capabilities ? evaluateCatalogue(capabilities) : []),
    [capabilities]
  );

  const handleConfirmDownload = (entry: CatalogueEntryWithMeta) => {
    Alert.alert(
      'Download AI Model',
      `Download ${entry.displayName} (${formatBytes(entry.fileSizeBytes)}) to your phone? After downloading, NxOff works completely offline.`,
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Download', onPress: () => onStartDownload(entry) },
      ]
    );
  };

  return (
    <ScrollView
      style={[styles.screen, { backgroundColor: theme.background }]}
      contentContainerStyle={styles.content}
    >
      <View style={styles.header}>
        <NxOffLogo size={32} tintColor={theme.textPrimary} />
        <Text style={[styles.title, { color: theme.textPrimary }]}>Choose Your Offline Model</Text>
        <Text style={[styles.subtitle, { color: theme.textSecondary }]}>
          Models run privately on your phone. Download once over Wi-Fi or mobile data.
        </Text>
      </View>

      {errorMessage ? (
        <View style={[styles.banner, { backgroundColor: theme.surfaceElevated, borderColor: theme.danger }]}>
          <Text style={[styles.bannerText, { color: theme.danger }]}>{errorMessage}</Text>
        </View>
      ) : null}

      {evaluated.map(({ entry, compatibility }) => {
        const isDownloading = downloadingModelId === entry.id;
        const pct =
          downloadProgress && downloadProgress.progress >= 0
            ? Math.round(downloadProgress.progress * 100)
            : 0;
        const isIncompatible = !isCompatibilityRunnable(compatibility.verdict);
        const badgeColor =
          compatibility.verdict === 'compatible'
            ? theme.success
            : compatibility.verdict === 'compatible_with_limitations'
              ? theme.warning
              : theme.danger;

        return (
          <View
            key={entry.id}
            style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}
          >
            <View style={styles.cardTop}>
              <Text style={[styles.modelName, { color: theme.textPrimary }]}>{entry.displayName}</Text>
              <View style={[styles.badge, { backgroundColor: theme.surfaceElevated }]}>
                <Text style={[styles.badgeText, { color: badgeColor }]}>
                  {getCompatibilityBadgeLabel(compatibility.verdict)}
                </Text>
              </View>
            </View>

            <Text style={[styles.meta, { color: theme.textSecondary }]}>
              {entry.parameterSize} · {entry.quantization} · ~{formatBytes(entry.fileSizeBytes)} · {entry.languages}
            </Text>
            <Text style={[styles.desc, { color: theme.textPrimary }]}>{entry.description}</Text>
            <Text style={[styles.licence, { color: theme.textSecondary }]}>
              Licence: {entry.licenceName}
            </Text>

            {compatibility.reasons.length > 0 ? (
              <Text style={[styles.note, { color: theme.warning }]}>
                {compatibility.reasons[0]}
              </Text>
            ) : null}

            {isDownloading ? (
              <View style={styles.progressWrap}>
                <View style={[styles.progressTrack, { backgroundColor: theme.surfaceElevated }]}>
                  <View style={[styles.progressFill, { backgroundColor: theme.accent, width: `${pct}%` }]} />
                </View>
                <Text style={[styles.progressText, { color: theme.textSecondary }]}>
                  {downloadProgress
                    ? `${formatBytes(downloadProgress.bytesDownloaded)} / ${
                        downloadProgress.totalBytes > 0
                          ? formatBytes(downloadProgress.totalBytes)
                          : `~${formatBytes(entry.fileSizeBytes)}`
                      } (${pct}%)`
                    : 'Starting download...'}
                </Text>
                <Pressable
                  onPress={onCancelDownload}
                  style={[styles.secondaryBtn, { borderColor: theme.border }]}
                >
                  <Text style={[styles.secondaryBtnText, { color: theme.textPrimary }]}>Cancel</Text>
                </Pressable>
              </View>
            ) : (
              <Pressable
                disabled={isIncompatible || downloadingModelId !== null}
                onPress={() => handleConfirmDownload(entry)}
                style={({ pressed }) => [
                  styles.downloadBtn,
                  {
                    backgroundColor: isIncompatible ? theme.surfaceElevated : theme.accent,
                    opacity: pressed ? 0.85 : downloadingModelId !== null ? 0.5 : 1,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.downloadBtnText,
                    { color: isIncompatible ? theme.textSecondary : theme.accentText },
                  ]}
                >
                  {errorMessage ? 'Retry Download' : 'Download Model'}
                </Text>
              </Pressable>
            )}
          </View>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: 20, paddingTop: 56, paddingBottom: 40, gap: 16 },
  header: { alignItems: 'center', gap: 10, marginBottom: 8 },
  title: { fontSize: 22, fontWeight: '700', textAlign: 'center' },
  subtitle: { fontSize: 14, textAlign: 'center', lineHeight: 20 },
  banner: { borderWidth: 1, borderRadius: 12, padding: 12 },
  bannerText: { fontSize: 13, lineHeight: 18 },
  card: { borderWidth: 1, borderRadius: 16, padding: 16, gap: 10 },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  modelName: { fontSize: 17, fontWeight: '600', flex: 1 },
  badge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  badgeText: { fontSize: 12, fontWeight: '600' },
  meta: { fontSize: 13 },
  desc: { fontSize: 14, lineHeight: 20 },
  licence: { fontSize: 12 },
  note: { fontSize: 12, lineHeight: 17 },
  progressWrap: { gap: 8, marginTop: 4 },
  progressTrack: { height: 8, borderRadius: 4, overflow: 'hidden' },
  progressFill: { height: 8, borderRadius: 4 },
  progressText: { fontSize: 12 },
  downloadBtn: {
    minHeight: 46,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 4,
  },
  downloadBtnText: { fontSize: 15, fontWeight: '600' },
  secondaryBtn: {
    minHeight: 42,
    borderRadius: 10,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  secondaryBtnText: { fontSize: 14, fontWeight: '500' },
});
