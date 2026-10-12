import React, { useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  RefreshControl,
  TouchableOpacity,
  Modal,
  Alert,
  ActivityIndicator,
  StyleSheet,
} from 'react-native';
import { Colors, styleFor, categoryStyles } from '../theme';
import { api, useApi } from '../api';
import { Loading, ErrorBox, Empty } from '../components/Status';

// Live: GET /api/transactions. Tap a row to correct its category (PATCH) or
// delete it (DELETE). Flagged rows come from the anomaly-detection module.
export default function HistoryScreen({ refreshKey, onChanged }) {
  const [filter, setFilter] = useState('all');
  const [selected, setSelected] = useState(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState('');
  const { data, error, loading, reload } = useApi(
    () => api.transactions({ limit: 200 }),
    [refreshKey]
  );

  if (!data && loading) return <Loading label="Loading your transactions…" />;
  if (!data && error) return <ErrorBox message={error} onRetry={reload} />;

  const all = data || [];
  const latestMonth = all.length ? all[0].date.slice(0, 7) : null; // newest first
  let filtered = all;
  if (filter === 'flagged') filtered = all.filter((t) => t.flagged);
  else if (filter === 'review') filtered = all.filter((t) => t.type === 'expense' && t.category === 'Needs review');
  else if (filter === 'month' && latestMonth) filtered = all.filter((t) => t.date.startsWith(latestMonth));

  const byDate = {};
  filtered.forEach((t) => {
    if (!byDate[t.date]) byDate[t.date] = [];
    byDate[t.date].push(t);
  });
  const dates = Object.keys(byDate).sort((a, b) => (a < b ? 1 : -1));

  const close = () => {
    setSelected(null);
    setActionError('');
  };

  async function changeCategory(category) {
    setBusy(true);
    setActionError('');
    try {
      await api.patchTransaction(selected.id, { category });
      close();
      onChanged();
    } catch (e) {
      setActionError(e.message);
    } finally {
      setBusy(false);
    }
  }

  function confirmDelete() {
    Alert.alert('Delete transaction', 'This cannot be undone.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          setBusy(true);
          setActionError('');
          try {
            await api.deleteTransaction(selected.id);
            close();
            onChanged();
          } catch (e) {
            setActionError(e.message);
          } finally {
            setBusy(false);
          }
        },
      },
    ]);
  }

  return (
    <>
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={reload} />}
      >
        <Text style={styles.title}>History</Text>

        <View style={styles.filterRow}>
          <FilterChip label="All" selected={filter === 'all'} onPress={() => setFilter('all')} />
          <FilterChip
            label="Flagged"
            selected={filter === 'flagged'}
            color={Colors.over}
            onPress={() => setFilter('flagged')}
          />
          <FilterChip label="Needs review" selected={filter === 'review'} color={Colors.gold} onPress={() => setFilter('review')} />
          <FilterChip label="Latest month" selected={filter === 'month'} onPress={() => setFilter('month')} />
        </View>

        {error ? <Text style={styles.inlineError}>{error}</Text> : null}

        {dates.length === 0 ? (
          <Empty
            icon="🧾"
            title={all.length === 0 ? 'No transactions yet' : 'Nothing matches this filter'}
            text={all.length === 0 ? 'Tap + to add your first expense.' : undefined}
          />
        ) : (
          dates.map((date) => (
            <View key={date} style={{ marginBottom: 16 }}>
              <Text style={styles.dateLabel}>{date}</Text>
              {byDate[date].map((t) => (
                <HistoryRow key={t.id} t={t} onPress={() => setSelected(t)} />
              ))}
            </View>
          ))
        )}
        {all.length >= 200 ? (
          <Text style={styles.note}>Showing your 200 most recent transactions.</Text>
        ) : null}
      </ScrollView>

      <Modal visible={!!selected} animationType="slide" transparent onRequestClose={close}>
        <View style={styles.overlay}>
          <View style={styles.sheet}>
            {selected && (
              <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 32 }}>
                <Text style={styles.sheetTitle}>{selected.merchant || selected.description || 'Transaction'}</Text>
                <Text style={styles.sheetSub}>
                  {selected.type === 'income' ? '+' : '-'} K {selected.amount.toFixed(2)} • {selected.date}
                </Text>
                {selected.type === 'expense' && (
                  <>
                    <Text style={styles.sheetLabel}>
                      Category{' '}
                      {selected.categorySource === 'predicted' && selected.categoryConfidence != null
                        ? `(AI guess, ${Math.round(selected.categoryConfidence * 100)}% sure)`
                        : selected.categorySource === 'user'
                        ? '(set by you)'
                        : ''}
                    </Text>
                    <View style={styles.chipWrap}>
                      {Object.keys(categoryStyles).map((c) => {
                        const on = selected.category === c;
                        const st = categoryStyles[c];
                        return (
                          <TouchableOpacity
                            key={c}
                            disabled={busy}
                            style={[styles.catChip, on && { backgroundColor: st.color }]}
                            onPress={() => changeCategory(c)}
                          >
                            <Text style={{ fontSize: 14, marginRight: 6 }}>{st.emoji}</Text>
                            <Text style={[styles.catChipText, on && { color: '#FFFFFF', fontWeight: '700' }]}>{c}</Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  </>
                )}
                {actionError ? <Text style={styles.inlineError}>{actionError}</Text> : null}
                {busy && <ActivityIndicator style={{ marginVertical: 8 }} color={Colors.blue} />}
                <TouchableOpacity style={styles.deleteBtn} onPress={confirmDelete} disabled={busy}>
                  <Text style={styles.deleteText}>Delete transaction</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.closeBtn} onPress={close} disabled={busy}>
                  <Text style={styles.closeText}>Close</Text>
                </TouchableOpacity>
              </ScrollView>
            )}
          </View>
        </View>
      </Modal>
    </>
  );
}

