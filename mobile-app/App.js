import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Modal,
  SafeAreaView,
  Alert,
} from 'react-native';
import { Colors } from './theme';
import { setToken, setUnauthorizedHandler } from './api';
import LoginScreen from './screens/LoginScreen';
import HomeScreen from './screens/HomeScreen';
import HistoryScreen from './screens/HistoryScreen';
import ForecastScreen from './screens/ForecastScreen';
import BudgetAdviceScreen from './screens/BudgetAdviceScreen';
import AddExpenseScreen from './screens/AddExpenseScreen';
import AccountsScreen from './screens/AccountsScreen';
import PasteMessageScreen from './screens/PasteMessageScreen';
import ScanReceiptScreen from './screens/ScanReceiptScreen';

// Manual state-based tab shell: a plain useState tab index plus Modals for the
// add, paste and accounts sheets, instead of a navigation package.
const TABS = [
  { key: 'home', label: 'Home', icon: '🏠' },
  { key: 'history', label: 'History', icon: '🧾' },
  { key: 'forecast', label: 'Forecast', icon: '📈' },
  { key: 'budget', label: 'Budget', icon: '💰' },
];

export default function App() {
  const [user, setUser] = useState(null); // null = signed out
  const [tab, setTab] = useState('home');
  const [addOpen, setAddOpen] = useState(false);
  const [accountsOpen, setAccountsOpen] = useState(false);
  const [pasteOpen, setPasteOpen] = useState(false);
  const [scanOpen, setScanOpen] = useState(false);
  // Bumped whenever data changes (new expense, budget edit, delete) so every
  // screen reloads from the server.
  const [refreshKey, setRefreshKey] = useState(0);
  const bump = useCallback(() => setRefreshKey((k) => k + 1), []);

  const signOut = useCallback(() => {
    setToken(null);
    setUser(null);
    setTab('home');
    setAddOpen(false);
    setAccountsOpen(false);
    setPasteOpen(false);
    setScanOpen(false);
  }, []);

  // If the server says the login has expired, drop back to the sign-in screen.
  useEffect(() => {
    setUnauthorizedHandler(() => {
      signOut();
      Alert.alert('Signed out', 'Your session expired. Please sign in again.');
    });
  }, [signOut]);

  if (!user) {
    return <LoginScreen onSignedIn={setUser} />;
  }

  return (
    <SafeAreaView style={styles.container}>
      {/* All four screens stay mounted and are only hidden when inactive, so
          switching tabs is instant and doesn't refetch from the server. */}
      <View style={styles.body}>
        <View style={tab === 'home' ? styles.shown : styles.hidden}>
          <HomeScreen
            user={user}
            refreshKey={refreshKey}
            onSignOut={signOut}
            onOpenAccounts={() => setAccountsOpen(true)}
          />
        </View>
        <View style={tab === 'history' ? styles.shown : styles.hidden}>
          <HistoryScreen refreshKey={refreshKey} onChanged={bump} />
        </View>
        <View style={tab === 'forecast' ? styles.shown : styles.hidden}>
          <ForecastScreen refreshKey={refreshKey} />
        </View>
        <View style={tab === 'budget' ? styles.shown : styles.hidden}>
          <BudgetAdviceScreen refreshKey={refreshKey} onChanged={bump} />
        </View>
      </View>

      {/* Floating Add Expense button, centred above the tab bar. */}
      <TouchableOpacity style={styles.fab} onPress={() => setAddOpen(true)}>
        <Text style={styles.fabIcon}>+</Text>
      </TouchableOpacity>

      <View style={styles.tabBar}>
        {TABS.slice(0, 2).map((t) => (
          <TabButton key={t.key} tab={t} active={tab === t.key} onPress={setTab} />
        ))}
        <View style={styles.notchSpacer} />
        {TABS.slice(2).map((t) => (
          <TabButton key={t.key} tab={t} active={tab === t.key} onPress={setTab} />
        ))}
      </View>

      <Modal
        visible={addOpen}
        animationType="slide"
        transparent
        onRequestClose={() => setAddOpen(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalSheet}>
            <AddExpenseScreen
              onDone={() => setAddOpen(false)}
              onSaved={bump}
              onPaste={() => {
                setAddOpen(false);
                setPasteOpen(true);
              }}
              onScan={() => {
                setAddOpen(false);
                setScanOpen(true);
              }}
            />
          </View>
        </View>
      </Modal>

      <Modal
        visible={pasteOpen}
        animationType="slide"
        transparent
        onRequestClose={() => setPasteOpen(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalSheet}>
            <PasteMessageScreen onDone={() => setPasteOpen(false)} onSaved={bump} />
          </View>
        </View>
      </Modal>

      <Modal
        visible={scanOpen}
        animationType="slide"
        transparent
        onRequestClose={() => setScanOpen(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalSheet}>
            <ScanReceiptScreen onDone={() => setScanOpen(false)} onSaved={bump} />
          </View>
        </View>
      </Modal>

      <Modal
        visible={accountsOpen}
        animationType="slide"
        transparent
        onRequestClose={() => setAccountsOpen(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalSheet}>
            <AccountsScreen onDone={() => setAccountsOpen(false)} onChanged={bump} />
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

function TabButton({ tab, active, onPress }) {
  return (
    <TouchableOpacity style={styles.tabItem} onPress={() => onPress(tab.key)}>
      <Text style={[styles.tabIcon, active && styles.tabIconActive]}>{tab.icon}</Text>
      <Text style={[styles.tabLabel, active && styles.tabLabelActive]}>{tab.label}</Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  body: {
    flex: 1,
  },
  shown: { flex: 1 },
  hidden: { display: 'none' },
  fab: {
    position: 'absolute',
    bottom: 54,
    alignSelf: 'center',
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: Colors.gold,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 4,
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    zIndex: 10,
  },
  fabIcon: {
    fontSize: 28,
    color: Colors.navy,
    fontWeight: '700',
    marginTop: -2,
  },
  tabBar: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    alignItems: 'center',
    height: 64,
    borderTopWidth: 1,
    borderTopColor: '#E7ECEF',
    backgroundColor: '#FFFFFF',
  },
  tabItem: {
    alignItems: 'center',
    justifyContent: 'center',
    flex: 1,
  },
  notchSpacer: {
    width: 56,
  },
  tabIcon: {
    fontSize: 18,
    opacity: 0.5,
  },
  tabIconActive: {
    opacity: 1,
  },
  tabLabel: {
    fontSize: 11,
    color: Colors.muted,
    marginTop: 2,
  },
  tabLabelActive: {
    color: Colors.blue,
    fontWeight: '700',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.35)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    maxHeight: '85%',
  },
});
