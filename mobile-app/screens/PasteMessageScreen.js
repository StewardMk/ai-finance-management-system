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
import { api, useApi, money } from '../api';

// Paste one or more payment messages (MTN MoMo, Airtel Money, ZICB, Izwe receipts).
// POST /api/messages/parse reads them and returns drafts; NOTHING is saved until you
// press Save on a draft, so you always review first. Works without any extra packages
// or permissions: long-press in the box and choose Paste.
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const categories = Object.keys(categoryStyles);

export default function PasteMessageScreen({ onDone, onSaved }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [items, setItems] = useState(null);
  const accts = useApi(() => api.accounts(), []);
  const accounts = (accts.data && accts.data.accounts) || [];

  async function read() {
    // Messages separated by a blank line are sent separately; the server also
    // splits messages pasted one per line.
    const messages = text
      .split(/\n\s*\n/)
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 20);
    if (!messages.length) {
      setError('Paste at least one message first.');
      return;
    }
    setError('');
    setBusy(true);
    try {
      const r = await api.parseMessages(messages);
      setItems(r.items);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  const drafts = (items || []).filter((i) => i.status === 'parsed');
  const skipped = (items || []).filter((i) => i.status !== 'parsed');

  return (
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <View style={styles.handle} />
      <Text style={styles.title}>Paste a payment message</Text>

      {items === null ? (
        <>
          <Text style={styles.help}>
            Copy the SMS from MTN MoMo, Airtel Money or your bank and paste it here. You can paste
            several; leave a blank line between them. You check each one before it is saved.
          </Text>
          <TextInput
            style={[styles.input, styles.textarea]}
            placeholder="Paste message(s) here…"
            placeholderTextColor={Colors.muted}
            multiline
            value={text}
            onChangeText={setText}
            autoCorrect={false}
          />
          {error ? <Text style={styles.error}>{error}</Text> : null}
          <TouchableOpacity style={[styles.primary, busy && { opacity: 0.7 }]} onPress={read} disabled={busy}>
            {busy ? <ActivityIndicator color={Colors.navy} /> : <Text style={styles.primaryText}>Read message</Text>}
          </TouchableOpacity>
          <TouchableOpacity style={styles.cancel} onPress={onDone} disabled={busy}>
            <Text style={styles.cancelText}>Cancel</Text>
          </TouchableOpacity>
        </>
      ) : (
        <>
          <Text style={styles.help}>
            {drafts.length === 0
              ? 'No payments found in what you pasted.'
              : `Found ${drafts.length} payment${drafts.length === 1 ? '' : 's'}. Check each one, then tap Save.`}
          </Text>

          {drafts.map((it, i) => (
            <DraftCard key={`${i}-${it.reference}-${it.amount}`} item={it} accounts={accounts} onSaved={onSaved} />
          ))}

          {skipped.length > 0 && (
            <View style={styles.skipBox}>
              <Text style={styles.skipTitle}>Not saved ({skipped.length})</Text>
              {skipped.map((s, i) => (
                <Text key={i} style={styles.skipLine}>
                  • Message {s.index + 1}:{' '}
                  {s.status === 'ignored' ? `ignored (${s.reason})` : "couldn't be read, so it was left out"}
                </Text>
              ))}
            </View>
          )}

          <TouchableOpacity
            style={styles.secondary}
            onPress={() => {
              setItems(null);
              setText('');
            }}
          >
            <Text style={styles.secondaryText}>Paste another</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.primary} onPress={onDone}>
            <Text style={styles.primaryText}>Done</Text>
          </TouchableOpacity>
        </>
      )}
    </ScrollView>
  );
}

