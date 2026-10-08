import React from 'react';
import { View, Text, ScrollView, StyleSheet } from 'react-native';
import { Colors, styleFor } from '../theme';
import {
  userName,
  recentTxns,
  monthlyTotals,
  overBudgetCategories,
  totalForecastNextMonth,
  totalBudget,
} from '../mockData';
import SectionHeader from '../components/SectionHeader';

export default function HomeScreen() {
  const overPct = ((totalForecastNextMonth - totalBudget) / totalBudget) * 100;
  const isOver = overPct > 0;
  const lastMonth = monthlyTotals[monthlyTotals.length - 1];
  const maxVal = Math.max(...monthlyTotals.map((m) => m.value));

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <View style={styles.headerRow}>
        <View>
          <Text style={styles.welcome}>Welcome back</Text>
          <Text style={styles.userName}>{userName}</Text>
        </View>
        <View style={styles.avatar}>
          <Text style={{ fontSize: 18 }}>🙂</Text>
        </View>
      </View>

      {/* This month total + mini bar-chart sparkline */}
      <View style={styles.summaryCard}>
        <Text style={styles.summaryLabel}>Spent this month</Text>
        <Text style={styles.summaryValue}>K {lastMonth.value.toFixed(2)}</Text>
        <View style={styles.sparkRow}>
          {monthlyTotals.map((m) => (
            <View key={m.label} style={styles.sparkCol}>
              <View
                style={[
                  styles.sparkBar,
                  { height: 8 + (m.value / maxVal) * 34 },
                ]}
              />
              <Text style={styles.sparkLabel}>{m.label}</Text>
            </View>
          ))}
        </View>
      </View>

      <View style={styles.sectionGap}>
        <SectionHeader title="Next month at a glance" />
      </View>
      <View style={styles.statRow}>
        <View style={[styles.statTile, { marginRight: 12 }]}>
          <Text style={styles.statIcon}>📈</Text>
          <Text style={[styles.statValue, { color: Colors.blue }]}>
            K {totalForecastNextMonth.toFixed(0)}
          </Text>
          <Text style={styles.statLabel}>Forecast total</Text>
        </View>
        <View style={styles.statTile}>
          <Text style={styles.statIcon}>{isOver ? '⚠️' : '✅'}</Text>
          <Text
            style={[
              styles.statValue,
              { color: isOver ? Colors.over : Colors.good },
            ]}
          >
            {Math.abs(overPct).toFixed(1)}%
          </Text>
          <Text style={styles.statLabel}>{isOver ? 'Over budget' : 'Under budget'}</Text>
        </View>
      </View>

      <View style={styles.sectionGap}>
        <SectionHeader title="Categories likely to run over" />
      </View>
      {overBudgetCategories.slice(0, 3).map((f) => (
        <OverBudgetRow key={f.category} f={f} />
      ))}

      <View style={styles.sectionGap}>
        <SectionHeader title="Recent transactions" />
      </View>
      {recentTxns.slice(0, 4).map((t, i) => (
        <TxnRow key={`${t.date}-${i}`} t={t} />
      ))}
    </ScrollView>
  );
}

function OverBudgetRow({ f }) {
  const style = styleFor(f.category);
  return (
    <View style={styles.overRow}>
      <View style={[styles.iconCircle, { backgroundColor: style.color }]}>
        <Text style={styles.iconEmoji}>{style.emoji}</Text>
      </View>
      <View style={{ flex: 1, marginLeft: 12 }}>
        <Text style={styles.rowTitle}>{f.category}</Text>
        <Text style={styles.rowSub}>
          Forecast K{f.forecastNextMonth.toFixed(0)} vs budget K{f.budget.toFixed(0)}
        </Text>
      </View>
      <Text style={styles.overPct}>+{f.variancePct.toFixed(0)}%</Text>
    </View>
  );
}

function TxnRow({ t }) {
  const style = styleFor(t.category);
  return (
    <View style={styles.txnRow}>
      <View style={[styles.iconCircle, { backgroundColor: `${style.color}22` }]}>
        <Text style={styles.iconEmoji}>{style.emoji}</Text>
      </View>
      <View style={{ flex: 1, marginLeft: 12 }}>
        <Text style={styles.rowTitle}>{t.merchant}</Text>
        <Text style={styles.rowSub}>{t.category} • {t.date}</Text>
      </View>
      <Text style={styles.txnAmount}>- K {t.amount.toFixed(2)}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  content: { padding: 20, paddingBottom: 100 },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  welcome: { color: Colors.muted, fontSize: 13 },
  userName: { fontSize: 18, fontWeight: '700', color: Colors.ink },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: Colors.panelBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  summaryCard: {
    marginTop: 20,
    backgroundColor: Colors.navy,
    borderRadius: 20,
    padding: 20,
  },
  summaryLabel: { color: 'rgba(255,255,255,0.7)', fontSize: 13 },
  summaryValue: {
    color: '#FFFFFF',
    fontSize: 30,
    fontWeight: '800',
    marginTop: 4,
  },
  sparkRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    marginTop: 16,
    height: 52,
  },
  sparkCol: { alignItems: 'center', flex: 1 },
  sparkBar: {
    width: 14,
    backgroundColor: Colors.gold,
    borderRadius: 4,
  },
  sparkLabel: { color: 'rgba(255,255,255,0.6)', fontSize: 9, marginTop: 4 },
  sectionGap: { marginTop: 24, marginBottom: 10 },
  statRow: { flexDirection: 'row' },
  statTile: {
    flex: 1,
    backgroundColor: Colors.panelBg,
    borderRadius: 16,
    padding: 16,
  },
  statIcon: { fontSize: 18, marginBottom: 8 },
  statValue: { fontSize: 18, fontWeight: '800' },
  statLabel: { fontSize: 12, color: Colors.muted, marginTop: 2 },
  overRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.panelBg,
    borderRadius: 14,
    padding: 12,
    marginBottom: 8,
  },
  txnRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 6,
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
  overPct: { color: Colors.over, fontWeight: '700' },
  txnAmount: { fontWeight: '700', color: Colors.ink },
});
