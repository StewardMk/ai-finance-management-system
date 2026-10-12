import React from 'react';
import { View, Text, ScrollView, RefreshControl, StyleSheet } from 'react-native';
import { Colors, styleFor } from '../theme';
import { api, useApi, monthLabel } from '../api';
import SectionHeader from '../components/SectionHeader';
import { Loading, ErrorBox, Empty } from '../components/Status';

// Live: GET /api/forecast. Method (same as Notebook 2's winner): the same month
// last year if it exists, otherwise the average of the last 3 months.
// Chart drawn with plain Views (no chart library) to stay dependency-free.
export default function ForecastScreen({ refreshKey }) {
  const { data, error, loading, reload } = useApi(() => api.forecast(), [refreshKey]);

  if (!data && loading) return <Loading label="Loading your forecast…" />;
  if (!data && error) return <ErrorBox message={error} onRetry={reload} />;

  const items = ((data && data.items) || []).filter((f) => f.forecastNextMonth > 0 || f.budget > 0);
  const sorted = [...items].sort((a, b) => b.forecastNextMonth - a.forecastNextMonth);
  const maxVal = sorted.length ? Math.max(sorted[0].forecastNextMonth, 1) : 1;
  const chartHeight = 180;

  return (
    <ScrollView
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={loading} onRefresh={reload} />}
    >
      <Text style={styles.title}>Forecast</Text>
      <Text style={styles.subtitle}>
        {data && data.month
          ? `Predicted spend for ${monthLabel(data.month)}, by category`
          : 'Predicted spend by category'}
      </Text>

      {error ? <Text style={{ color: Colors.over, fontSize: 12, marginBottom: 10 }}>{error}</Text> : null}

      {sorted.length === 0 ? (
        <Empty
          icon="📈"
          title="Not enough history yet"
          text="Add a few months of expenses and your forecast will appear here."
        />
      ) : (
        <>
          <View style={styles.chartCard}>
            <View style={[styles.chartArea, { height: chartHeight }]}>
              {sorted.map((f) => {
                const barHeight = Math.max(6, (f.forecastNextMonth / maxVal) * (chartHeight - 24));
                return (
                  <View key={f.category} style={styles.barCol}>
                    <View
                      style={[
                        styles.bar,
                        { height: barHeight, backgroundColor: f.isOverBudget ? Colors.over : Colors.blue },
                      ]}
                    />
                    <Text style={styles.barLabel}>{f.category.split(' ')[0]}</Text>
                  </View>
                );
              })}
            </View>
            <View style={styles.legendRow}>
              <LegendDot color={Colors.blue} label="Within budget" />
              <View style={{ width: 16 }} />
              <LegendDot color={Colors.over} label="Forecast over budget" />
            </View>
          </View>

          <View style={styles.sectionGap}>
            <SectionHeader
              title="By category"
              trailing={<Text style={{ color: Colors.muted, fontSize: 12 }}>Total K {data.totalForecast.toFixed(0)}</Text>}
            />
          </View>
          {sorted.map((f) => (
            <ForecastRow key={f.category} f={f} />
          ))}
        </>
      )}

      <View style={styles.infoBox}>
        <Text style={styles.infoIcon}>ℹ️</Text>
        <Text style={styles.infoText}>
          Forecast = your spend in the same month last year, or the average of your last 3 months when
          there is no history for that month. The demo accounts use synthetic data, so real accuracy
          will be evaluated once the app has real user history.
        </Text>
      </View>
    </ScrollView>
  );
}

function LegendDot({ color, label }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
      <View style={[styles.dot, { backgroundColor: color }]} />
      <Text style={styles.legendLabel}>{label}</Text>
    </View>
  );
}

function ForecastRow({ f }) {
  const style = styleFor(f.category);
  return (
    <View style={styles.row}>
      <View style={[styles.iconCircle, { backgroundColor: `${style.color}22` }]}>
        <Text style={styles.iconEmoji}>{style.emoji}</Text>
      </View>
      <Text style={styles.rowTitle}>{f.category}</Text>
      <Text style={styles.rowValue}>K {f.forecastNextMonth.toFixed(0)}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  content: { padding: 20, paddingBottom: 100 },
  title: { fontSize: 22, fontWeight: '800', color: Colors.ink },
  subtitle: { fontSize: 13, color: Colors.muted, marginBottom: 20 },
  chartCard: {
    backgroundColor: Colors.panelBg,
    borderRadius: 18,
    padding: 16,
  },
  chartArea: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-around',
  },
  barCol: { alignItems: 'center', flex: 1 },
  bar: { width: 14, borderRadius: 4 },
  barLabel: {
    fontSize: 9,
    color: Colors.muted,
    marginTop: 6,
    textAlign: 'center',
  },
  legendRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    marginTop: 12,
  },
  dot: { width: 10, height: 10, borderRadius: 5, marginRight: 6 },
  legendLabel: { fontSize: 11, color: Colors.muted },
  sectionGap: { marginTop: 24, marginBottom: 10 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    borderWidth: 2,
    borderColor: Colors.panelBg,
    padding: 12,
    marginBottom: 8,
  },
  iconCircle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },
  iconEmoji: { fontSize: 14 },
  rowTitle: { flex: 1, fontWeight: '600', fontSize: 13, color: Colors.ink },
  rowValue: { fontWeight: '700', color: Colors.ink },
  infoBox: {
    flexDirection: 'row',
    backgroundColor: '#EFF6FA',
    borderRadius: 14,
    padding: 14,
    marginTop: 16,
  },
  infoIcon: { fontSize: 16, marginRight: 10 },
  infoText: { flex: 1, fontSize: 11.5, color: Colors.blue, lineHeight: 16 },
  emptyBox: { marginTop: 8 },
});
