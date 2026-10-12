import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  ScrollView,
  RefreshControl,
  TouchableOpacity,
  Modal,
  ActivityIndicator,
  StyleSheet,
} from 'react-native';
import { Colors, styleFor } from '../theme';
import { api, useApi, monthLabel } from '../api';
import SectionHeader from '../components/SectionHeader';
import { Loading, ErrorBox, Empty } from '../components/Status';

// Live: GET /api/recommendations (Notebook 3's rule, served by the backend).
// Tap a card to set your own budget (PUT) or go back to the suggested one (DELETE).
export default function BudgetAdviceScreen({ refreshKey, onChanged }) {
  const { data, error, loading, reload } = useApi(() => api.recommendations(), [refreshKey]);
  const [editing, setEditing] = useState(null);
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState('');

  if (!data && loading) return <Loading label="Working out your budget advice…" />;
  if (!data && error) return <ErrorBox message={error} onRetry={reload} />;

  const items = (data && data.items) || [];
  const over = items.filter((f) => f.isOverBudget);
  const onTrack = items.filter((f) => !f.isOverBudget);

  const open = (f) => {
    setEditing(f);
    setValue(String(Math.round(f.budget)));
    setActionError('');
  };
  const close = () => {
    setEditing(null);
    setActionError('');
  };

  async function save() {
    const amount = parseFloat(value.replace(',', '.'));
    if (isNaN(amount) || amount < 0) {
      setActionError('Enter a budget of 0 or more.');
      return;
    }
    setBusy(true);
    setActionError('');
    try {
      await api.setBudget(editing.category, amount);
      close();
      onChanged();
    } catch (e) {
      setActionError(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function reset() {
    setBusy(true);
    setActionError('');
    try {
      await api.clearBudget(editing.category);
      close();
      onChanged();
    } catch (e) {
      setActionError(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={reload} />}
      >
        <Text style={styles.title}>Budget Advice</Text>
        <Text style={styles.subtitle}>
          {data && data.month
            ? `Rule-based recommendations for ${monthLabel(data.month)}. Tap a card to set your own budget.`
            : 'Rule-based recommendations from next month’s forecast'}
        </Text>

        {error ? <Text style={styles.inlineError}>{error}</Text> : null}

        {items.length === 0 ? (
          <Empty
            icon="💰"
            title="No advice yet"
            text="Add a few months of expenses and personalised budget advice will appear here."
          />
        ) : (
          <>
            <View style={[styles.banner, { backgroundColor: over.length === 0 ? '#E8F3E9' : '#FBEAE7' }]}>
              <Text style={styles.bannerIcon}>{over.length === 0 ? '✅' : '⚠️'}</Text>
              <Text style={styles.bannerText}>{data.summary}</Text>
            </View>

            {over.length > 0 && (
              <>
                <View style={styles.sectionGap}>
                  <SectionHeader title="Needs attention" />
                </View>
                {over.map((f) => (
                  <AdviceCard key={f.category} f={f} isOver onPress={() => open(f)} />
                ))}
              </>
            )}

            {onTrack.length > 0 && (
              <>
                <View style={styles.sectionGap}>
                  <SectionHeader title="On track" />
                </View>
                {onTrack.map((f) => (
                  <AdviceCard key={f.category} f={f} isOver={false} onPress={() => open(f)} />
                ))}
              </>
            )}
          </>
        )}
      </ScrollView>

      <Modal visible={!!editing} animationType="slide" transparent onRequestClose={close}>
        <View style={styles.overlay}>
          <View style={styles.sheet}>
            {editing && (
              <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 32 }} keyboardShouldPersistTaps="handled">
                <Text style={styles.sheetTitle}>{editing.category}</Text>
                <Text style={styles.sheetSub}>
                  Forecast K {editing.forecastNextMonth.toFixed(0)} • Current budget K {editing.budget.toFixed(0)} (
                  {editing.budgetSource === 'user' ? 'set by you' : 'suggested'})
                </Text>
                <Text style={styles.sheetLabel}>Your monthly budget (ZMW)</Text>
                <TextInput
                  style={styles.input}
                  value={value}
                  onChangeText={setValue}
                  keyboardType="decimal-pad"
                  placeholder="0"
                  placeholderTextColor={Colors.muted}
                />
                {actionError ? <Text style={styles.inlineError}>{actionError}</Text> : null}
                <TouchableOpacity style={[styles.saveBtn, busy && { opacity: 0.7 }]} onPress={save} disabled={busy}>
                  {busy ? <ActivityIndicator color={Colors.navy} /> : <Text style={styles.saveText}>Save budget</Text>}
                </TouchableOpacity>
                {editing.budgetSource === 'user' && (
                  <TouchableOpacity style={styles.resetBtn} onPress={reset} disabled={busy}>
                    <Text style={styles.resetText}>Go back to the suggested budget</Text>
                  </TouchableOpacity>
                )}
                <TouchableOpacity style={styles.closeBtn} onPress={close} disabled={busy}>
                  <Text style={styles.closeText}>Cancel</Text>
                </TouchableOpacity>
              </ScrollView>
            )}
          </View>
        </View>
      </Modal>
    </>
  );
}

function AdviceCard({ f, isOver, onPress }) {
  const style = styleFor(f.category);
  const accent = isOver ? Colors.over : Colors.good;
  return (
    <TouchableOpacity activeOpacity={0.7} onPress={onPress}>
      <View style={[styles.card, { borderLeftColor: accent }]}>
        <View style={[styles.iconCircle, { backgroundColor: style.color }]}>
          <Text style={styles.iconEmoji}>{style.emoji}</Text>
        </View>
        <View style={{ flex: 1, marginLeft: 12 }}>
          <View style={styles.cardHeader}>
            <Text style={styles.cardTitle}>{f.category}</Text>
            <Text style={[styles.cardBadge, { color: accent }]}>
              {isOver ? `+${f.variancePct.toFixed(0)}%` : 'OK'}
            </Text>
          </View>
          <Text style={styles.cardMessage}>{f.recommendation}</Text>
          <Text style={styles.cardTag}>
            {f.budgetSource === 'user' ? 'Your budget' : 'Suggested budget'} • K {f.budget.toFixed(0)}
          </Text>
        </View>
      </View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  content: { padding: 20, paddingBottom: 100 },
  title: { fontSize: 22, fontWeight: '800', color: Colors.ink },
  subtitle: { fontSize: 13, color: Colors.muted, marginBottom: 20 },
  inlineError: { color: Colors.over, fontSize: 12.5, marginBottom: 10, lineHeight: 17 },
  banner: { flexDirection: 'row', alignItems: 'center', borderRadius: 16, padding: 16 },
  bannerIcon: { fontSize: 24, marginRight: 12 },
  bannerText: { flex: 1, fontSize: 13, fontWeight: '600', color: Colors.ink },
  sectionGap: { marginTop: 24, marginBottom: 10 },
  card: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: Colors.panelBg,
    borderRadius: 16,
    borderLeftWidth: 4,
    padding: 14,
    marginBottom: 10,
  },
  iconCircle: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  iconEmoji: { fontSize: 14 },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between' },
  cardTitle: { fontWeight: '700', color: Colors.ink },
  cardBadge: { fontWeight: '700', fontSize: 12 },
  cardMessage: { fontSize: 12, color: Colors.muted, marginTop: 4, lineHeight: 16 },
  cardTag: { fontSize: 11, color: Colors.blue, fontWeight: '600', marginTop: 6 },
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.35)', justifyContent: 'flex-end' },
  sheet: { backgroundColor: '#FFFFFF', borderTopLeftRadius: 20, borderTopRightRadius: 20, maxHeight: '85%' },
  sheetTitle: { fontSize: 18, fontWeight: '800', color: Colors.ink },
  sheetSub: { fontSize: 12.5, color: Colors.muted, marginTop: 2, marginBottom: 16, lineHeight: 18 },
  sheetLabel: { fontSize: 12.5, color: Colors.muted, fontWeight: '600', marginBottom: 6 },
  input: {
    borderWidth: 1,
    borderColor: '#C7D3DC',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    color: Colors.ink,
    marginBottom: 12,
  },
  saveBtn: { backgroundColor: Colors.gold, borderRadius: 14, paddingVertical: 15, alignItems: 'center', minHeight: 50, justifyContent: 'center' },
  saveText: { color: Colors.navy, fontWeight: '700', fontSize: 15 },
  resetBtn: { paddingVertical: 14, alignItems: 'center' },
  resetText: { color: Colors.blue, fontWeight: '600' },
  closeBtn: { paddingVertical: 8, alignItems: 'center' },
  closeText: { color: Colors.muted, fontWeight: '600' },
});
