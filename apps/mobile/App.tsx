import { StatusBar } from 'expo-status-bar';
import { type ComponentRef, useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  AppState,
  Keyboard,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  useColorScheme,
  View,
} from 'react-native';
import {
  clearConversationMessages,
  createConversation,
  deleteConversation,
  getMessages,
  getPreference,
  listConversations,
  saveMessage,
  setPreference,
  updateConversationTitle,
} from '@nxoff/database';
import { resolveTheme, type ThemeMode } from '@nxoff/design-system';
import { assessModelCompatibility, normalizeDeviceCapabilities } from '@nxoff/device-manager';
import {
  getCleanModelDisplayName,
  isCompatibilityRunnable,
  toFriendlyModelError,
  type CatalogueEntryWithMeta,
} from '@nxoff/model-manager';
import { localAIEngine } from '@nxoff/native-llama';
import type {
  ChatMessage,
  Conversation,
  DownloadProgressEvent,
  ImportedModelInfo,
  NativeDeviceCapabilities,
} from '@nxoff/shared-types';
import { buildPromptMessages, DEFAULT_GENERATION_OPTIONS } from './src/chatConfig';
import { NxOffLogo } from './src/components/NxOffLogo';
import { ChatScreen } from './src/screens/ChatScreen';
import { HistoryScreen } from './src/screens/HistoryScreen';
import { ModelsScreen } from './src/screens/ModelsScreen';
import { ModelSetupScreen } from './src/screens/ModelSetupScreen';
import { SettingsScreen } from './src/screens/SettingsScreen';
import { WelcomeScreen } from './src/screens/WelcomeScreen';

type AppFlow = 'booting' | 'welcome' | 'setup' | 'main';
type TabKey = 'chat' | 'models' | 'history' | 'settings';

const PREF_ONBOARDED = 'onboarding_completed';
const PREF_ACTIVE_MODEL = 'active_model_filename';
const PREF_THEME = 'theme_mode';

function makeId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

