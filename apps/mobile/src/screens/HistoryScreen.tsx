import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { NxOffTheme } from '@nxoff/design-system';
import type { Conversation } from '@nxoff/shared-types';

interface HistoryScreenProps {
  theme: NxOffTheme;
  conversations: Conversation[];
  activeConversationId: string | null;
  onSelectConversation: (conv: Conversation) => void;
  onDeleteConversation: (id: string) => void;
}

export function HistoryScreen({
  theme,
  conversations,
  activeConversationId,
  onSelectConversation,
  onDeleteConversation,
}: HistoryScreenProps) {
  const confirmDelete = (conv: Conversation) => {
    Alert.alert('Delete Chat', `Delete "${conv.title}"?`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => onDeleteConversation(conv.id) },
    ]);
  };

  return (
    <ScrollView
      style={[styles.screen, { backgroundColor: theme.background }]}
      contentContainerStyle={styles.content}
    >
      <Text style={[styles.pageTitle, { color: theme.textPrimary }]}>History</Text>
      {conversations.length === 0 ? (
        <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <Text style={[styles.emptyText, { color: theme.textSecondary }]}>
            Your saved offline conversations will appear here.
          </Text>
        </View>
      ) : (
        conversations.map((conv) => {
          const isCurrent = conv.id === activeConversationId;
          return (
            <Pressable
              key={conv.id}
              onPress={() => onSelectConversation(conv)}
              style={[
                styles.card,
                {
                  backgroundColor: theme.surface,
                  borderColor: isCurrent ? theme.accent : theme.border,
                },
              ]}
            >
              <View style={styles.rowBetween}>
                <Text style={[styles.title, { color: theme.textPrimary }]} numberOfLines={1}>
                  {conv.title}
                </Text>
                <Pressable onPress={() => confirmDelete(conv)} hitSlop={8}>
                  <Text style={[styles.deleteLink, { color: theme.danger }]}>Delete</Text>
                </Pressable>
              </View>
              <Text style={[styles.meta, { color: theme.textSecondary }]}>
                {new Date(conv.updatedAt).toLocaleString()}
              </Text>
            </Pressable>
          );
        })
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: 20, paddingTop: 52, paddingBottom: 32, gap: 12 },
  pageTitle: { fontSize: 24, fontWeight: '700', marginBottom: 4 },
  card: { borderWidth: 1, borderRadius: 14, padding: 14, gap: 6 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 },
  title: { fontSize: 15, fontWeight: '600', flex: 1 },
  meta: { fontSize: 12 },
  emptyText: { fontSize: 14 },
  deleteLink: { fontSize: 13, fontWeight: '500' },
});
