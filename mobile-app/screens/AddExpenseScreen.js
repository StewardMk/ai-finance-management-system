import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
} from 'react-native';
import { Colors, categoryStyles } from '../theme';
import { currency } from '../mockData';

// Matches the input-design mock shown in the 1st Review deck
// (Slide 3, Panel D): Amount, Category, Description, Date, Save.
// POSTs to /api/transactions once the backend exists.
// No date-picker package: a simple text field stands in for it, since a
// full calendar picker isn't worth an extra dependency for this mock.
export default function AddExpenseScreen({ onDone }) {
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState(null);
  const [description, setDescription] = useState('');
  const [date, setDate] = useState('30 / 09 / 2026');
  const categories = Object.keys(categoryStyles);

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <View style={styles.handle} />
      <Text style={styles.title}>Add Expense</Text>

      <FieldLabel text={`Amount (${currency})`} />
      <TextInput
        style={styles.input}
        placeholder="0.00"
        placeholderTextColor={Colors.muted}
        keyboardType="decimal-pad"
        value={amount}
        onChangeText={setAmount}
      />

      <FieldLabel text="Category" />
      <View style={styles.chipWrap}>
        {categories.map((c) => {
          const selected = category === c;
          const style = categoryStyles[c];
          return (
            <TouchableOpacity
              key={c}
              style={[
                styles.chip,
                selected && { backgroundColor: style.color },
              ]}
              onPress={() => setCategory(c)}
            >
              <Text style={styles.chipEmoji}>{style.emoji}</Text>
              <Text
                style={[
                  styles.chipLabel,
                  selected && { color: '#FFFFFF', fontWeight: '700' },
                ]}
              >
                {c}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      <FieldLabel text="Description" />
      <TextInput
        style={styles.input}
        placeholder="e.g. TOTAL Kabulonga"
        placeholderTextColor={Colors.muted}
        value={description}
        onChangeText={setDescription}
      />

      <FieldLabel text="Date" />
      <TextInput
        style={styles.input}
        placeholder="DD / MM / YYYY"
        placeholderTextColor={Colors.muted}
        value={date}
        onChangeText={setDate}
      />

      <TouchableOpacity style={styles.saveButton} onPress={onDone}>
        <Text style={styles.saveButtonText}>Save Expense</Text>
      </TouchableOpacity>
    </ScrollView>
  );
}

function FieldLabel({ text }) {
  return <Text style={styles.fieldLabel}>{text}</Text>;
}

const styles = StyleSheet.create({
  content: { padding: 20, paddingBottom: 32 },
  handle: {
    width: 40,
    height: 4,
    borderRadius: 4,
    backgroundColor: Colors.panelBg,
    alignSelf: 'center',
    marginBottom: 16,
  },
  title: { fontSize: 20, fontWeight: '800', color: Colors.ink, marginBottom: 20 },
  fieldLabel: {
    fontSize: 12.5,
    color: Colors.muted,
    fontWeight: '600',
    marginBottom: 6,
  },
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
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginBottom: 16,
  },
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
  saveButton: {
    backgroundColor: Colors.gold,
    borderRadius: 14,
    paddingVertical: 16,
    alignItems: 'center',
    marginTop: 8,
  },
  saveButtonText: { color: Colors.navy, fontWeight: '700', fontSize: 15 },
});
