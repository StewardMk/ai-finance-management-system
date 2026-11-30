import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  StyleSheet,
  ScrollView,
} from 'react-native';
import { Colors, categoryStyles } from '../theme';
import { api, useApi, todayISO } from '../api';

// POST /api/transactions. Leave the category on "Auto (AI)" and the
// categoriser picks one from the description; the result is shown after saving.
// Date is a plain text field (YYYY-MM-DD) to avoid a date-picker dependency.
const CURRENCY = 'ZMW';
const ISO = /^\d{4}-\d{2}-\d{2}$/;

export default function AddExpenseScreen({ onDone, onSaved, onPaste, onScan }) {
  const [kind, setKind] = useState('expense');
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState(null); // null = Auto (AI)
  const [accountId, setAccountId] = useState(null); // null = not assigned
  const accts = useApi(() => api.accounts(), []);
  const accountList = (accts.data && accts.data.accounts) || [];
  const [description, setDescription] = useState('');
  const [date, setDate] = useState(todayISO());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);
  const categories = Object.keys(categoryStyles);

  async function save() {
    const amt = parseFloat(amount.replace(',', '.'));
    if (isNaN(amt) || amt <= 0) {
      setError('Enter an amount greater than 0.');
      return;
    }
    if (!ISO.test(date.trim())) {
      setError('Enter the date as YYYY-MM-DD, for example 2026-07-15.');
      return;
    }
    if (kind === 'expense' && !category && !description.trim()) {
      setError('Add a short description so the AI can pick a category, or choose one yourself.');
      return;
    }
    setError('');
    setBusy(true);
    try {
      const body = {
        date: date.trim(),
        amount: amt,
        type: kind,
        merchant: description.trim().slice(0, 160),
        description: description.trim().slice(0, 255),
      };
      if (kind === 'expense' && category) body.category = category;
      if (accountId) body.account_id = accountId;
      const saved = await api.createTransaction(body);
      if (onSaved) onSaved();
      setResult(saved);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  if (result) {
    const needsReview = result.type === 'expense' && (!result.category || result.category === 'Needs review');
    return (
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.handle} />
        <Text style={styles.title}>Saved ✅</Text>
        <Text style={styles.resultLine}>
          {result.type === 'income' ? '+' : '-'} K {result.amount.toFixed(2)} on {result.date}
        </Text>
        {result.type === 'expense' && (
          <View style={styles.panel}>
            {needsReview ? (
              <Text style={styles.panelText}>
                The AI wasn't sure about this one, so it is marked "Needs review". Open it in History to
                choose a category.
              </Text>
            ) : result.categorySource === 'predicted' ? (
              <Text style={styles.panelText}>
                AI category: <Text style={styles.bold}>{result.category}</Text>
                {result.categoryConfidence != null
                  ? ` (${Math.round(result.categoryConfidence * 100)}% sure)`
                  : ''}
                . You can change it in History.
              </Text>
            ) : (
              <Text style={styles.panelText}>
                Category: <Text style={styles.bold}>{result.category}</Text>
              </Text>
            )}
          </View>
        )}
        {result.flagged && (
          <View style={[styles.panel, { backgroundColor: '#FDF3EE' }]}>
            <Text style={[styles.panelText, { color: Colors.over }]}>
              ⚠️ This amount is unusual compared with your past spending in this category.
            </Text>
          </View>
        )}
        <TouchableOpacity style={styles.saveButton} onPress={onDone}>
          <Text style={styles.saveButtonText}>Done</Text>
        </TouchableOpacity>
      </ScrollView>
    );
  }

  return (
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <View style={styles.handle} />
      <Text style={styles.title}>Add {kind === 'expense' ? 'Expense' : 'Income'}</Text>

      {onPaste ? (
        <TouchableOpacity style={styles.pasteLink} onPress={onPaste}>
          <Text style={styles.pasteLinkText}>📩 Paste a payment message (MTN, Airtel, bank) instead</Text>
        </TouchableOpacity>
      ) : null}
      {onScan ? (
        <TouchableOpacity style={styles.pasteLink} onPress={onScan}>
          <Text style={styles.pasteLinkText}>📷 Scan a receipt instead</Text>
        </TouchableOpacity>
      ) : null}

      <View style={styles.toggleRow}>
        {['expense', 'income'].map((k) => (
          <TouchableOpacity
            key={k}
            style={[styles.toggle, kind === k && styles.toggleOn]}
            onPress={() => setKind(k)}
          >
            <Text style={[styles.toggleText, kind === k && { color: '#FFFFFF' }]}>
              {k === 'expense' ? 'Expense' : 'Income'}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      <FieldLabel text={`Amount (${CURRENCY})`} />
      <TextInput
        style={styles.input}
        placeholder="0.00"
        placeholderTextColor={Colors.muted}
        keyboardType="decimal-pad"
        value={amount}
        onChangeText={setAmount}
      />

      {kind === 'expense' && (
        <>
          <FieldLabel text="Category" />
          <View style={styles.chipWrap}>
            <TouchableOpacity
              style={[styles.chip, !category && { backgroundColor: Colors.navy }]}
              onPress={() => setCategory(null)}
            >
              <Text style={styles.chipEmoji}>✨</Text>
              <Text style={[styles.chipLabel, !category && { color: '#FFFFFF', fontWeight: '700' }]}>
                Auto (AI)
              </Text>
            </TouchableOpacity>
            {categories.map((c) => {
              const selected = category === c;
              const style = categoryStyles[c];
              return (
                <TouchableOpacity
                  key={c}
                  style={[styles.chip, selected && { backgroundColor: style.color }]}
                  onPress={() => setCategory(c)}
                >
                  <Text style={styles.chipEmoji}>{style.emoji}</Text>
                  <Text style={[styles.chipLabel, selected && { color: '#FFFFFF', fontWeight: '700' }]}>{c}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </>
      )}

      {accountList.length > 0 && (
        <>
          <FieldLabel text={kind === 'expense' ? 'Paid from' : 'Received into'} />
          <View style={styles.chipWrap}>
            <TouchableOpacity
              style={[styles.chip, !accountId && { backgroundColor: Colors.navy }]}
              onPress={() => setAccountId(null)}
            >
              <Text style={[styles.chipLabel, !accountId && { color: '#FFFFFF', fontWeight: '700' }]}>
                Not set
              </Text>
            </TouchableOpacity>
            {accountList.map((a) => {
              const selected = accountId === a.id;
              return (
                <TouchableOpacity
                  key={a.id}
                  style={[styles.chip, selected && { backgroundColor: Colors.blue }]}
                  onPress={() => setAccountId(a.id)}
                >
                  <Text style={[styles.chipLabel, selected && { color: '#FFFFFF', fontWeight: '700' }]}>
                    {a.name}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </>
      )}

      <FieldLabel text="Description" />
      <TextInput
        style={styles.input}
        placeholder={kind === 'expense' ? 'e.g. SHOPRITE Manda Hill' : 'e.g. Salary'}
        placeholderTextColor={Colors.muted}
        value={description}
        onChangeText={setDescription}
      />

      <FieldLabel text="Date (YYYY-MM-DD)" />
      <TextInput
        style={styles.input}
        placeholder="2026-07-15"
        placeholderTextColor={Colors.muted}
        value={date}
        onChangeText={setDate}
        autoCapitalize="none"
        autoCorrect={false}
      />

      {error ? <Text style={styles.error}>{error}</Text> : null}

      <TouchableOpacity style={[styles.saveButton, busy && { opacity: 0.7 }]} onPress={save} disabled={busy}>
        {busy ? (
          <ActivityIndicator color={Colors.navy} />
        ) : (
          <Text style={styles.saveButtonText}>Save {kind === 'expense' ? 'Expense' : 'Income'}</Text>
        )}
      </TouchableOpacity>
      <TouchableOpacity style={styles.cancel} onPress={onDone} disabled={busy}>
        <Text style={styles.cancelText}>Cancel</Text>
      </TouchableOpacity>
    </ScrollView>
  );
}

function FieldLabel({ text }) {
  return <Text style={styles.fieldLabel}>{text}</Text>;
}

const styles = StyleSheet.create({
  content: { padding: 20, paddingBottom: 32 },
  handle: { width: 40, height: 4, borderRadius: 4, backgroundColor: Colors.panelBg, alignSelf: 'center', marginBottom: 16 },
  title: { fontSize: 20, fontWeight: '800', color: Colors.ink, marginBottom: 16 },
  toggleRow: { flexDirection: 'row', backgroundColor: Colors.panelBg, borderRadius: 12, padding: 3, marginBottom: 18 },
  toggle: { flex: 1, paddingVertical: 9, alignItems: 'center', borderRadius: 10 },
  toggleOn: { backgroundColor: Colors.blue },
  toggleText: { fontWeight: '700', color: Colors.muted, fontSize: 13 },
  fieldLabel: { fontSize: 12.5, color: Colors.muted, fontWeight: '600', marginBottom: 6 },
  input: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#C7D3DC',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    color: Colors.ink,
    marginBottom: 16,
  },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', marginBottom: 16 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.panelBg,
    borderRadius: 20,
    paddingVertical: 8,
    paddingHorizontal: 12,
    marginRight: 8,
    marginBottom: 8,
  },
  chipEmoji: { fontSize: 14, marginRight: 6 },
  chipLabel: { fontSize: 12, color: Colors.ink },
  error: { color: Colors.over, fontSize: 12.5, marginBottom: 12, lineHeight: 17 },
  saveButton: {
    backgroundColor: Colors.gold,
    borderRadius: 14,
    paddingVertical: 16,
    alignItems: 'center',
    marginTop: 8,
    minHeight: 52,
    justifyContent: 'center',
  },
  saveButtonText: { color: Colors.navy, fontWeight: '700', fontSize: 15 },
  cancel: { alignItems: 'center', paddingVertical: 14 },
  cancelText: { color: Colors.muted, fontWeight: '600' },
  pasteLink: { backgroundColor: Colors.panelBg, borderRadius: 12, paddingVertical: 11, paddingHorizontal: 14, marginBottom: 10 },
  pasteLinkText: { color: Colors.blue, fontWeight: '700', fontSize: 13 },
  resultLine: { fontSize: 15, color: Colors.ink, marginBottom: 14 },
  panel: { backgroundColor: Colors.panelBg, borderRadius: 14, padding: 14, marginBottom: 12 },
  panelText: { fontSize: 13, color: Colors.ink, lineHeight: 19 },
  bold: { fontWeight: '800' },
});