function DraftCard({ item, accounts, onSaved }) {
  const isTransfer = item.suggestedType.startsWith('transfer');
  const isIncome = item.suggestedType === 'income';
  const [merchant, setMerchant] = useState(item.merchant);
  const [date, setDate] = useState(item.date);
  const [category, setCategory] = useState(item.categoryHint || null); // null = Auto (AI)
  const [accountId, setAccountId] = useState(item.suggestedAccountId);
  const [fromId, setFromId] = useState(item.suggestedFromAccountId);
  const [toId, setToId] = useState(item.suggestedToAccountId);
  const [fx, setFx] = useState('');
  const [showCats, setShowCats] = useState(false);
  const [state, setState] = useState('idle'); // idle | saving | saved | skipped
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);

  const sign = isTransfer ? '⇄' : isIncome ? '+' : '-';
  const color = isTransfer ? Colors.blue : isIncome ? Colors.good : Colors.ink;
  const exact = item.duplicate === 'exact';

  async function save() {
    let amt = item.amount;
    if (item.needsFx) {
      amt = parseFloat(fx.replace(',', '.'));
      if (isNaN(amt) || amt <= 0) {
        setError(`This was charged in ${item.currency}. Enter what it cost in ZMW.`);
        return;
      }
    }
    if (!ISO.test(date.trim())) {
      setError('Enter the date as YYYY-MM-DD.');
      return;
    }
    if (isTransfer && (!fromId || !toId || fromId === toId)) {
      setError(
        accounts.length < 2
          ? 'A transfer needs two accounts. Add them from the Home screen first.'
          : 'Choose two different accounts.'
      );
      return;
    }
    if (!isTransfer && accounts.length > 0 && !accountId) {
      setError(isIncome ? 'Choose which account received it.' : 'Choose which account this was paid from.');
      return;
    }
    setError('');
    setState('saving');
    try {
      if (isTransfer) {
        await api.createTransfer({
          from_account_id: fromId,
          to_account_id: toId,
          amount: amt,
          fee: 0,
          date: date.trim(),
          note: (item.description || item.label).slice(0, 160),
        });
        setResult({ transfer: true });
      } else {
        const body = {
          date: date.trim(),
          amount: amt,
          type: item.suggestedType,
          merchant: merchant.trim().slice(0, 160),
          description: item.description.slice(0, 255),
        };
        if (!isIncome && category) body.category = category;
        if (accountId) body.account_id = accountId;
        setResult(await api.createTransaction(body));
      }
      setState('saved');
      if (onSaved) onSaved();
    } catch (e) {
      setError(e.message);
      setState('idle');
    }
  }

  if (state === 'skipped') return null;

  return (
    <View style={[styles.card, (state === 'saved' || exact) && { opacity: 0.75 }]}>
      <View style={styles.cardTop}>
        <View style={{ flex: 1 }}>
          <Text style={styles.cardLabel}>{item.label}</Text>
          <Text style={styles.cardWho} numberOfLines={1}>
            {item.merchant || item.counterparty || '—'}
          </Text>
        </View>
        <Text style={[styles.cardAmount, { color }]}>
          {sign} {item.currency === 'ZMW' ? 'K ' : `${item.currency} `}
          {money(item.amount)}
        </Text>
      </View>

      {item.confidence < 0.7 && state !== 'saved' ? (
        <Text style={styles.warn}>⚠️ The message didn't say much, so please check this one.</Text>
      ) : null}
      {exact ? <Text style={styles.warn}>Already saved: this message is in your history.</Text> : null}
      {item.duplicate === 'possible' && state !== 'saved' ? (
        <Text style={styles.warn}>
          You already have an entry for the same amount on this day. Save only if it is a different payment.
        </Text>
      ) : null}
      {item.notes.map((n, i) => (
        <Text key={i} style={styles.note}>
          {n}
        </Text>
      ))}

      {state === 'saved' ? (
        <SavedLine result={result} />
      ) : exact ? null : (
        <>
          {item.needsFx && (
            <>
              <Text style={styles.fieldLabel}>Cost in ZMW (charged in {item.currency})</Text>
              <TextInput
                style={styles.input}
                placeholder="0.00"
                placeholderTextColor={Colors.muted}
                keyboardType="decimal-pad"
                value={fx}
                onChangeText={setFx}
              />
            </>
          )}

          {!isTransfer && (
            <>
              <Text style={styles.fieldLabel}>{isIncome ? 'From' : 'Paid to'}</Text>
              <TextInput style={styles.input} value={merchant} onChangeText={setMerchant} placeholder="Name" placeholderTextColor={Colors.muted} />
            </>
          )}

          <Text style={styles.fieldLabel}>Date (YYYY-MM-DD){item.dateAssumed ? ' · not in the message, please check' : ''}</Text>
          <TextInput style={styles.input} value={date} onChangeText={setDate} autoCapitalize="none" autoCorrect={false} />

          {isTransfer ? (
            <>
              <AccountChips label="From account" accounts={accounts} value={fromId} onChange={setFromId} />
              <AccountChips label="To account" accounts={accounts} value={toId} onChange={setToId} />
            </>
          ) : (
            <AccountChips
              label={isIncome ? 'Received into' : 'Paid from'}
              accounts={accounts}
              value={accountId}
              onChange={setAccountId}
            />
          )}

          {!isTransfer && !isIncome && (
            <>
              <TouchableOpacity onPress={() => setShowCats((v) => !v)}>
                <Text style={styles.link}>
                  Category: {category ? `${categoryStyles[category].emoji} ${category}` : '✨ Auto (AI)'} · change
                </Text>
              </TouchableOpacity>
              {showCats && (
                <View style={styles.chipWrap}>
                  <Chip label="✨ Auto (AI)" on={!category} onPress={() => setCategory(null)} color={Colors.navy} />
                  {categories.map((c) => (
                    <Chip
                      key={c}
                      label={`${categoryStyles[c].emoji} ${c}`}
                      on={category === c}
                      onPress={() => setCategory(c)}
                      color={categoryStyles[c].color}
                    />
                  ))}
                </View>
              )}
            </>
          )}

          {error ? <Text style={styles.error}>{error}</Text> : null}

          <View style={styles.row}>
            <TouchableOpacity
              style={[styles.save, state === 'saving' && { opacity: 0.7 }]}
              onPress={save}
              disabled={state === 'saving'}
            >
              {state === 'saving' ? (
                <ActivityIndicator color={Colors.navy} />
              ) : (
                <Text style={styles.primaryText}>{isTransfer ? 'Save transfer' : 'Save'}</Text>
              )}
            </TouchableOpacity>
            <TouchableOpacity style={styles.skip} onPress={() => setState('skipped')} disabled={state === 'saving'}>
              <Text style={styles.cancelText}>Skip</Text>
            </TouchableOpacity>
          </View>
        </>
      )}
    </View>
  );
}

