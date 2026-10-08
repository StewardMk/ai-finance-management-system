import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Colors } from '../theme';

export default function SectionHeader({ title, trailing }) {
  return (
    <View style={styles.row}>
      <Text style={styles.title}>{title}</Text>
      {trailing || null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  title: {
    fontSize: 15,
    fontWeight: '700',
    color: Colors.ink,
  },
});
