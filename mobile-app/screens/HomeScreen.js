import React from 'react';
import {
  View,
  Text,
  ScrollView,
  RefreshControl,
  TouchableOpacity,
  Alert,
  StyleSheet,
} from 'react-native';
import { Colors, styleFor } from '../theme';
import { api, useApi, monthLabel, money } from '../api';
import SectionHeader from '../components/SectionHeader';
import { Loading, ErrorBox } from '../components/Status';

// Live data: GET /api/spend/monthly-total, /api/forecast, /api/transactions/recent.
export default function HomeScreen({ user, refreshKey, onSignOut, onOpenAccounts }) {
  const totals = useApi(() => api.monthlyTotals(6), [refreshKey]);
  const fc = useApi(() => api.forecast(), [refreshKey]);
  const recent = useApi(() => api.recent(4), [refreshKey]);
  // Accounts are optional: a failure here never blocks the rest of the screen.
  const accts = useApi(() => api.accounts(), [refreshKey]);

  const loading = totals.loading || fc.loading || recent.loading;
  const hasAny = totals.data || fc.data || recent.data;
  const error = totals.error || fc.error || recent.error;

  const reloadAll = () => {
    totals.reload();
    fc.reload();
    recent.reload();
    accts.reload();
  };

  if (!hasAny && loading) return <Loading label="Loading your overview…" />;
  if (!hasAny && error) return <ErrorBox message={error} onRetry={reloadAll} />;

  const months = totals.data || [];
  const lastMonth = months.length ? months[months.length - 1] : null;
  const maxVal = months.length ? Math.max(...months.map((m) => m.value), 1) : 1;

  const items = (fc.data && fc.data.items) || [];
  const totalForecast = fc.data ? fc.data.totalForecast : 0;
  const totalBudget = fc.data ? fc.data.totalBudget : 0;
  const hasForecast = items.length > 0 && totalBudget > 0;
  const overPct = hasForecast ? ((totalForecast - totalBudget) / totalBudget) * 100 : 0;
  const isOver = overPct > 0;
  const overItems = items.filter((f) => f.isOverBudget).slice(0, 3);
  const txns = recent.data || [];

  const confirmSignOut = () =>
    Alert.alert('Sign out', 'Do you want to sign out?', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Sign out', style: 'destructive', onPress: onSignOut },
    ]);

  return (
    <ScrollView
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={loading} onRefresh={reloadAll} />}
    >
      <View style={styles.headerRow}>
        <View style={{ flex: 1 }}>
          <Text style={styles.welcome}>Welcome back</Text>
          <Text style={styles.userName}>{user.full_name || user.email}</Text>
          {user.profile ? <Text style={styles.profile}>{user.profile}</Text> : null}
        </View>
        <TouchableOpacity style={styles.avatar} onPress={confirmSignOut}>
          <Text style={{ fontSize: 18 }}>🙂</Text>
        </TouchableOpacity>
      </View>

      {error ? (
        <Text style={styles.inlineError}>Some data could not be loaded: {error}</Text>
      ) : null}

      {accts.data ? (
        <TouchableOpacity style={styles.accountsCard} onPress={onOpenAccounts} activeOpacity={0.85}>
          {accts.data.accounts.length === 0 ? (
            <>
              <Text style={styles.accountsTitle}>💼 Track all your money in one place</Text>
              <Text style={styles.accountsSub}>
                Add your Airtel Money, MoMo and bank accounts. Tap to set up.
              </Text>
            </>
          ) : (
            <>
              <Text style={styles.accountsLabel}>Total balance</Text>
              <Text style={styles.accountsTotal}>K {money(accts.data.totalBalance)}</Text>
              <Text style={styles.accountsSub}>
                {accts.data.accounts.length} account{accts.data.accounts.length === 1 ? '' : 's'} · tap to manage
              </Text>
            </>
          )}
        </TouchableOpacity>
      ) : null}

      {/* Latest month total + mini bar-chart sparkline */}
      <View style={styles.summaryCard}>
        <Text style={styles.summaryLabel}>
          {lastMonth ? `Spent in ${monthLabel(lastMonth.month)}` : 'Spent this month'}
        </Text>
        <Text style={styles.summaryValue}>K {(lastMonth ? lastMonth.value : 0).toFixed(2)}</Text>
        <View style={styles.sparkRow}>
          {months.map((m) => (
            <View key={m.month} style={styles.sparkCol}>
              <View style={[styles.sparkBar, { height: 8 + (m.value / maxVal) * 34 }]} />
              <Text style={styles.sparkLabel}>{m.label}</Text>
            </View>
          ))}
        </View>
      </View>

      <View style={styles.sectionGap}>
        <SectionHeader
          title={fc.data && fc.data.month ? `${monthLabel(fc.data.month)} at a glance` : 'Next month at a glance'}
        />
      </View>
      <View style={styles.statRow}>
        <View style={[styles.statTile, { marginRight: 12 }]}>
          <Text style={styles.statIcon}>📈</Text>
          <Text style={[styles.statValue, { color: Colors.blue }]}>
            {hasForecast ? `K ${totalForecast.toFixed(0)}` : '—'}
          </Text>
          <Text style={styles.statLabel}>Forecast total</Text>
        </View>
        <View style={styles.statTile}>
          <Text style={styles.statIcon}>{!hasForecast ? '➖' : isOver ? '⚠️' : '✅'}</Text>
          <Text
            style={[
              styles.statValue,
              { color: !hasForecast ? Colors.muted : isOver ? Colors.over : Colors.good },
            ]}
          >
            {hasForecast ? `${Math.abs(overPct).toFixed(1)}%` : '—'}
          </Text>
          <Text style={styles.statLabel}>
            {!hasForecast ? 'Budget check' : isOver ? 'Over budget' : 'Under budget'}
          </Text>
        </View>
      </View>

      <View style={styles.sectionGap}>
        <SectionHeader title="Categories likely to run over" />
      </View>
      {overItems.length === 0 ? (
        <Text style={styles.emptyNote}>
          {hasForecast
            ? 'No category is forecast to run over budget. 🎉'
            : 'Add a few months of expenses to see forecasts.'}
        </Text>
      ) : (
        overItems.map((f) => <OverBudgetRow key={f.category} f={f} />)
      )}

      <View style={styles.sectionGap}>
        <SectionHeader title="Recent transactions" />
      </View>
      {txns.length === 0 ? (
        <Text style={styles.emptyNote}>No transactions yet. Tap + to add your first.</Text>
      ) : (
        txns.map((t) => <TxnRow key={t.id} t={t} />)
      )}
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
  const isIncome = t.type === 'income';
  const label = isIncome ? 'Income' : t.category;
  const style = styleFor(isIncome ? null : t.category);
  return (
    <View style={styles.txnRow}>
      <View style={[styles.iconCircle, { backgroundColor: `${style.color}22` }]}>
        <Text style={styles.iconEmoji}>{isIncome ? '💵' : style.emoji}</Text>
      </View>
      <View style={{ flex: 1, marginLeft: 12 }}>
        <Text style={styles.rowTitle}>{t.merchant || t.description || label}</Text>
        <Text style={styles.rowSub}>
          {label} • {t.date}
        </Text>
      </View>
      <Text style={[styles.txnAmount, isIncome && { color: Colors.good }]}>
        {isIncome ? '+' : '-'} K {t.amount.toFixed(2)}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  accountsCard: { backgroundColor: Colors.panelBg, borderRadius: 16, padding: 16, marginBottom: 14 },
  accountsLabel: { fontSize: 12, color: Colors.muted, fontWeight: '600' },
  accountsTotal: { fontSize: 24, fontWeight: '800', color: Colors.navy, marginTop: 2 },
  accountsTitle: { fontSize: 14.5, fontWeight: '700', color: Colors.ink },
  accountsSub: { fontSize: 12, color: Colors.muted, marginTop: 4, lineHeight: 17 },
  content: { padding: 20, paddingBottom: 100 },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  welcome: { color: Colors.muted, fontSize: 13 },
  userName: { fontSize: 18, fontWeight: '700', color: Colors.ink },
  profile: { fontSize: 12, color: Colors.muted, marginTop: 1 },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: Colors.panelBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  inlineError: { color: Colors.over, fontSize: 12, marginTop: 12 },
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
  emptyNote: { fontSize: 12.5, color: Colors.muted, lineHeight: 18 },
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
