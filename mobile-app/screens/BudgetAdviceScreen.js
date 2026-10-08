import React from 'react';
import { View, Text, ScrollView, StyleSheet } from 'react-native';
import { Colors, styleFor } from '../theme';
import { forecasts, overBudgetCategories } from '../mockData';
import SectionHeader from '../components/SectionHeader';

// GET /api/recommendations?user=U03&month=2026-07
// Renders the output of the budget-optimisation module (Notebook 3):
// for each category, forecast vs budget, and a plain-language, rule-based
// recommendation. The budgets themselves come from Notebook 3's rule
// (each category's own 6-month average, trimmed by how "trimmable" that
// category is) — on mock data here until the FastAPI backend serves it live.
export default function BudgetAdviceScreen() {
  const over = overBudgetCategories;
  const onTrack = forecasts.filter((f) => !f.isOverBudget);
  const totalOver = over.reduce((s, f) => s + f.variance, 0);

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <Text style={styles.title}>Budget Advice</Text>
      <Text style={styles.subtitle}>
        Rule-based recommendations from next month's forecast
      </Text>

      <View
        style={[
          styles.banner,
          { backgroundColor: over.length === 0 ? '#E8F3E9' : '#FBEAE7' },
        ]}
      >
        <Text style={styles.bannerIcon}>{over.length === 0 ? '✅' : '⚠️'}</Text>
        <Text style={styles.bannerText}>
          {over.length === 0
            ? "You're forecast to stay within budget next month across all categories."
            : `${over.length} of ${forecasts.length} categories are forecast to run over budget next month, totalling K ${totalOver.toFixed(0)} over.`}
        </Text>
      </View>

      <View style={styles.sectionGap}>
        <SectionHeader title="Needs attention" />
      </View>
      {over.map((f) => (
        <AdviceCard key={f.category} f={f} isOver />
      ))}

      {onTrack.length > 0 && (
        <>
          <View style={styles.sectionGap}>
            <SectionHeader title="On track" />
          </View>
          {onTrack.map((f) => (
            <AdviceCard key={f.category} f={f} isOver={false} />
          ))}
        </>
      )}
    </ScrollView>
  );
}

// Categories whose budget is a fixed commitment rather than discretionary
// spend — mirrors Notebook 3's elasticity bands, so an over-budget fixed
// category gets a "review the budget" message instead of "trim spend here".
const FIXED_CATEGORIES = ['Rent & Housing', 'Education', 'Savings & Family Support'];

function AdviceCard({ f, isOver }) {
  const style = styleFor(f.category);
  const accent = isOver ? Colors.over : Colors.good;
  const isFixed = FIXED_CATEGORIES.includes(f.category);
  const message = isOver
    ? isFixed
      ? `${f.category} is forecast to run ${f.variancePct.toFixed(0)}% over budget (K${f.forecastNextMonth.toFixed(0)} vs K${f.budget.toFixed(0)}). This is a fixed commitment, so consider reviewing whether the budget itself needs updating rather than cutting spend here.`
      : `${f.category} is forecast to run ${f.variancePct.toFixed(0)}% over budget (K${f.forecastNextMonth.toFixed(0)} vs K${f.budget.toFixed(0)}). Consider trimming discretionary spend here, or reviewing whether the budget itself needs updating.`
    : `${f.category} is forecast at K${f.forecastNextMonth.toFixed(0)}, comfortably within your K${f.budget.toFixed(0)} budget.`;

  return (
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
        <Text style={styles.cardMessage}>{message}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  content: { padding: 20, paddingBottom: 100 },
  title: { fontSize: 22, fontWeight: '800', color: Colors.ink },
  subtitle: { fontSize: 13, color: Colors.muted, marginBottom: 20 },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 16,
    padding: 16,
  },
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
  iconCircle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconEmoji: { fontSize: 14 },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  cardTitle: { fontWeight: '700', color: Colors.ink },
  cardBadge: { fontWeight: '700', fontSize: 12 },
  cardMessage: {
    fontSize: 12,
    color: Colors.muted,
    marginTop: 4,
    lineHeight: 16,
  },
});
