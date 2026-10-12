import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
} from 'react-native';
import { Colors } from '../theme';
import { api } from '../api';

// Sign in / create account. Calls POST /api/auth/login and /api/auth/register.
export default function LoginScreen({ onSignedIn }) {
  const [mode, setMode] = useState('login'); // 'login' | 'register'
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [slow, setSlow] = useState(false);
  const [error, setError] = useState('');

  // The free server sleeps when idle, so the first call can take a while.
  useEffect(() => {
    if (!busy) {
      setSlow(false);
      return undefined;
    }
    const t = setTimeout(() => setSlow(true), 5000);
    return () => clearTimeout(t);
  }, [busy]);

  async function submit(e, p) {
    const em = (e !== undefined ? e : email).trim();
    const pw = p !== undefined ? p : password;
    if (!em || !pw) {
      setError('Enter your email and password.');
      return;
    }
    setError('');
    setBusy(true);
    try {
      if (mode === 'register' && e === undefined) {
        await api.register(em, pw, name.trim());
      }
      await api.login(em, pw);
      const user = await api.me();
      onSignedIn(user);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const isRegister = mode === 'register';

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: Colors.navy }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Text style={styles.logo}>💰</Text>
        <Text style={styles.title}>AI Finance</Text>
        <Text style={styles.subtitle}>Predict your spending. Stay on budget.</Text>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>{isRegister ? 'Create account' : 'Sign in'}</Text>

          {isRegister && (
            <>
              <Text style={styles.label}>Name (optional)</Text>
              <TextInput
                style={styles.input}
                value={name}
                onChangeText={setName}
                placeholder="Your name"
                placeholderTextColor={Colors.muted}
              />
            </>
          )}

          <Text style={styles.label}>Email</Text>
          <TextInput
            style={styles.input}
            value={email}
            onChangeText={setEmail}
            placeholder="you@example.com"
            placeholderTextColor={Colors.muted}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="email-address"
          />

          <Text style={styles.label}>Password{isRegister ? ' (8+ characters)' : ''}</Text>
          <TextInput
            style={styles.input}
            value={password}
            onChangeText={setPassword}
            placeholder="••••••••"
            placeholderTextColor={Colors.muted}
            secureTextEntry
            autoCapitalize="none"
          />

          {error ? <Text style={styles.error}>{error}</Text> : null}

          <TouchableOpacity
            style={[styles.primary, busy && { opacity: 0.7 }]}
            onPress={() => submit()}
            disabled={busy}
          >
            {busy ? (
              <ActivityIndicator color={Colors.navy} />
            ) : (
              <Text style={styles.primaryText}>{isRegister ? 'Create account' : 'Sign in'}</Text>
            )}
          </TouchableOpacity>

          {busy && slow && (
            <Text style={styles.slow}>
              First sign-in after a pause can take up to a minute while the server wakes up.
            </Text>
          )}

          <TouchableOpacity
            onPress={() => {
              setError('');
              setMode(isRegister ? 'login' : 'register');
            }}
            disabled={busy}
          >
            <Text style={styles.link}>
              {isRegister ? 'I already have an account' : 'Create a new account'}
            </Text>
          </TouchableOpacity>
        </View>

        <TouchableOpacity
          style={styles.demo}
          onPress={() => {
            setMode('login');
            setEmail('u03@demo.local');
            setPassword('demo1234');
            submit('u03@demo.local', 'demo1234');
          }}
          disabled={busy}
        >
          <Text style={styles.demoText}>Try the demo account (family breadwinner)</Text>
        </TouchableOpacity>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  content: { flexGrow: 1, justifyContent: 'center', padding: 24 },
  logo: { fontSize: 40, textAlign: 'center' },
  title: { color: '#FFFFFF', fontSize: 28, fontWeight: '800', textAlign: 'center', marginTop: 4 },
  subtitle: { color: 'rgba(255,255,255,0.7)', fontSize: 13, textAlign: 'center', marginBottom: 24 },
  card: { backgroundColor: '#FFFFFF', borderRadius: 20, padding: 20 },
  cardTitle: { fontSize: 18, fontWeight: '800', color: Colors.ink, marginBottom: 14 },
  label: { fontSize: 12.5, color: Colors.muted, fontWeight: '600', marginBottom: 6 },
  input: {
    borderWidth: 1,
    borderColor: '#C7D3DC',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    color: Colors.ink,
    marginBottom: 14,
  },
  error: { color: Colors.over, fontSize: 12.5, marginBottom: 12, lineHeight: 17 },
  primary: {
    backgroundColor: Colors.gold,
    borderRadius: 14,
    paddingVertical: 15,
    alignItems: 'center',
    minHeight: 50,
    justifyContent: 'center',
  },
  primaryText: { color: Colors.navy, fontWeight: '700', fontSize: 15 },
  slow: { color: Colors.muted, fontSize: 11.5, textAlign: 'center', marginTop: 10, lineHeight: 16 },
  link: { color: Colors.blue, fontWeight: '600', textAlign: 'center', marginTop: 16 },
  demo: { marginTop: 18, padding: 12 },
  demoText: { color: Colors.gold, textAlign: 'center', fontWeight: '600', fontSize: 13 },
});
