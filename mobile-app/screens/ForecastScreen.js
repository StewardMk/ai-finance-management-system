import React from 'react';
import { View, Text, ScrollView, StyleSheet } from 'react-native';
import { Colors, styleFor } from '../theme';
import { forecasts } from '../mockData';
import SectionHeader from '../components/SectionHeader';

// GET /api/forecast?user=U03&month=2026-07 — bars use the Random Forest
// model's prediction (see Notebook 2's cold-start discussion for why RF,
// not the seasonal-naive winner, is what the app calls).
// Chart drawn with plain Views (no chart-library package) to keep this
// project dependency-free for Expo Snack.
export default function ForecastScreen() {
  const data = [...forecasts].sort(
    (a, b) => b.forecastNextMonth - a.forecastNextMonth
  );
  const maxVal = data[0].forecastNextMonth;
  const chartHeight = 180;

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <Text style={styles.title}>Forecast</Text>
      <Text style={styles.subtitle}>Predicted spend for July 2026, by category</Text>

      <View style={styles.chartCard}>
        <View style={[styles.chartArea, { height: chartHeight }]}>
          {data.map((f) => {
            const barHeight = Math.max(6, (f.forecastNextMonth / maxVal) * (chartHeight - 24));
            return (
              <View key={f.category} style={styles.barCol}>
                <View
                  style={[
                    styles.bar,
                    {
                      height: barHeight,
                      backgroundColor: f.isOverBudget ? Colors.over : Colors.blue,
                    },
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
        <SectionHeader title="By category" />
      </View>
      {data.map((f) => (
        <ForecastRow key={f.category} f={f} />
      ))}

      <View style={styles.infoBox}>
        <Text style={styles.infoIcon}>ℹ️</Text>
        <Text style={styles.infoText}>
          Trained on synthetic data — real accuracy will be evaluated once the
          app has real user history.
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
  infoText: { flex: 1, fontSize: 11.5, color: Colors.blue },
});