function SavedLine({ result }) {
  if (!result) return null;
  if (result.transfer) return <Text style={styles.saved}>Saved ✅ as a transfer (not counted as spending).</Text>;
  const review = result.type === 'expense' && (!result.category || result.category === 'Needs review');
  return (
    <Text style={styles.saved}>
      Saved ✅{' '}
      {result.type === 'expense'
        ? review
          ? 'The AI wasn\'t sure of the category: choose one in History.'
          : `Category: ${result.category}`
        : ''}
      {result.flagged ? '  ⚠️ unusual amount' : ''}
    </Text>
  );
}

function AccountChips({ label, accounts, value, onChange, allowNone }) {
  if (!accounts.length) return null;
  return (
    <>
      <Text style={styles.fieldLabel}>{label}</Text>
      <View style={styles.chipWrap}>
        {allowNone && <Chip label="Not set" on={!value} onPress={() => onChange(null)} color={Colors.navy} />}
        {accounts.map((a) => (
          <Chip key={a.id} label={a.name} on={value === a.id} onPress={() => onChange(a.id)} color={Colors.blue} />
        ))}
      </View>
    </>
  );
}

function Chip({ label, on, onPress, color }) {
  return (
    <TouchableOpacity style={[styles.chip, on && { backgroundColor: color }]} onPress={onPress}>
      <Text style={[styles.chipLabel, on && { color: '#FFFFFF', fontWeight: '700' }]}>{label}</Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  content: { padding: 20, paddingBottom: 32 },
  handle: { width: 40, height: 4, borderRadius: 4, backgroundColor: Colors.panelBg, alignSelf: 'center', marginBottom: 16 },
  title: { fontSize: 20, fontWeight: '800', color: Colors.ink, marginBottom: 10 },
  help: { fontSize: 13, color: Colors.muted, lineHeight: 19, marginBottom: 14 },
  input: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#C7D3DC',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontSize: 14,
    color: Colors.ink,
    marginBottom: 12,
  },
  textarea: { minHeight: 150, textAlignVertical: 'top' },
  fieldLabel: { fontSize: 12.5, color: Colors.muted, fontWeight: '600', marginBottom: 6 },
  error: { color: Colors.over, fontSize: 12.5, marginBottom: 10, lineHeight: 17 },
  primary: {
    backgroundColor: Colors.gold,
    borderRadius: 14,
    paddingVertical: 15,
    alignItems: 'center',
    marginTop: 6,
    minHeight: 50,
    justifyContent: 'center',
  },
  primaryText: { color: Colors.navy, fontWeight: '700', fontSize: 15 },
  secondary: {
    backgroundColor: Colors.panelBg,
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: 6,
  },
  secondaryText: { color: Colors.blue, fontWeight: '700', fontSize: 14 },
  cancel: { alignItems: 'center', paddingVertical: 14 },
  cancelText: { color: Colors.muted, fontWeight: '600' },
  card: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#DCE5EA',
    borderRadius: 16,
    padding: 14,
    marginBottom: 12,
  },
  cardTop: { flexDirection: 'row', alignItems: 'center', marginBottom: 8 },
  cardLabel: { fontSize: 11.5, color: Colors.muted, fontWeight: '700', textTransform: 'uppercase' },
  cardWho: { fontSize: 15, color: Colors.ink, fontWeight: '700', marginTop: 2 },
  cardAmount: { fontSize: 17, fontWeight: '800', marginLeft: 8 },
  warn: { fontSize: 12.5, color: Colors.over, lineHeight: 17, marginBottom: 6 },
  note: { fontSize: 12, color: Colors.muted, lineHeight: 17, marginBottom: 6 },
  saved: { fontSize: 13, color: Colors.good, fontWeight: '700', marginTop: 4 },
  link: { fontSize: 13, color: Colors.blue, fontWeight: '600', marginBottom: 10 },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', marginBottom: 8 },
  chip: {
    backgroundColor: Colors.panelBg,
    borderRadius: 20,
    paddingVertical: 7,
    paddingHorizontal: 12,
    marginRight: 8,
    marginBottom: 8,
  },
  chipLabel: { fontSize: 12, color: Colors.ink },
  row: { flexDirection: 'row', alignItems: 'center', marginTop: 4 },
  save: {
    flex: 1,
    backgroundColor: Colors.gold,
    borderRadius: 12,
    paddingVertical: 13,
    alignItems: 'center',
    minHeight: 46,
    justifyContent: 'center',
  },
  skip: { paddingHorizontal: 18, paddingVertical: 13 },
  skipBox: { backgroundColor: Colors.panelBg, borderRadius: 14, padding: 14, marginBottom: 8 },
  skipTitle: { fontSize: 13, fontWeight: '700', color: Colors.ink, marginBottom: 6 },
  skipLine: { fontSize: 12.5, color: Colors.muted, lineHeight: 18 },
});
