import React, { useEffect, useState } from 'react';
import { View, Text, ActivityIndicator, TouchableOpacity, StyleSheet } from 'react-native';
import { Colors } from '../theme';

export function Loading({ label = 'Loading…' }) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setSlow(true), 6000);
    return () => clearTimeout(t);
  }, []);
  return (
    <View style={styles.center}>
      <ActivityIndicator size="large" color={Colors.blue} />
      <Text style={styles.label}>{label}</Text>
      {slow && (
        <Text style={styles.hint}>
          Still working. The free server may be waking up, which can take up to a minute.
        </Text>
      )}
    </View>
  );
}

export function ErrorBox({ message, onRetry }) {
  return (
    <View style={styles.center}>
      <Text style={styles.icon}>⚠️</Text>
      <Text style={styles.errorText}>{message}</Text>
      {onRetry && (
        <TouchableOpacity style={styles.retry} onPress={onRetry}>
          <Text style={styles.retryText}>Try again</Text>
        </TouchableOpacity>
      )}
    </View>
  );
}

export function Empty({ icon = '📭', title, text }) {
  return (
    <View style={styles.center}>
      <Text style={styles.icon}>{icon}</Text>
      <Text style={styles.emptyTitle}>{title}</Text>
      {text ? <Text style={styles.hint}>{text}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: 'center', justifyContent: 'center', padding: 32 },
  label: { marginTop: 12, color: Colors.muted, fontSize: 13 },
  hint: { marginTop: 8, color: Colors.muted, fontSize: 12, textAlign: 'center', lineHeight: 17 },
  icon: { fontSize: 28, marginBottom: 8 },
  errorText: { color: Colors.ink, textAlign: 'center', fontSize: 13, lineHeight: 18 },
  emptyTitle: { color: Colors.ink, fontWeight: '700', fontSize: 15, textAlign: 'center' },
  retry: {
    marginTop: 14,
    backgroundColor: Colors.blue,
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 20,
  },
  retryText: { color: '#FFFFFF', fontWeight: '700' },
});
