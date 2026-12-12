import { memo, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import type { NxOffTheme } from '@nxoff/design-system';
import type { ChatMessage } from '@nxoff/shared-types';
import { NxOffLogo } from '../components/NxOffLogo';

interface ChatScreenProps {
  theme: NxOffTheme;
  activeModelName: string | null;
  isModelReady: boolean;
  isLoadingModel: boolean;
  isGenerating: boolean;
  keyboardOpen: boolean;
  messages: ChatMessage[];
  streamingText: string;
  errorMessage: string | null;
  onSend: (text: string) => void;
  onStop: () => void;
  onCopy: (text: string) => void;
  onRetryLast: () => void;
  onNewChat: () => void;
  onClearChat: () => void;
  onGoToModels: () => void;
}

interface MessageBubbleProps {
  item: ChatMessage;
  theme: NxOffTheme;
  isLastAssistant: boolean;
  onCopy: (text: string) => void;
  onRetryLast: () => void;
}

const MessageBubble = memo(function MessageBubble({
  item,
  theme,
  isLastAssistant,
  onCopy,
  onRetryLast,
}: MessageBubbleProps) {
  const isUser = item.role === 'user';
  const isStreamingPlaceholder = item.id === '__streaming__';

  return (
    <View style={[styles.msgRow, isUser ? styles.msgRowUser : styles.msgRowAi]}>
      <View
        style={[
          styles.bubble,
          {
            backgroundColor: isUser ? theme.userBubble : theme.aiBubble,
            borderColor: isUser ? theme.userBubble : theme.border,
          },
        ]}
      >
        <Text
          selectable
          style={[
            styles.msgText,
            { color: isUser ? theme.userBubbleText : theme.aiBubbleText },
          ]}
        >
          {item.content}
        </Text>
      </View>
      {!isUser && !isStreamingPlaceholder ? (
        <View style={styles.msgActions}>
          <Pressable onPress={() => onCopy(item.content)} hitSlop={8}>
            <Text style={[styles.actionLink, { color: theme.textSecondary }]}>Copy</Text>
          </Pressable>
          {isLastAssistant ? (
            <Pressable onPress={onRetryLast} hitSlop={8}>
              <Text style={[styles.actionLink, { color: theme.accent }]}>Retry</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
    </View>
  );
});

export function ChatScreen({
  theme,
  activeModelName,
  isModelReady,
  isLoadingModel,
  isGenerating,
  keyboardOpen,
  messages,
  streamingText,
  errorMessage,
  onSend,
  onStop,
  onCopy,
  onRetryLast,
  onNewChat,
  onClearChat,
  onGoToModels,
}: ChatScreenProps) {
  const [draft, setDraft] = useState('');
  const listRef = useRef<FlatList<ChatMessage>>(null);
  const nearBottomRef = useRef(true);

  const displayMessages: ChatMessage[] = useMemo(() => {
    if (!isGenerating) return messages;
    return [
      ...messages,
      {
        id: '__streaming__',
        conversationId: messages[0]?.conversationId ?? '',
        role: 'assistant',
        content: streamingText || 'Thinking...',
        createdAt: Date.now(),
      },
    ];
  }, [isGenerating, messages, streamingText]);

  useEffect(() => {
    if (displayMessages.length > 0 && nearBottomRef.current) {
      const timer = setTimeout(() => {
        listRef.current?.scrollToEnd({ animated: !isGenerating });
      }, 30);
      return () => clearTimeout(timer);
    }
  }, [displayMessages.length, keyboardOpen, isGenerating]);

  useEffect(() => {
    if (isGenerating && nearBottomRef.current) {
      listRef.current?.scrollToEnd({ animated: false });
    }
  }, [streamingText, isGenerating]);

  const handleSend = () => {
    const trimmed = draft.trim();
    if (!trimmed || isGenerating || !isModelReady) return;
    nearBottomRef.current = true;
    setDraft('');
    onSend(trimmed);
  };

  const handleClearConfirm = () => {
    if (messages.length === 0) return;
    Alert.alert('Clear Conversation', 'Remove all messages from this chat?', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Clear', style: 'destructive', onPress: onClearChat },
    ]);
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <View style={[styles.header, { borderBottomColor: theme.border, backgroundColor: theme.surface }]}>
        <View style={styles.headerLeft}>
          <NxOffLogo size={24} tintColor={theme.textPrimary} />
          <View style={styles.headerTextWrap}>
            <Text style={[styles.headerTitle, { color: theme.textPrimary }]}>NxOff</Text>
            <View style={styles.statusRow}>
              {isLoadingModel || isGenerating ? (
                <ActivityIndicator size="small" color={theme.accent} style={styles.miniSpinner} />
              ) : null}
              <Text style={[styles.headerSubtitle, { color: theme.textSecondary }]} numberOfLines={1}>
                {isLoadingModel
                  ? 'Loading model...'
                  : isGenerating
                    ? 'Generating...'
                    : activeModelName ?? 'No model selected'}
              </Text>
            </View>
          </View>
        </View>
        <View style={styles.headerActions}>
          <Pressable
            onPress={onNewChat}
            disabled={isGenerating}
            style={[styles.headerBtn, { borderColor: theme.border, opacity: isGenerating ? 0.5 : 1 }]}
          >
            <Text style={[styles.headerBtnText, { color: theme.textPrimary }]}>New Chat</Text>
          </Pressable>
          <Pressable
            onPress={handleClearConfirm}
            disabled={isGenerating || messages.length === 0}
            style={[
              styles.headerBtn,
              { borderColor: theme.border, opacity: isGenerating || messages.length === 0 ? 0.5 : 1 },
            ]}
          >
            <Text style={[styles.headerBtnText, { color: theme.textSecondary }]}>Clear</Text>
          </Pressable>
        </View>
      </View>

      {errorMessage ? (
        <View style={[styles.errorBanner, { backgroundColor: theme.surfaceElevated, borderColor: theme.danger }]}>
          <Text style={[styles.errorText, { color: theme.danger }]}>{errorMessage}</Text>
        </View>
      ) : null}

      {!isModelReady && !isLoadingModel ? (
        <View style={styles.emptyState}>
          <Text style={[styles.emptyTitle, { color: theme.textPrimary }]}>No active model</Text>
          <Text style={[styles.emptyBody, { color: theme.textSecondary }]}>
            Download or select a model to start chatting offline.
          </Text>
          <Pressable
            onPress={onGoToModels}
            style={[styles.setupBtn, { backgroundColor: theme.accent }]}
          >
            <Text style={[styles.setupBtnText, { color: theme.accentText }]}>Open Models</Text>
          </Pressable>
        </View>
      ) : displayMessages.length === 0 ? (
        <View style={styles.emptyState}>
          <NxOffLogo size={40} tintColor={theme.textSecondary} />
          <Text style={[styles.emptyTitle, { color: theme.textPrimary }]}>Ready offline</Text>
          <Text style={[styles.emptyBody, { color: theme.textSecondary }]}>
            Ask a question below. Everything stays on your device.
          </Text>
        </View>
      ) : (
        <FlatList
          ref={listRef}
          data={displayMessages}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.listContent}
          keyboardShouldPersistTaps="handled"
          onScroll={(e) => {
            const { layoutMeasurement, contentOffset, contentSize } = e.nativeEvent;
            nearBottomRef.current =
              layoutMeasurement.height + contentOffset.y >= contentSize.height - 64;
          }}
          scrollEventThrottle={100}
          renderItem={({ item, index }) => (
            <MessageBubble
              item={item}
              theme={theme}
              isLastAssistant={!isGenerating && item.role === 'assistant' && index === displayMessages.length - 1}
              onCopy={onCopy}
              onRetryLast={onRetryLast}
            />
          )}
        />
      )}

      <View style={[styles.composerWrap, { backgroundColor: theme.surface, borderTopColor: theme.border }]}>
        <TextInput
          style={[
            styles.input,
            {
              color: theme.textPrimary,
              backgroundColor: theme.background,
              borderColor: theme.border,
            },
          ]}
          value={draft}
          onChangeText={setDraft}
          placeholder={isModelReady ? 'Message NxOff...' : 'Model loading...'}
          placeholderTextColor={theme.textSecondary}
          multiline
          maxLength={2000}
          editable={isModelReady}
        />
        {isGenerating ? (
          <Pressable
            onPress={onStop}
            style={[styles.sendBtn, { backgroundColor: theme.danger }]}
            accessibilityRole="button"
          >
            <Text style={styles.sendBtnText}>Stop</Text>
          </Pressable>
        ) : (
          <Pressable
            onPress={handleSend}
            disabled={!draft.trim() || !isModelReady}
            style={[
              styles.sendBtn,
              {
                backgroundColor:
                  !draft.trim() || !isModelReady ? theme.surfaceElevated : theme.accent,
              },
            ]}
            accessibilityRole="button"
          >
            <Text
              style={[
                styles.sendBtnText,
                {
                  color: !draft.trim() || !isModelReady ? theme.textSecondary : theme.accentText,
                },
              ]}
            >
              Send
            </Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    paddingTop: 44,
    paddingBottom: 12,
    paddingHorizontal: 16,
    borderBottomWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  headerLeft: { flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 },
  headerTextWrap: { flex: 1 },
  headerTitle: { fontSize: 16, fontWeight: '700' },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  miniSpinner: { transform: [{ scale: 0.7 }] },
  headerSubtitle: { fontSize: 12, flexShrink: 1 },
  headerActions: { flexDirection: 'row', gap: 8 },
  headerBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
  },
  headerBtnText: { fontSize: 12, fontWeight: '500' },
  errorBanner: { margin: 12, padding: 10, borderRadius: 10, borderWidth: 1 },
  errorText: { fontSize: 13 },
  emptyState: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 32, gap: 10 },
  emptyTitle: { fontSize: 18, fontWeight: '600' },
  emptyBody: { fontSize: 14, textAlign: 'center', lineHeight: 20 },
  setupBtn: { paddingHorizontal: 18, paddingVertical: 11, borderRadius: 10, marginTop: 6 },
  setupBtnText: { fontSize: 14, fontWeight: '600' },
  listContent: { padding: 16, gap: 12 },
  msgRow: { gap: 4 },
  msgRowUser: { alignItems: 'flex-end' },
  msgRowAi: { alignItems: 'flex-start' },
  bubble: { maxWidth: '85%', borderRadius: 16, paddingHorizontal: 14, paddingVertical: 10, borderWidth: 1 },
  msgText: { fontSize: 15, lineHeight: 21 },
  msgActions: { flexDirection: 'row', gap: 14, paddingHorizontal: 4 },
  actionLink: { fontSize: 12, fontWeight: '500' },
  composerWrap: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    padding: 10,
    gap: 8,
    borderTopWidth: 1,
  },
  input: {
    flex: 1,
    minHeight: 42,
    maxHeight: 120,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 15,
  },
  sendBtn: {
    minHeight: 42,
    paddingHorizontal: 16,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
  sendBtnText: { fontSize: 14, fontWeight: '600', color: '#FFFFFF' },
});
