import { useMemo } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { NxOffTheme } from '@nxoff/design-system';
import { assessModelCompatibility } from '@nxoff/device-manager';
import {
  evaluateCatalogue,
  formatBytes,
  getCleanModelDisplayName,
  getCompatibilityBadgeLabel,
  isCompatibilityRunnable,
  type CatalogueEntryWithMeta,
} from '@nxoff/model-manager';
import type {
  DownloadProgressEvent,
  ImportedModelInfo,
  NativeDeviceCapabilities,
} from '@nxoff/shared-types';

interface ModelsScreenProps {
  theme: NxOffTheme;
  capabilities: NativeDeviceCapabilities | null;
  installedModels: ImportedModelInfo[];
  activeModelFilename: string | null;
  isBusy: boolean;
  downloadingModelId: string | null;
  downloadProgress: DownloadProgressEvent | null;
  errorMessage: string | null;
  onSelectModel: (model: ImportedModelInfo) => void;
  onDeleteModel: (model: ImportedModelInfo) => void;
  onDownloadModel: (entry: CatalogueEntryWithMeta) => void;
  onCancelDownload: () => void;
}

export function ModelsScreen({
  theme,
  capabilities,
  installedModels,
  activeModelFilename,
  isBusy,
  downloadingModelId,
  downloadProgress,
  errorMessage,
  onSelectModel,
  onDeleteModel,
  onDownloadModel,
  onCancelDownload,
}: ModelsScreenProps) {
  const installedFilenames = useMemo(
    () => new Set(installedModels.map((m) => m.filename)),
    [installedModels]
  );

  const catalogue = useMemo(
    () => (capabilities ? evaluateCatalogue(capabilities) : []),
    [capabilities]
  );

  const confirmDelete = (model: ImportedModelInfo) => {
    if (model.filename === activeModelFilename) {
      Alert.alert(
        'Model In Use',
        'This model is currently active. Switch to another model or wait until idle before deleting.'
      );
      return;
    }
    Alert.alert('Delete Model', `Remove ${model.filename} from your phone?`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => onDeleteModel(model) },
    ]);
  };

  const confirmDownload = (entry: CatalogueEntryWithMeta) => {
    Alert.alert(
      'Download AI Model',
      `Download ${entry.displayName} (${formatBytes(entry.fileSizeBytes)}) to your phone?`,
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Download', onPress: () => onDownloadModel(entry) },
      ]
    );
  };

  return (
    <ScrollView
      style={[styles.screen, { backgroundColor: theme.background }]}
      contentContainerStyle={styles.content}
    >
      <Text style={[styles.pageTitle, { color: theme.textPrimary }]}>Models</Text>

      {errorMessage ? (
        <View style={[styles.banner, { backgroundColor: theme.surfaceElevated, borderColor: theme.danger }]}>
          <Text style={[styles.bannerText, { color: theme.danger }]}>{errorMessage}</Text>
        </View>
      ) : null}

      <Text style={[styles.sectionTitle, { color: theme.textSecondary }]}>Installed on Device</Text>
      {installedModels.length === 0 ? (
        <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <Text style={[styles.emptyText, { color: theme.textSecondary }]}>
            No models installed yet. Download a model below to start chatting offline.
          </Text>
        </View>
      ) : (
        installedModels.map((model) => {
          const isActive = model.filename === activeModelFilename;
          const compat = capabilities
            ? assessModelCompatibility(capabilities, {
                fileSizeBytes: model.sizeBytes,
                metadata: model.metadata,
              })
            : null;
          return (
            <View
              key={model.id}
              style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}
            >
              <View style={styles.rowBetween}>
                <Text style={[styles.modelTitle, { color: theme.textPrimary }]}>
                  {getCleanModelDisplayName(model.filename, model.metadata.modelName) ?? model.filename}
                </Text>
                {isActive ? (
                  <View style={[styles.badge, { backgroundColor: theme.surfaceElevated }]}>
                    <Text style={[styles.badgeText, { color: theme.accent }]}>Active</Text>
                  </View>
                ) : null}
              </View>
              <Text style={[styles.meta, { color: theme.textSecondary }]}>
                {formatBytes(model.sizeBytes)}
                {compat ? ` · ${getCompatibilityBadgeLabel(compat.verdict)}` : ''}
              </Text>
              {compat && compat.reasons.length > 0 ? (
                <Text style={[styles.meta, { color: isCompatibilityRunnable(compat.verdict) ? theme.warning : theme.danger }]}>
                  {compat.reasons[0]}
                </Text>
              ) : null}
              <View style={styles.actions}>
                {!isActive ? (
                  <Pressable
                    disabled={isBusy}
                    onPress={() => onSelectModel(model)}
                    style={[styles.primaryBtn, { backgroundColor: theme.accent, opacity: isBusy ? 0.5 : 1 }]}
                  >
                    <Text style={[styles.primaryBtnText, { color: theme.accentText }]}>Use Model</Text>
                  </Pressable>
                ) : null}
                <Pressable
                  disabled={isBusy || isActive}
                  onPress={() => confirmDelete(model)}
                  style={[
                    styles.outlineBtn,
                    { borderColor: theme.border, opacity: isBusy || isActive ? 0.45 : 1 },
                  ]}
                >
                  <Text style={[styles.outlineBtnText, { color: theme.danger }]}>Delete</Text>
                </Pressable>
              </View>
            </View>
          );
        })
      )}

      <Text style={[styles.sectionTitle, { color: theme.textSecondary }]}>Available Catalogue</Text>
      {catalogue.map(({ entry, compatibility }) => {
        const alreadyInstalled = installedFilenames.has(entry.filename);
        const isDownloading = downloadingModelId === entry.id;
        const runnable = isCompatibilityRunnable(compatibility.verdict);
        const pct =
          downloadProgress && downloadProgress.progress >= 0
            ? Math.round(downloadProgress.progress * 100)
            : 0;
        return (
          <View
            key={entry.id}
            style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}
          >
            <View style={styles.rowBetween}>
              <Text style={[styles.modelTitle, { color: theme.textPrimary }]}>{entry.displayName}</Text>
              <Text
                style={[
                  styles.meta,
                  {
                    color:
                      compatibility.verdict === 'compatible'
                        ? theme.success
                        : runnable
                          ? theme.warning
                          : theme.danger,
                  },
                ]}
              >
                {getCompatibilityBadgeLabel(compatibility.verdict)}
              </Text>
            </View>
            <Text style={[styles.meta, { color: theme.textSecondary }]}>
              {entry.parameterSize} · {entry.quantization} · ~{formatBytes(entry.fileSizeBytes)} · {entry.languages} · {entry.licenceName}
            </Text>
            <Text style={[styles.desc, { color: theme.textPrimary }]}>{entry.description}</Text>
            {compatibility.reasons.length > 0 ? (
              <Text style={[styles.meta, { color: runnable ? theme.warning : theme.danger }]}>
                {compatibility.reasons[0]}
              </Text>
            ) : null}
            {isDownloading ? (
              <View style={styles.progressWrap}>
                <View style={[styles.progressTrack, { backgroundColor: theme.surfaceElevated }]}>
                  <View style={[styles.progressFill, { backgroundColor: theme.accent, width: `${pct}%` }]} />
                </View>
                <Text style={[styles.meta, { color: theme.textSecondary }]}>
                  {downloadProgress
                    ? `${formatBytes(downloadProgress.bytesDownloaded)} (${pct}%)`
                    : 'Downloading...'}
                </Text>
                <Pressable
                  onPress={onCancelDownload}
                  style={[styles.outlineBtn, { borderColor: theme.border }]}
                >
                  <Text style={[styles.outlineBtnText, { color: theme.textPrimary }]}>Cancel</Text>
                </Pressable>
              </View>
            ) : (
              <Pressable
                disabled={alreadyInstalled || !runnable || downloadingModelId !== null}
                onPress={() => confirmDownload(entry)}
                style={[
                  styles.primaryBtn,
                  {
                    backgroundColor: alreadyInstalled || !runnable ? theme.surfaceElevated : theme.accent,
                    opacity:
                      alreadyInstalled || !runnable || downloadingModelId !== null
                        ? 0.6
                        : 1,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.primaryBtnText,
                    { color: alreadyInstalled || !runnable ? theme.textSecondary : theme.accentText },
                  ]}
                >
                  {alreadyInstalled ? 'Installed' : !runnable ? getCompatibilityBadgeLabel(compatibility.verdict) : 'Download'}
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
  content: { padding: 20, paddingTop: 52, paddingBottom: 32, gap: 12 },
  pageTitle: { fontSize: 24, fontWeight: '700', marginBottom: 4 },
  sectionTitle: { fontSize: 13, fontWeight: '600', textTransform: 'uppercase', marginTop: 8 },
  banner: { borderWidth: 1, borderRadius: 12, padding: 12 },
  bannerText: { fontSize: 13 },
  card: { borderWidth: 1, borderRadius: 14, padding: 14, gap: 8 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  modelTitle: { fontSize: 16, fontWeight: '600', flex: 1 },
  badge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  badgeText: { fontSize: 12, fontWeight: '600' },
  meta: { fontSize: 13 },
  desc: { fontSize: 14, lineHeight: 20 },
  emptyText: { fontSize: 14, lineHeight: 20 },
  actions: { flexDirection: 'row', gap: 10, marginTop: 4 },
  primaryBtn: {
    minHeight: 42,
    paddingHorizontal: 16,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
  },
  primaryBtnText: { fontSize: 14, fontWeight: '600' },
  outlineBtn: {
    minHeight: 42,
    paddingHorizontal: 14,
    borderRadius: 10,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  outlineBtnText: { fontSize: 14, fontWeight: '500' },
  progressWrap: { gap: 8, marginTop: 4 },
  progressTrack: { height: 8, borderRadius: 4, overflow: 'hidden' },
  progressFill: { height: 8, borderRadius: 4 },
});