export default function App() {
  const systemScheme = useColorScheme();
  const [themeMode, setThemeMode] = useState<ThemeMode>('system');
  const theme = resolveTheme(themeMode, systemScheme);

  const [flow, setFlow] = useState<AppFlow>('booting');
  const [tab, setTab] = useState<TabKey>('chat');

  const [capabilities, setCapabilities] = useState<NativeDeviceCapabilities | null>(null);
  const [installedModels, setInstalledModels] = useState<ImportedModelInfo[]>([]);
  const [activeModel, setActiveModel] = useState<ImportedModelInfo | null>(null);
  const [isModelReady, setIsModelReady] = useState(false);
  const [isLoadingModel, setIsLoadingModel] = useState(false);

  const [downloadingModelId, setDownloadingModelId] = useState<string | null>(null);
  const [downloadProgress, setDownloadProgress] = useState<DownloadProgressEvent | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [isGenerating, setIsGenerating] = useState(false);
  const [streamingText, setStreamingText] = useState('');

  const [keyboardPadding, setKeyboardPadding] = useState(0);
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  const rootRef = useRef<ComponentRef<typeof View>>(null);
  const rootBottomYRef = useRef<number | null>(null);

  const isGeneratingRef = useRef(false);
  isGeneratingRef.current = isGenerating;
  const streamTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const streamBufferRef = useRef('');

  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';

    const showSub = Keyboard.addListener(showEvent, (event) => {
      setKeyboardOpen(true);
      const bottomY = rootBottomYRef.current;
      if (bottomY !== null && event.endCoordinates?.screenY > 0) {
        const overlap = Math.max(0, bottomY - event.endCoordinates.screenY);
        setKeyboardPadding(overlap);
      } else {
        setKeyboardPadding(event.endCoordinates?.height ?? 0);
      }
    });

    const hideSub = Keyboard.addListener(hideEvent, () => {
      setKeyboardOpen(false);
      setKeyboardPadding(0);
    });

    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  const loadSelectedModel = useCallback(
    async (model: ImportedModelInfo, fallbackCaps: NativeDeviceCapabilities) => {
      setErrorMessage(null);
      try {
        const liveCaps = await localAIEngine.getDeviceCapabilities().catch(() => fallbackCaps);
        setCapabilities(liveCaps);

        const compat = assessModelCompatibility(liveCaps, {
          fileSizeBytes: model.sizeBytes,
          metadata: model.metadata,
        });
        if (!isCompatibilityRunnable(compat.verdict)) {
          setErrorMessage(
            compat.reasons[0] ?? 'This model cannot be loaded safely on your device right now.'
          );
          return;
        }

        setIsLoadingModel(true);
        setIsModelReady(false);
        await localAIEngine.initialize();
        const status = await localAIEngine.getStatus();
        if (status.state === 'ready' || status.state === 'error') {
          await localAIEngine.unloadModel();
        }
        const norm = normalizeDeviceCapabilities(liveCaps);
        const contextLength = Math.min(compat.recommendedContextLength, norm.recommendedMaxContext);
        await localAIEngine.loadModel(model.path, {
          contextLength,
          threads: compat.recommendedThreads,
          useMmap: true,
        });
        setActiveModel(model);
        setIsModelReady(true);
        setPreference(PREF_ACTIVE_MODEL, model.filename);
      } catch (err) {
        setIsModelReady(false);
        setErrorMessage(toFriendlyModelError(err));
      } finally {
        setIsLoadingModel(false);
      }
    },
    []
  );

  useEffect(() => {
    const bootstrap = async () => {
      try {
        const savedTheme = getPreference(PREF_THEME) as ThemeMode | null;
        if (savedTheme === 'light' || savedTheme === 'dark' || savedTheme === 'system') {
          setThemeMode(savedTheme);
        }

        const [caps, models] = await Promise.all([
          localAIEngine.getDeviceCapabilities(),
          localAIEngine.listImportedModels(),
        ]);
        setCapabilities(caps);
        setInstalledModels(models);

        const convs = listConversations();
        setConversations(convs);
        if (convs.length > 0) {
          setActiveConversationId(convs[0].id);
          setMessages(getMessages(convs[0].id));
        }

        const onboarded = getPreference(PREF_ONBOARDED) === '1';
        const validModels = models.filter((m) => m.metadata.valid);

        if (!onboarded && validModels.length === 0) {
          setFlow('welcome');
          return;
        }

        if (validModels.length === 0) {
          setFlow('setup');
          return;
        }

        const savedFilename = getPreference(PREF_ACTIVE_MODEL);
        const chosen = validModels.find((m) => m.filename === savedFilename) ?? validModels[0];
        setFlow('main');
        setTab('chat');
        await loadSelectedModel(chosen, caps);
      } catch (err) {
        setErrorMessage(toFriendlyModelError(err));
        setFlow('welcome');
      }
    };

    void bootstrap();
  }, [loadSelectedModel]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState !== 'active' && isGeneratingRef.current) {
        void localAIEngine.stopGeneration();
      }
    });
    return () => sub.remove();
  }, []);

  const handleChangeTheme = (mode: ThemeMode) => {
    setThemeMode(mode);
    setPreference(PREF_THEME, mode);
  };

  const handleStartDownload = async (entry: CatalogueEntryWithMeta) => {
    if (!capabilities) return;
    setErrorMessage(null);
    setDownloadingModelId(entry.id);
    setDownloadProgress(null);

    try {
      const imported = await localAIEngine.downloadModel(
        entry.id,
        entry.downloadUrl,
        entry.filename,
        entry.sha256,
        (ev) => setDownloadProgress(ev)
      );
      const updated = await localAIEngine.listImportedModels();
      setInstalledModels(updated);
      setPreference(PREF_ONBOARDED, '1');

      if (!activeModel) {
        setFlow('main');
        setTab('chat');
        await loadSelectedModel(imported, capabilities);
      } else {
        Alert.alert(
          'Model Ready',
          `${entry.displayName} has been downloaded and verified. Do you want to switch to it now?`,
          [
            { text: 'Keep Current', style: 'cancel' },
            {
              text: 'Switch Model',
              onPress: () => {
                setTab('chat');
                void loadSelectedModel(imported, capabilities);
              },
            },
          ]
        );
      }
    } catch (err) {
      setErrorMessage(toFriendlyModelError(err));
    } finally {
      setDownloadingModelId(null);
      setDownloadProgress(null);
    }
  };

  const handleDeleteModel = async (model: ImportedModelInfo) => {
    setErrorMessage(null);
    try {
      await localAIEngine.deleteImportedModel(model.filename);
      const updated = await localAIEngine.listImportedModels();
      setInstalledModels(updated);
      if (updated.length === 0) {
        setActiveModel(null);
        setIsModelReady(false);
        setFlow('setup');
      }
    } catch (err) {
      setErrorMessage(toFriendlyModelError(err));
    }
  };

  const ensureConversation = (): string => {
    if (activeConversationId) return activeConversationId;
    const conv = createConversation(makeId('conv'), 'New Chat', activeModel?.id ?? 'local');
    setConversations((prev) => [conv, ...prev]);
    setActiveConversationId(conv.id);
    return conv.id;
  };

  const runGeneration = async (convId: string, historyForModel: ChatMessage[]) => {
    setIsGenerating(true);
    setStreamingText('');
    streamBufferRef.current = '';
    setErrorMessage(null);

    try {
      const promptMessages = buildPromptMessages(historyForModel);
      const result = await localAIEngine.generate(
        promptMessages,
        DEFAULT_GENERATION_OPTIONS,
        (tok) => {
          streamBufferRef.current += tok;
          if (!streamTimerRef.current) {
            streamTimerRef.current = setTimeout(() => {
              streamTimerRef.current = null;
              setStreamingText(streamBufferRef.current);
            }, 50);
          }
        }
      );

      if (streamTimerRef.current) {
        clearTimeout(streamTimerRef.current);
        streamTimerRef.current = null;
      }

      const finalContent = result.text.trim() || streamBufferRef.current.trim();
      if (finalContent) {
        const aiMsg: ChatMessage = {
          id: makeId('msg'),
          conversationId: convId,
          role: 'assistant',
          content: finalContent,
          createdAt: Date.now(),
          tokensPerSecond: result.tokensPerSecond,
        };
        saveMessage(aiMsg);
        setMessages((prev) => [...prev, aiMsg]);
        setConversations(listConversations());
      }
    } catch (err) {
      setErrorMessage(toFriendlyModelError(err));
    } finally {
      if (streamTimerRef.current) {
        clearTimeout(streamTimerRef.current);
        streamTimerRef.current = null;
      }
      setIsGenerating(false);
      setStreamingText('');
    }
  };

  const handleSend = async (text: string) => {
    if (isGenerating || !isModelReady) return;
    const convId = ensureConversation();
    const userMsg: ChatMessage = {
      id: makeId('msg'),
      conversationId: convId,
      role: 'user',
      content: text,
      createdAt: Date.now(),
    };

    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    saveMessage(userMsg);
    if (messages.length === 0) {
      updateConversationTitle(convId, text.slice(0, 42));
    }
    setConversations(listConversations());
    await runGeneration(convId, nextHistory);
  };

  const handleRetryLast = async () => {
    if (isGenerating || !isModelReady || !activeConversationId || messages.length === 0) return;
    const last = messages[messages.length - 1];
    const trimmed = last.role === 'assistant' ? messages.slice(0, -1) : messages;
    if (trimmed.length === 0) return;
    setMessages(trimmed);
    await runGeneration(activeConversationId, trimmed);
  };

  const handleNewChat = () => {
    if (isGenerating) return;
    const conv = createConversation(makeId('conv'), 'New Chat', activeModel?.id ?? 'local');
    setConversations((prev) => [conv, ...prev]);
    setActiveConversationId(conv.id);
    setMessages([]);
  };

  const handleClearChat = () => {
    if (!activeConversationId || isGenerating) return;
    clearConversationMessages(activeConversationId);
    setMessages([]);
  };

  const cleanModelName = getCleanModelDisplayName(
    activeModel?.filename,
    activeModel?.metadata.modelName
  );

  if (flow === 'booting') {
    return (
      <View style={[styles.bootScreen, { backgroundColor: theme.background }]}>
        <NxOffLogo size={52} tintColor={theme.textPrimary} />
        <ActivityIndicator size="small" color={theme.accent} style={{ marginTop: 18 }} />
        <StatusBar style={theme.isDark ? 'light' : 'dark'} />
      </View>
    );
  }

  if (flow === 'welcome') {
    return (
      <>
        <WelcomeScreen
          theme={theme}
          onGetStarted={() => {
            setPreference(PREF_ONBOARDED, '1');
            setFlow('setup');
          }}
        />
        <StatusBar style={theme.isDark ? 'light' : 'dark'} />
      </>
    );
  }

  if (flow === 'setup') {
    return (
      <>
        <ModelSetupScreen
          theme={theme}
          capabilities={capabilities}
          downloadingModelId={downloadingModelId}
          downloadProgress={downloadProgress}
          errorMessage={errorMessage}
          onStartDownload={handleStartDownload}
          onCancelDownload={() => void localAIEngine.cancelModelDownload()}
        />
        <StatusBar style={theme.isDark ? 'light' : 'dark'} />
      </>
    );
  }

  const hideTabBar = keyboardOpen && tab === 'chat';

  return (
    <View
      ref={rootRef}
      onLayout={() => {
        if (!keyboardOpen) {
          rootRef.current?.measureInWindow((_x: number, y: number, _w: number, h: number) => {
            rootBottomYRef.current = y + h;
          });
        }
      }}
      style={[
        styles.mainWrap,
        { backgroundColor: theme.background, paddingBottom: keyboardPadding },
      ]}
    >
      <View style={styles.screenArea}>
        {tab === 'chat' ? (
          <ChatScreen
            theme={theme}
            activeModelName={cleanModelName}
            isModelReady={isModelReady}
            isLoadingModel={isLoadingModel}
            isGenerating={isGenerating}
            keyboardOpen={keyboardOpen}
            messages={messages}
            streamingText={streamingText}
            errorMessage={errorMessage}
            onSend={(text) => void handleSend(text)}
            onStop={() => void localAIEngine.stopGeneration()}
            onCopy={(text) => void localAIEngine.copyToClipboard(text)}
            onRetryLast={() => void handleRetryLast()}
            onNewChat={handleNewChat}
            onClearChat={handleClearChat}
            onGoToModels={() => setTab('models')}
          />
        ) : null}

        {tab === 'models' ? (
          <ModelsScreen
            theme={theme}
            capabilities={capabilities}
            installedModels={installedModels}
            activeModelFilename={activeModel?.filename ?? null}
            isBusy={isGenerating || isLoadingModel}
            downloadingModelId={downloadingModelId}
            downloadProgress={downloadProgress}
            errorMessage={errorMessage}
            onSelectModel={(m) => {
              if (capabilities) void loadSelectedModel(m, capabilities);
            }}
            onDeleteModel={(m) => void handleDeleteModel(m)}
            onDownloadModel={(entry) => void handleStartDownload(entry)}
            onCancelDownload={() => void localAIEngine.cancelModelDownload()}
          />
        ) : null}

        {tab === 'history' ? (
          <HistoryScreen
            theme={theme}
            conversations={conversations}
            activeConversationId={activeConversationId}
            onSelectConversation={(conv) => {
              setActiveConversationId(conv.id);
              setMessages(getMessages(conv.id));
              setTab('chat');
            }}
            onDeleteConversation={(id) => {
              deleteConversation(id);
              const next = listConversations();
              setConversations(next);
              if (activeConversationId === id) {
                setActiveConversationId(next[0]?.id ?? null);
                setMessages(next[0] ? getMessages(next[0].id) : []);
              }
            }}
          />
        ) : null}

        {tab === 'settings' ? (
          <SettingsScreen
            theme={theme}
            themeMode={themeMode}
            onChangeTheme={handleChangeTheme}
            activeModelName={cleanModelName}
            capabilities={capabilities}
          />
        ) : null}
      </View>

      {!hideTabBar ? (
        <View style={[styles.tabBar, { backgroundColor: theme.surface, borderTopColor: theme.border }]}>
          {(['chat', 'models', 'history', 'settings'] as const).map((key) => {
            const active = tab === key;
            const label = key.charAt(0).toUpperCase() + key.slice(1);
            return (
              <Pressable
                key={key}
                onPress={() => setTab(key)}
                style={styles.tabBtn}
                accessibilityRole="tab"
              >
                <Text
                  style={[
                    styles.tabLabel,
                    { color: active ? theme.accent : theme.textSecondary, fontWeight: active ? '700' : '500' },
                  ]}
                >
                  {label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      ) : null}
      <StatusBar style={theme.isDark ? 'light' : 'dark'} />
    </View>
  );
}

const styles = StyleSheet.create({
  bootScreen: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  mainWrap: { flex: 1 },
  screenArea: { flex: 1 },
  tabBar: {
    flexDirection: 'row',
    borderTopWidth: 1,
    paddingBottom: 18,
    paddingTop: 10,
  },
  tabBtn: {
    flex: 1,
    minHeight: 36,
    justifyContent: 'center',
    alignItems: 'center',
  },
  tabLabel: { fontSize: 13 },
});
