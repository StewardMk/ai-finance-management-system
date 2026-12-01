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
import * as ImagePicker from 'expo-image-picker';
import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import { Colors, categoryStyles } from '../theme';
import { api, useApi } from '../api';
import { parseReceipt, receiptScore } from '../receipt';

// Scan a receipt: photo -> text recognised ON THE PHONE (Google ML Kit) -> draft expense.
// The photo and the recognised text never leave the phone; only the amount, shop name,
// date and category you confirm are sent when you press Save. Handwritten receipts are
// hard to read, so every field can be edited before saving.
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const categories = Object.keys(categoryStyles);
const GOOD_ENOUGH = 24; // receiptScore above this: no need to try other rotations

// The recogniser is a native module that Expo Go does not include, so load it lazily.
function loadRecogniser() {
  try {
    const mod = require('expo-text-extractor');
    return mod && mod.isSupported ? mod : null;
  } catch (e) {
    return null;
  }
}

// Photos from some apps arrive sideways, so try the other orientations when the first
// read finds little that looks like a receipt.
async function readReceipt(uri, mod) {
  let best = { score: -1, lines: [] };
  for (const deg of [0, 90, 270, 180]) {
    let src = uri;
    if (deg) {
      try {
        const r = await manipulateAsync(uri, [{ rotate: deg }], { compress: 0.9, format: SaveFormat.JPEG });
        src = r.uri;
      } catch (e) {
        continue;
      }
    }
    let lines = [];
    try {
      lines = (await mod.extractTextFromImage(src)) || [];
    } catch (e) {
      lines = [];
    }
    const score = receiptScore(lines);
    if (score > best.score) best = { score, lines };
    if (best.score >= GOOD_ENOUGH) break;
  }
  return best.lines;
}

export default function ScanReceiptScreen({ onDone, onSaved }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [scan, setScan] = useState(null); // { parsed, lines }
  const accts = useApi(() => api.accounts(), []);
  const accounts = (accts.data && accts.data.accounts) || [];

  async function pick(source) {
    setError('');
    const mod = loadRecogniser();
    if (!mod) {
      setError('Scanning needs the installed KwachaWise app (it does not run inside Expo Go).');
      return;
    }
    try {
      let res;
      if (source === 'camera') {
        const perm = await ImagePicker.requestCameraPermissionsAsync();
        if (!perm.granted) {
          setError('Allow camera access in your phone settings to take a photo, or choose one from the gallery.');
          return;
        }
        res = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.8 });
      } else {
        res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.8 });
      }
      if (res.canceled || !res.assets || !res.assets.length) return;
      setBusy(true);
      const lines = await readReceipt(res.assets[0].uri, mod);
      setScan({ parsed: parseReceipt(lines), lines });
    } catch (e) {
      setError(`Couldn't read that photo (${e.message || 'unknown error'}). Try again with better light.`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <View style={styles.handle} />
      <Text style={styles.title}>Scan a receipt</Text>

      {scan === null ? (
        <>
          <Text style={styles.help}>
            Take a photo of the receipt, flat and well lit, with the whole slip in view. The photo is read on
            your phone and is not uploaded. Printed receipts and ZRA tax invoices work best; for handwritten ones
            you will need to type the amount.
          </Text>
          {error ? <Text style={styles.error}>{error}</Text> : null}
          {busy ? (
            <View style={styles.busy}>
              <ActivityIndicator color={Colors.blue} />
              <Text style={styles.busyText}>Reading the receipt…</Text>
            </View>
          ) : (
            <>
              <TouchableOpacity style={styles.primary} onPress={() => pick('camera')}>
                <Text style={styles.primaryText}>📷 Take a photo</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.secondary} onPress={() => pick('gallery')}>
                <Text style={styles.secondaryText}>🖼️ Choose from gallery</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.cancel} onPress={onDone}>
                <Text style={styles.cancelText}>Cancel</Text>
              </TouchableOpacity>
            </>
          )}
        </>
      ) : (
        <>
          <ReceiptDraft scan={scan} accounts={accounts} onSaved={onSaved} />
          <TouchableOpacity style={styles.secondary} onPress={() => setScan(null)}>
            <Text style={styles.secondaryText}>Scan another</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.primary} onPress={onDone}>
            <Text style={styles.primaryText}>Done</Text>
          </TouchableOpacity>
        </>
      )}
    </ScrollView>
  );
}