function FilterChip({ label, selected, color, onPress }) {
  const c = color || Colors.blue;
  return (
    <TouchableOpacity
      style={[styles.chip, { backgroundColor: selected ? c : Colors.panelBg, marginRight: 8, marginBottom: 8 }]}
      onPress={onPress}
    >
      <Text style={[styles.chipText, selected && { color: '#FFFFFF' }]}>{label}</Text>
    </TouchableOpacity>
  );
}

function HistoryRow({ t, onPress }) {
  const isIncome = t.type === 'income';
  const needsReview = !isIncome && t.category === 'Needs review';
  const style = isIncome ? { emoji: '💵', color: Colors.good } : styleFor(t.category);
  const subtitle = isIncome
    ? 'Income'
    : needsReview
    ? 'Needs review'
    : t.categorySource === 'predicted'
    ? `${t.category} • AI`
    : t.category;
  return (
    <TouchableOpacity onPress={onPress} activeOpacity={0.7}>
      <View style={[styles.row, t.flagged && styles.rowFlagged]}>
        <View style={[styles.iconCircle, { backgroundColor: style.color }]}>
          <Text style={styles.iconEmoji}>{style.emoji}</Text>
        </View>
        <View style={{ flex: 1, marginLeft: 12 }}>
          <Text style={styles.rowTitle} numberOfLines={1}>
            {t.merchant || t.description || subtitle}
          </Text>
          <Text style={[styles.rowSub, needsReview && { color: Colors.gold, fontWeight: '700' }]}>{subtitle}</Text>
        </View>
        <View style={{ alignItems: 'flex-end' }}>
          <Text style={[styles.rowAmount, isIncome && { color: Colors.good }]}>
            {isIncome ? '+' : '-'} K {t.amount.toFixed(2)}
          </Text>
          {t.flagged && <Text style={styles.flaggedText}>Unusual amount</Text>}
        </View>
      </View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  content: { padding: 20, paddingBottom: 100 },
  title: { fontSize: 22, fontWeight: '800', color: Colors.ink, marginBottom: 16 },
  filterRow: { flexDirection: 'row', flexWrap: 'wrap', marginBottom: 8 },
  chip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 20 },
  chipText: { fontSize: 12.5, color: Colors.muted, fontWeight: '600' },
  inlineError: { color: Colors.over, fontSize: 12.5, marginBottom: 10, lineHeight: 17 },
  note: { color: Colors.muted, fontSize: 11.5, textAlign: 'center' },
  dateLabel: { fontSize: 12, fontWeight: '700', color: Colors.muted, marginBottom: 8 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.panelBg,
    borderRadius: 14,
    padding: 12,
    marginBottom: 8,
  },
  rowFlagged: { backgroundColor: '#FDF3EE', borderWidth: 1, borderColor: 'rgba(192,57,43,0.4)' },
  iconCircle: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  iconEmoji: { fontSize: 16 },
  rowTitle: { fontWeight: '600', color: Colors.ink },
  rowSub: { fontSize: 11.5, color: Colors.muted, marginTop: 1 },
  rowAmount: { fontWeight: '700', color: Colors.ink },
  flaggedText: { fontSize: 10, color: Colors.over, fontWeight: '600', marginTop: 2 },
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.35)', justifyContent: 'flex-end' },
  sheet: { backgroundColor: '#FFFFFF', borderTopLeftRadius: 20, borderTopRightRadius: 20, maxHeight: '85%' },
  sheetTitle: { fontSize: 18, fontWeight: '800', color: Colors.ink },
  sheetSub: { fontSize: 13, color: Colors.muted, marginTop: 2, marginBottom: 16 },
  sheetLabel: { fontSize: 12.5, color: Colors.muted, fontWeight: '600', marginBottom: 8 },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', marginBottom: 12 },
  catChip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.panelBg,
    borderRadius: 20,
    paddingVertical: 8,
    paddingHorizontal: 12,
    marginRight: 8,
    marginBottom: 8,
  },
  catChipText: { fontSize: 12, color: Colors.ink },
  deleteBtn: { borderWidth: 1, borderColor: Colors.over, borderRadius: 14, paddingVertical: 13, alignItems: 'center', marginTop: 8 },
  deleteText: { color: Colors.over, fontWeight: '700' },
  closeBtn: { paddingVertical: 14, alignItems: 'center' },
  closeText: { color: Colors.muted, fontWeight: '600' },
});
