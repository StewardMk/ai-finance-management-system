import React, { useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet } from 'react-native';
import { Colors, styleFor } from '../theme';
import { recentTxns } from '../mockData';

// GET /api/transactions?user=U03 — grouped by day, flagged transactions
// (from the anomaly-detection module) marked with a warning chip.
export default function HistoryScreen() {
  const [filter, setFilter] = useState('all');

  const filtered =
    filter === 'flagged' ? recentTxns.filter((t) => t.flagged) : recentTxns;

  const byDate = {};
  filtered.forEach((t) => {
    if (!byDate[t.date]) byDate[t.date] = [];
    byDate[t.date].push(t);
  });
  const dates = Object.keys(byDate).sort((a, b) => (a < b ? 1 : -1));

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <Text style={styles.title}>History</Text>

      <View style={styles.filterRow}>
        <FilterChip label="All" selected={filter === 'all'} onPress={() => setFilter('all')} />
        <FilterChip
          label="Flagged"
          selected={filter === 'flagged'}
          color={Colors.over}
          onPress={() => setFilter('flagged')}
        />
        <FilterChip
          label="This month"
          selected={filter === 'month'}
          onPress={() => setFilter('month')}
        />
      </View>

      {dates.map((date) => (
        <View key={date} style={{ marginBottom: 16 }}>
          <Text style={styles.dateLabel}>{date}</Text>
          {byDate[date].map((t, i) => (
            <HistoryRow key={`${date}-${i}`} t={t} />
          ))}
        </View>
      ))}
    </ScrollView>
  );
}

function FilterChip({ label, selected, color, onPress }) {
  const c = color || Colors.blue;
  return (
    <TouchableOpacity
      style={[
        styles.chip,
        { backgroundColor: selected ? c : Colors.panelBg, marginRight: 8 },
      ]}
      onPress={onPress}
    >
      <Text style={[styles.chipText, selected && { color: '#FFFFFF' }]}>{label}</Text>
    </TouchableOpacity>
  );
}

function HistoryRow({ t }) {
  const style = styleFor(t.category);
  return (
    <View style={[styles.row, t.flagged && styles.rowFlagged]}>
      <View style={[styles.iconCircle, { backgroundColor: style.color }]}>
        <Text style={styles.iconEmoji}>{style.emoji}</Text>
      </View>
      <View style={{ flex: 1, marginLeft: 12 }}>
        <Text style={styles.rowTitle}>{t.merchant}</Text>
        <Text style={styles.rowSub}>{t.category}</Text>
      </View>
      <View style={{ alignItems: 'flex-end' }}>
        <Text style={styles.rowAmount}>- K {t.amount.toFixed(2)}</Text>
        {t.flagged && <Text style={styles.flaggedText}>Unusual amount</Text>}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  content: { padding: 20, paddingBottom: 100 },
  title: { fontSize: 22, fontWeight: '800', color: Colors.ink, marginBottom: 16 },
  filterRow: { flexDirection: 'row', marginBottom: 16 },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
  },
  chipText: { fontSize: 12.5, color: Colors.muted, fontWeight: '600' },
  dateLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: Colors.muted,
    marginBottom: 8,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.panelBg,
    borderRadius: 14,
    padding: 12,
    marginBottom: 8,
  },
  rowFlagged: {
    backgroundColor: '#FDF3EE',
    borderWidth: 1,
    borderColor: 'rgba(192,57,43,0.4)',
  },
  iconCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconEmoji: { fontSize: 16 },
  rowTitle: { fontWeight: '600', color: Colors.ink },
  rowSub: { fontSize: 11.5, color: Colors.muted, marginTop: 1 },
  rowAmount: { fontWeight: '700', color: Colors.ink },
  flaggedText: {
    fontSize: 10,
    color: Colors.over,
    fontWeight: '600',
    marginTop: 2,
  },
});