function ReceiptDraft({ scan, accounts, onSaved }) {
  const p = scan.parsed;
  const today = new Date();
  const todayISO = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(
    today.getDate()
  ).padStart(2, '0')}`;
  const cashAccounts = accounts.filter((a) => a.kind === 'cash');
  const [amount, setAmount] = useState(p.amount != null ? String(p.amount) : '');
  const [merchant, setMerchant] = useState(p.merchant);
  const [date, setDate] = useState(p.date || todayISO);
  const [category, setCategory] = useState(null); // null = Auto (AI)
  const [accountId, setAccountId] = useState(p.paymentType === 'cash' && cashAccounts.length === 1 ? cashAccounts[0].id : null);
  const [showCats, setShowCats] = useState(false);
  const [showText, setShowText] = useState(false);
  const [state, setState] = useState('idle'); // idle | saving | saved
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);

  async function save() {
    const amt = parseFloat(amount.replace(/,/g, '.').replace(/[^\d.]/g, ''));
    if (isNaN(amt) || amt <= 0) {
      setError('Enter the total amount.');
      return;
    }
    if (!ISO.test(date.trim())) {
      setError('Enter the date as YYYY-MM-DD.');
      return;
    }
    if (accounts.length > 0 && !accountId) {
      setError('Choose which account this was paid from.');
      return;
    }
    setError('');
    setState('saving');
    try {
      const body = {
        date: date.trim(),
        amount: amt,
        type: 'expense',
        merchant: merchant.trim().slice(0, 160),
        description: `Receipt${p.reference ? ` ${p.reference}` : ''}`.slice(0, 255),
      };
      if (category) body.category = category;
      if (accountId) body.account_id = accountId;
      setResult(await api.createTransaction(body));
      setState('saved');
      if (onSaved) onSaved();
    } catch (e) {
      setError(e.message);
      setState('idle');
    }
  }

  if (state === 'saved' && result) {
    const review = !result.category || result.category === 'Needs review';
    return (
      <View style={styles.card}>
        <Text style={styles.saved}>
          Saved ✅ K {result.amount.toFixed(2)} on {result.date}
        </Text>
        <Text style={styles.note}>
          {review ? "The AI wasn't sure of the category: choose one in History." : `Category: ${result.category}`}
          {result.flagged ? '  ⚠️ unusual amount' : ''}
        </Text>
      </View>
    );
  }

  return (
    <View style={styles.card}>
      {p.warnings.map((w, i) => (
        <Text key={i} style={styles.warn}>
          ⚠️ {w}
        </Text>
      ))}
      {scan.lines.length === 0 ? (
        <Text style={styles.warn}>Nothing could be read from this photo. Fill in the details yourself, or try another photo.</Text>
      ) : null}

      <Text style={styles.fieldLabel}>Total (ZMW)</Text>
      <TextInput
        style={styles.input}
        value={amount}
        onChangeText={setAmount}
        keyboardType="decimal-pad"
        placeholder="0.00"
        placeholderTextColor={Colors.muted}
      />

      <Text style={styles.fieldLabel}>Shop</Text>
      <TextInput style={styles.input} value={merchant} onChangeText={setMerchant} placeholder="Shop name" placeholderTextColor={Colors.muted} />

      <Text style={styles.fieldLabel}>Date (YYYY-MM-DD){p.date ? '' : ' · not found, please check'}</Text>
      <TextInput style={styles.input} value={date} onChangeText={setDate} autoCapitalize="none" autoCorrect={false} />

      {accounts.length > 0 && (
        <>
          <Text style={styles.fieldLabel}>Paid from{p.paymentType ? ` (receipt says ${p.paymentType.replace('_', ' ')})` : ''}</Text>
          <View style={styles.chipWrap}>
            {accounts.map((a) => (
              <Chip key={a.id} label={a.name} on={accountId === a.id} onPress={() => setAccountId(a.id)} color={Colors.blue} />
            ))}
          </View>
        </>
      )}

      <TouchableOpacity onPress={() => setShowCats((v) => !v)}>
        <Text style={styles.link}>
          Category: {category ? `${categoryStyles[category].emoji} ${category}` : '✨ Auto (AI)'} · change
        </Text>
      </TouchableOpacity>
      {showCats && (
        <View style={styles.chipWrap}>
          <Chip label="✨ Auto (AI)" on={!category} onPress={() => setCategory(null)} color={Colors.navy} />
          {categories.map((c) => (
            <Chip key={c} label={`${categoryStyles[c].emoji} ${c}`} on={category === c} onPress={() => setCategory(c)} color={categoryStyles[c].color} />
          ))}
        </View>
      )}

      <TouchableOpacity onPress={() => setShowText((v) => !v)}>
        <Text style={styles.link}>{showText ? 'Hide' : 'Show'} the text that was read</Text>
      </TouchableOpacity>
      {showText && <Text style={styles.raw}>{scan.lines.join('\n') || '(nothing)'}</Text>}

      {error ? <Text style={styles.error}>{error}</Text> : null}
      <TouchableOpacity style={[styles.save, state === 'saving' && { opacity: 0.7 }]} onPress={save} disabled={state === 'saving'}>
        {state === 'saving' ? <ActivityIndicator color={Colors.navy} /> : <Text style={styles.primaryText}>Save expense</Text>}
      </TouchableOpacity>
    </View>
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
  busy: { alignItems: 'center', paddingVertical: 28 },
  busyText: { color: Colors.muted, marginTop: 10, fontSize: 13 },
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
  secondary: { backgroundColor: Colors.panelBg, borderRadius: 14, paddingVertical: 14, alignItems: 'center', marginTop: 10 },
  secondaryText: { color: Colors.blue, fontWeight: '700', fontSize: 14 },
  cancel: { alignItems: 'center', paddingVertical: 14 },
  cancelText: { color: Colors.muted, fontWeight: '600' },
  card: { backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#DCE5EA', borderRadius: 16, padding: 14, marginBottom: 6 },
  warn: { fontSize: 12.5, color: Colors.over, lineHeight: 17, marginBottom: 8 },
  note: { fontSize: 12.5, color: Colors.muted, lineHeight: 18, marginTop: 4 },
  saved: { fontSize: 14, color: Colors.good, fontWeight: '700' },
  link: { fontSize: 13, color: Colors.blue, fontWeight: '600', marginBottom: 10 },
  raw: { fontSize: 11.5, color: Colors.muted, backgroundColor: Colors.panelBg, borderRadius: 10, padding: 10, marginBottom: 10, lineHeight: 16 },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', marginBottom: 8 },
  chip: { backgroundColor: Colors.panelBg, borderRadius: 20, paddingVertical: 7, paddingHorizontal: 12, marginRight: 8, marginBottom: 8 },
  chipLabel: { fontSize: 12, color: Colors.ink },
  save: {
    backgroundColor: Colors.gold,
    borderRadius: 12,
    paddingVertical: 13,
    alignItems: 'center',
    minHeight: 46,
    justifyContent: 'center',
    marginTop: 4,
  },
});
