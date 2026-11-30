// Shared colors and category styles — same palette as the review deck,
// so the app and the slides read as one system.
export const Colors = {
  navy: '#1B2340',
  blue: '#065A82',
  teal: '#1C7293',
  gold: '#D4A017',
  ink: '#1A2530',
  muted: '#5C6B74',
  panelBg: '#EAF1F4',
  good: '#2E7D32',
  over: '#C0392B',
  white: '#FFFFFF',
};

// Category -> emoji + accent color, shared across screens so a category
// always looks the same wherever it appears. (Emoji are used instead of an
// icon-font package.)
export const categoryStyles = {
  'Groceries': { emoji: '🛒', color: Colors.blue },
  'Transport': { emoji: '🚌', color: Colors.teal },
  'Utilities': { emoji: '⚡', color: Colors.gold },
  'Airtime & Data': { emoji: '📶', color: Colors.blue },
  'Rent & Housing': { emoji: '🏠', color: Colors.teal },
  'Education': { emoji: '🎓', color: Colors.blue },
  'Health': { emoji: '🩺', color: Colors.over },
  'Entertainment & Eating Out': { emoji: '🍽️', color: Colors.gold },
  'Personal & Other': { emoji: '🧴', color: Colors.muted },
  'Savings & Family Support': { emoji: '🏦', color: Colors.good },
};

export function styleFor(category) {
  return categoryStyles[category] || { emoji: '📄', color: Colors.muted };
}

// Kinds of account (wallet/bank) the user can keep money in.
export const accountKinds = [
  { key: 'mobile_money', label: 'Mobile money', emoji: '📱' },
  { key: 'bank', label: 'Bank', emoji: '🏦' },
  { key: 'cash', label: 'Cash', emoji: '💵' },
  { key: 'other', label: 'Other', emoji: '👛' },
];

export function kindInfo(kind) {
  return accountKinds.find((k) => k.key === kind) || accountKinds[3];
}
