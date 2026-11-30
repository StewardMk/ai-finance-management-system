import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
  Alert,
  StyleSheet,
} from 'react-native';
import { Colors, accountKinds, kindInfo } from '../theme';
import { api, useApi, money, todayISO } from '../api';
import { Loading, ErrorBox } from '../components/Status';

// Where the user keeps money (Airtel Money, MoMo, banks, cash), with live
// balances, and moving money between them. Moving money is a transfer, so it
// never counts as spending or income.
const ISO = /^\d{4}-\d{2}-\d{2}$/;

export default function AccountsScreen({ onDone, onChanged }) {
  const accts = useApi(() => api.accounts(), []);
  const [mode, setMode] = useState('list'); // list | add | transfer

  const list = (accts.data && accts.data.accounts) || [];

  function changed() {
    accts.reload();
    if (onChanged) onChanged();
    setMode('list');
  }

  if (!accts.data && accts.loading) return <Loading label="Loading your accounts…" />;
  if (!accts.data && accts.error) return <ErrorBox message={accts.error} onRetry={accts.reload} />;

  if (mode === 'add') return <AddAccount onCancel={() => setMode('list')} onSaved={changed} />;
  if (mode === 'transfer')
    return <Transfer accounts={list} onCancel={() => setMode('list')} onSaved={changed} />;

  function confirmDelete(a) {
    Alert.alert('Delete account', `Delete "${a.name}"? Accounts that have transactions can't be deleted.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await api.deleteAccount(a.id);
            changed();
          } catch (e) {
            Alert.alert("Couldn't delete", e.message);
          }
        },
      },
    ]);
  }

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <View style={styles.handle} />
      <Text style={styles.title}>Your accounts</Text>

      <View style={styles.totalCard}>
        <Text style={styles.totalLabel}>Total balance</Text>
        <Text style={styles.totalValue}>K {money(accts.data.totalBalance)}</Text>
      </View>

      {list.length === 0 ? (
        <Text style={styles.note}>
          No accounts yet. Add each place you keep money, like Airtel Money, MTN MoMo or a bank.
        </Text>
      ) : (
        list.map((a) => {
          const k = kindInfo(a.kind);
          return (
            <View key={a.id} style={styles.row}>
              <Text style={styles.rowEmoji}>{k.emoji}</Text>
              <View style={{ flex: 1 }}>
                <Text style={styles.rowName}>{a.name}</Text>
                <Text style={styles.rowKind}>{k.label}</Text>
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <Text style={[styles.rowBalance, a.balance < 0 && { color: Colors.over }]}>
                  K {money(a.balance)}
                </Text>
                <TouchableOpacity onPress={() => confirmDelete(a)}>
                  <Text style={styles.rowDelete}>Delete</Text>
                </TouchableOpacity>
              </View>
            </View>
          );
        })
      )}

      {accts.data.unassignedCount > 0 && list.length > 0 ? (
        <Text style={styles.note}>
          {accts.data.unassignedCount} older transaction{accts.data.unassignedCount === 1 ? ' is' : 's are'} not
          linked to an account, so they are not in these balances.
        </Text>
      ) : null}

      <TouchableOpacity style={styles.primary} onPress={() => setMode('add')}>
        <Text style={styles.primaryText}>+ Add account</Text>
      </TouchableOpacity>
      <TouchableOpacity
        style={[styles.secondary, list.length < 2 && { opacity: 0.4 }]}
        onPress={() => setMode('transfer')}
        disabled={list.length < 2}
      >
        <Text style={styles.secondaryText}>⇄ Move money between accounts</Text>
      </TouchableOpacity>
      <TouchableOpacity style={styles.cancel} onPress={onDone}>
        <Text style={styles.cancelText}>Close</Text>
      </TouchableOpacity>
    </ScrollView>
  );
}

function AddAccount({ onCancel, onSaved }) {
  const [name, setName] = useState('');
  const [kind, setKind] = useState('mobile_money');
  const [opening, setOpening] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function save() {
    const bal = opening.trim() === '' ? 0 : parseFloat(opening.replace(',', '.'));
    if (!name.trim()) return setError('Give the account a name, like "Airtel Money".');
    if (isNaN(bal) || bal < 0) return setError('Enter the current balance as a number (0 or more).');
    setError('');
    setBusy(true);
    try {
      await api.createAccount({ name: name.trim(), kind, opening_balance: bal });
      onSaved();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <View style={styles.handle} />
      <Text style={styles.title}>Add account</Text>
      <Text style={styles.label}>Name</Text>
      <TextInput
        style={styles.input}
        placeholder="e.g. Airtel Money"
        placeholderTextColor={Colors.muted}
        value={name}
        onChangeText={setName}
      />
      <Text style={styles.label}>Type</Text>
      <View style={styles.chipWrap}>
        {accountKinds.map((k) => (
          <Chip key={k.key} on={kind === k.key} onPress={() => setKind(k.key)} text={`${k.emoji} ${k.label}`} />
        ))}
      </View>
      <Text style={styles.label}>Balance right now (ZMW)</Text>
      <TextInput
        style={styles.input}
        placeholder="0.00"
        placeholderTextColor={Colors.muted}
        keyboardType="decimal-pad"
        value={opening}
        onChangeText={setOpening}
      />
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <TouchableOpacity style={[styles.primary, busy && { opacity: 0.7 }]} onPress={save} disabled={busy}>
        {busy ? <ActivityIndicator color={Colors.navy} /> : <Text style={styles.primaryText}>Save account</Text>}
      </TouchableOpacity>
      <TouchableOpacity style={styles.cancel} onPress={onCancel} disabled={busy}>
        <Text style={styles.cancelText}>Cancel</Text>
      </TouchableOpacity>
    </ScrollView>
  );
}

function Transfer({ accounts, onCancel, onSaved }) {
  const [from, setFrom] = useState(accounts[0] ? accounts[0].id : null);
  const [to, setTo] = useState(accounts[1] ? accounts[1].id : null);
  const [amount, setAmount] = useState('');
  const [fee, setFee] = useState('');
  const [date, setDate] = useState(todayISO());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function save() {
    const amt = parseFloat(amount.replace(',', '.'));
    const f = fee.trim() === '' ? 0 : parseFloat(fee.replace(',', '.'));
    if (from === to) return setError('Choose two different accounts.');
    if (isNaN(amt) || amt <= 0) return setError('Enter an amount greater than 0.');
    if (isNaN(f) || f < 0) return setError('The fee must be 0 or more.');
    if (!ISO.test(date.trim())) return setError('Enter the date as YYYY-MM-DD, for example 2026-07-15.');
    setError('');
    setBusy(true);
    try {
      await api.createTransfer({
        from_account_id: from,
        to_account_id: to,
        amount: amt,
        fee: f,
        date: date.trim(),
      });
      onSaved();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <View style={styles.handle} />
      <Text style={styles.title}>Move money</Text>
      <Text style={styles.label}>From</Text>
      <View style={styles.chipWrap}>
        {accounts.map((a) => (
          <Chip key={a.id} on={from === a.id} onPress={() => setFrom(a.id)} text={a.name} />
        ))}
      </View>
      <Text style={styles.label}>To</Text>
      <View style={styles.chipWrap}>
        {accounts.map((a) => (
          <Chip key={a.id} on={to === a.id} onPress={() => setTo(a.id)} text={a.name} />
        ))}
      </View>
      <Text style={styles.label}>Amount (ZMW)</Text>
      <TextInput
        style={styles.input}
        placeholder="0.00"
        placeholderTextColor={Colors.muted}
        keyboardType="decimal-pad"
        value={amount}
        onChangeText={setAmount}
      />
      <Text style={styles.label}>Fee charged (optional)</Text>
      <TextInput
        style={styles.input}
        placeholder="0.00"
        placeholderTextColor={Colors.muted}
        keyboardType="decimal-pad"
        value={fee}
        onChangeText={setFee}
      />
      <Text style={styles.label}>Date (YYYY-MM-DD)</Text>
      <TextInput
        style={styles.input}
        value={date}
        onChangeText={setDate}
        autoCapitalize="none"
        autoCorrect={false}
      />
      <Text style={styles.note}>
        A transfer is not spending. Only the fee is counted as an expense.
      </Text>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <TouchableOpacity style={[styles.primary, busy && { opacity: 0.7 }]} onPress={save} disabled={busy}>
        {busy ? <ActivityIndicator color={Colors.navy} /> : <Text style={styles.primaryText}>Move money</Text>}
      </TouchableOpacity>
      <TouchableOpacity style={styles.cancel} onPress={onCancel} disabled={busy}>
        <Text style={styles.cancelText}>Cancel</Text>
      </TouchableOpacity>
    </ScrollView>
  );
}

function Chip({ on, onPress, text }) {
  return (
    <TouchableOpacity style={[styles.chip, on && { backgroundColor: Colors.blue }]} onPress={onPress}>
      <Text style={[styles.chipLabel, on && { color: '#FFFFFF', fontWeight: '700' }]}>{text}</Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  content: { padding: 20, paddingBottom: 32 },
  handle: { width: 40, height: 4, borderRadius: 4, backgroundColor: Colors.panelBg, alignSelf: 'center', marginBottom: 16 },
  title: { fontSize: 20, fontWeight: '800', color: Colors.ink, marginBottom: 16 },
  totalCard: { backgroundColor: Colors.navy, borderRadius: 16, padding: 18, marginBottom: 16 },
  totalLabel: { color: '#C7D3DC', fontSize: 12, fontWeight: '600' },
  totalValue: { color: '#FFFFFF', fontSize: 28, fontWeight: '800', marginTop: 2 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.panelBg,
    borderRadius: 14,
    padding: 14,
    marginBottom: 10,
  },
  rowEmoji: { fontSize: 22, marginRight: 12 },
  rowName: { fontSize: 15, fontWeight: '700', color: Colors.ink },
  rowKind: { fontSize: 11.5, color: Colors.muted, marginTop: 2 },
  rowBalance: { fontSize: 15, fontWeight: '800', color: Colors.navy },
  rowDelete: { fontSize: 11.5, color: Colors.muted, marginTop: 6 },
  note: { fontSize: 12, color: Colors.muted, lineHeight: 17, marginBottom: 12 },
  label: { fontSize: 12.5, color: Colors.muted, fontWeight: '600', marginBottom: 6 },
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
    backgroundColor: Colors.panelBg,
    borderRadius: 20,
    paddingVertical: 8,
    paddingHorizontal: 12,
    marginRight: 8,
    marginBottom: 8,
  },
  chipLabel: { fontSize: 12.5, color: Colors.ink },
  error: { color: Colors.over, fontSize: 12.5, marginBottom: 12, lineHeight: 17 },
  primary: {
    backgroundColor: Colors.gold,
    borderRadius: 14,
    paddingVertical: 16,
    alignItems: 'center',
    marginTop: 6,
    minHeight: 52,
    justifyContent: 'center',
  },
  primaryText: { color: Colors.navy, fontWeight: '700', fontSize: 15 },
  secondary: {
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: 10,
    borderWidth: 1.5,
    borderColor: Colors.blue,
  },
  secondaryText: { color: Colors.blue, fontWeight: '700', fontSize: 14 },
  cancel: { alignItems: 'center', paddingVertical: 14 },
  cancelText: { color: Colors.muted, fontWeight: '600' },
});
