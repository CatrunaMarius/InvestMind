/**
 * Strat de persistență și sincronizare Firestore pentru utilizatorii autentificați.
 * Respectă constrângerile structurale și volumetrice din firebase-blueprint.json
 * și raportează erorile structurat prin handleFirestoreError.
 */
import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../../firebase';
import type {
  CurrencyCode,
  DecisionEmotion,
  DecisionJournalEntry,
  PriceAlert,
  PriceAlertCondition,
  Transaction,
  TransactionType,
  WatchlistItem,
} from '../../types/finance';

const VALID_ALERT_CONDITIONS: PriceAlertCondition[] = [
  'BELOW',
  'ABOVE',
  'DAILY_CHANGE',
  'DIVIDEND_ANNOUNCED',
  'EARNINGS_UPCOMING',
  'ALLOCATION_DRIFT',
];

const VALID_EMOTIONS: DecisionEmotion[] = [
  'calm_analitic',
  'incredere_ridicata',
  'fomo',
  'panica',
  'lacomie',
  'indoiala',
  'neutru',
];

const VALID_ID_REGEX = /^[a-zA-Z0-9_-]+$/;
const VALID_TICKER_REGEX = /^[A-Z0-9.-]+$/;
const VALID_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export interface SyncedUserProfile {
  uid: string;
  email: string;
  displayName: string;
  photoURL: string;
  displayCurrency: CurrencyCode;
  completedLessonIds: string[];
}

function clampString(val: string | null | undefined, maxLen: number): string {
  return (val ?? '').trim().slice(0, maxLen);
}

function sanitizeId(rawId: string, fallbackPrefix = 'tx'): string {
  const cleaned = rawId.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 128);
  if (cleaned.length > 0 && VALID_ID_REGEX.test(cleaned)) {
    return cleaned;
  }
  return `${fallbackPrefix}-${Date.now()}`;
}

export function sanitizeTransactionForCloud(tx: Transaction, uid: string): {
  id: string;
  ownerId: string;
  portfolioId: string;
  ticker: string;
  type: TransactionType;
  quantity: number;
  price: number;
  splitRatio: number | null;
  date: string;
  commission: number;
  currency: CurrencyCode;
  notes: string;
} {
  const safeId = sanitizeId(tx.id);
  const safePortfolioId = tx.portfolioId ? sanitizeId(tx.portfolioId, 'pf') : 'pf-dividende';
  const safeTicker = clampString(tx.ticker, 16).toUpperCase();
  const safeDate = VALID_DATE_REGEX.test(tx.date) ? tx.date : new Date().toISOString().slice(0, 10);
  const safeType: TransactionType =
    tx.type === 'SELL' || tx.type === 'SPLIT' || tx.type === 'STOCK_DIVIDEND'
      ? tx.type
      : 'BUY';
  const safeQty =
    safeType === 'SPLIT'
      ? Math.min(Math.max(Number(tx.quantity) || Number(tx.splitRatio) || 1, 0.000001), 1_000_000_000)
      : Math.min(Math.max(Number(tx.quantity) || 0.0001, 0.000001), 1_000_000_000);
  const safePrice =
    safeType === 'SPLIT' || safeType === 'STOCK_DIVIDEND'
      ? Math.min(Math.max(Number(tx.price) || 0, 0), 10_000_000)
      : Math.min(Math.max(Number(tx.price) || 0.01, 0.0001), 10_000_000);
  const safeSplitRatio =
    typeof tx.splitRatio === 'number' && Number.isFinite(tx.splitRatio) && tx.splitRatio > 0
      ? Math.min(tx.splitRatio, 10000)
      : null;
  const safeComm = Math.min(Math.max(Number(tx.commission) || 0, 0), 1_000_000);
  const safeCurrency: CurrencyCode =
    tx.currency === 'EUR' || tx.currency === 'RON' ? tx.currency : 'USD';

  return {
    id: safeId,
    ownerId: sanitizeId(uid, 'user'),
    portfolioId: safePortfolioId,
    ticker: VALID_TICKER_REGEX.test(safeTicker) ? safeTicker : 'UNKNOWN',
    type: safeType,
    quantity: safeQty,
    price: safePrice,
    splitRatio: safeSplitRatio,
    date: safeDate,
    commission: safeComm,
    currency: safeCurrency,
    notes: clampString(tx.notes, 300),
  };
}

export function sanitizePriceAlertForCloud(alert: PriceAlert, uid: string): {
  id: string;
  ownerId: string;
  ticker: string;
  condition: PriceAlertCondition;
  targetPrice: number;
  currency: CurrencyCode;
  active: boolean;
  note: string;
  acknowledgedAt: string | null;
} {
  const safeId = sanitizeId(alert.id, 'alert');
  const safeTicker = clampString(alert.ticker, 16).toUpperCase();
  const safePrice = Math.min(Math.max(Number(alert.targetPrice) || 0.01, 0.0001), 10_000_000);
  const safeCurrency: CurrencyCode =
    alert.currency === 'EUR' || alert.currency === 'RON' ? alert.currency : 'USD';
  const safeAck = alert.acknowledgedAt ? clampString(alert.acknowledgedAt, 64) : null;
  const safeCondition: PriceAlertCondition = VALID_ALERT_CONDITIONS.includes(alert.condition)
    ? alert.condition
    : 'ABOVE';

  return {
    id: safeId,
    ownerId: sanitizeId(uid, 'user'),
    ticker: VALID_TICKER_REGEX.test(safeTicker) ? safeTicker : 'UNKNOWN',
    condition: safeCondition,
    targetPrice: safePrice,
    currency: safeCurrency,
    active: Boolean(alert.active),
    note: clampString(alert.note, 300),
    acknowledgedAt: safeAck,
  };
}

export function sanitizeWatchlistForCloud(
  item: WatchlistItem,
  uid: string,
): {
  id: string;
  ownerId: string;
  ticker: string;
  targetPrice: number | null;
  targetCurrency: CurrencyCode;
  notes: string;
} {
  const safeTicker = clampString(item.ticker, 16).toUpperCase();
  const safeId = sanitizeId(item.id || `watch-${safeTicker}`, 'watch');
  const safeCurrency: CurrencyCode =
    item.targetCurrency === 'EUR' || item.targetCurrency === 'RON'
      ? item.targetCurrency
      : 'USD';
  const safeTargetPrice =
    item.targetPrice !== null &&
    typeof item.targetPrice === 'number' &&
    Number.isFinite(item.targetPrice) &&
    item.targetPrice > 0
      ? Math.min(item.targetPrice, 10_000_000)
      : null;

  return {
    id: safeId,
    ownerId: sanitizeId(uid, 'user'),
    ticker: VALID_TICKER_REGEX.test(safeTicker) ? safeTicker : 'UNKNOWN',
    targetPrice: safeTargetPrice,
    targetCurrency: safeCurrency,
    notes: clampString(item.notes, 500),
  };
}

export function sanitizeDecisionJournalForCloud(
  entry: DecisionJournalEntry,
  uid: string,
): {
  id: string;
  ownerId: string;
  transactionId: string;
  reason: string;
  targetPrice: number | null;
  targetCurrency: CurrencyCode;
  risks: string;
  emotion: DecisionEmotion;
} {
  const safeTxId = sanitizeId(entry.transactionId, 'tx');
  const safeCurrency: CurrencyCode =
    entry.targetCurrency === 'EUR' || entry.targetCurrency === 'RON'
      ? entry.targetCurrency
      : 'USD';
  const safeTargetPrice =
    entry.targetPrice !== null &&
    typeof entry.targetPrice === 'number' &&
    Number.isFinite(entry.targetPrice) &&
    entry.targetPrice > 0
      ? Math.min(entry.targetPrice, 10_000_000)
      : null;
  const safeEmotion: DecisionEmotion = VALID_EMOTIONS.includes(entry.emotion)
    ? entry.emotion
    : 'neutru';

  return {
    id: safeTxId,
    ownerId: sanitizeId(uid, 'user'),
    transactionId: safeTxId,
    reason: clampString(entry.reason, 500),
    targetPrice: safeTargetPrice,
    targetCurrency: safeCurrency,
    risks: clampString(entry.risks, 500),
    emotion: safeEmotion,
  };
}

export async function ensureUserProfileAndMigrateLocal(
  user: User,
  localState: {
    transactions: Transaction[];
    alerts?: PriceAlert[];
    decisionJournals?: Record<string, DecisionJournalEntry>;
    watchlist?: WatchlistItem[];
    displayCurrency: CurrencyCode;
    completedLessonIds: string[];
  },
): Promise<void> {
  const userPath = `users/${user.uid}`;
  const userRef = doc(db, 'users', user.uid);

  let snap;
  try {
    snap = await getDoc(userRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, userPath);
  }

  const safeEmail = clampString(user.email, 254);
  const safeDisplayName = clampString(user.displayName, 120) || 'Investitor InvestMind';
  const safePhotoUrl = clampString(user.photoURL, 500);

  if (!snap.exists()) {
    const batch = writeBatch(db);
    const safeLessons = localState.completedLessonIds
      .filter((id) => typeof id === 'string' && id.trim().length > 0)
      .map((id) => clampString(id, 64))
      .slice(0, 50);

    batch.set(userRef, {
      uid: user.uid,
      email: safeEmail,
      displayName: safeDisplayName,
      photoURL: safePhotoUrl,
      displayCurrency: localState.displayCurrency,
      completedLessonIds: safeLessons,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    // Migrează tranzacțiile și alertele locale inițiale în contul utilizatorului (max 450 per batch)
    const txToMigrate = localState.transactions.slice(0, 350);
    for (const tx of txToMigrate) {
      const sanitized = sanitizeTransactionForCloud(tx, user.uid);
      const txRef = doc(db, 'users', user.uid, 'transactions', sanitized.id);
      batch.set(txRef, {
        ...sanitized,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    const alertsToMigrate = (localState.alerts ?? []).slice(0, 75);
    for (const alert of alertsToMigrate) {
      const sanitized = sanitizePriceAlertForCloud(alert, user.uid);
      const alertRef = doc(db, 'users', user.uid, 'alerts', sanitized.id);
      batch.set(alertRef, {
        ...sanitized,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    const journalsToMigrate = Object.values(localState.decisionJournals ?? {}).slice(0, 120);
    for (const entry of journalsToMigrate) {
      const sanitized = sanitizeDecisionJournalForCloud(entry, user.uid);
      const journalRef = doc(db, 'users', user.uid, 'decisionJournals', sanitized.id);
      batch.set(journalRef, {
        ...sanitized,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    const watchlistToMigrate = (localState.watchlist ?? []).slice(0, 80);
    for (const item of watchlistToMigrate) {
      const sanitized = sanitizeWatchlistForCloud(item, user.uid);
      const watchRef = doc(db, 'users', user.uid, 'watchlist', sanitized.id);
      batch.set(watchRef, {
        ...sanitized,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, userPath);
    }
    return;
  }

  const existingData = snap.data() as Partial<SyncedUserProfile>;
  if (
    existingData.displayName !== safeDisplayName ||
    existingData.photoURL !== safePhotoUrl ||
    existingData.email !== safeEmail
  ) {
    try {
      await updateDoc(userRef, {
        displayName: safeDisplayName,
        photoURL: safePhotoUrl,
        email: safeEmail,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, userPath);
    }
  }
}

export function subscribeUserProfile(
  uid: string,
  onProfile: (profile: SyncedUserProfile) => void,
  onError: (err: Error) => void,
): Unsubscribe {
  const path = `users/${uid}`;
  return onSnapshot(
    doc(db, 'users', uid),
    (snapshot) => {
      if (!snapshot.exists()) return;
      const data = snapshot.data();
      const currency: CurrencyCode =
        data.displayCurrency === 'EUR' || data.displayCurrency === 'RON'
          ? data.displayCurrency
          : 'USD';
      const lessons = Array.isArray(data.completedLessonIds)
        ? data.completedLessonIds.filter((x: unknown): x is string => typeof x === 'string')
        : [];
      onProfile({
        uid: String(data.uid ?? uid),
        email: String(data.email ?? ''),
        displayName: String(data.displayName ?? ''),
        photoURL: String(data.photoURL ?? ''),
        displayCurrency: currency,
        completedLessonIds: lessons,
      });
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    },
  );
}

export function subscribeUserTransactions(
  uid: string,
  onTransactions: (items: Transaction[]) => void,
  onError: (err: Error) => void,
): Unsubscribe {
  const path = `users/${uid}/transactions`;
  // Pillar 8: query explicit filtrat după ownerId == uid pentru a respecta regula `allow list`
  const q = query(collection(db, 'users', uid, 'transactions'), where('ownerId', '==', uid));
  return onSnapshot(
    q,
    (snapshot) => {
      const items: Transaction[] = snapshot.docs.map((d) => {
        const data = d.data();
        const txType: TransactionType =
          data.type === 'SELL' || data.type === 'SPLIT' || data.type === 'STOCK_DIVIDEND'
            ? data.type
            : 'BUY';
        return {
          id: String(data.id ?? d.id),
          portfolioId:
            typeof data.portfolioId === 'string' && data.portfolioId.length > 0
              ? data.portfolioId
              : undefined,
          ticker: String(data.ticker ?? ''),
          type: txType,
          quantity: Number(data.quantity ?? 0),
          price: Number(data.price ?? 0),
          splitRatio:
            typeof data.splitRatio === 'number' && Number.isFinite(data.splitRatio)
              ? data.splitRatio
              : undefined,
          date: String(data.date ?? ''),
          commission: Number(data.commission ?? 0),
          currency:
            data.currency === 'EUR' || data.currency === 'RON' ? data.currency : 'USD',
          notes: typeof data.notes === 'string' && data.notes.length > 0 ? data.notes : undefined,
        };
      });
      onTransactions(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    },
  );
}

export async function createCloudTransaction(uid: string, tx: Transaction): Promise<void> {
  const sanitized = sanitizeTransactionForCloud(tx, uid);
  const path = `users/${uid}/transactions/${sanitized.id}`;
  try {
    await setDoc(doc(db, 'users', uid, 'transactions', sanitized.id), {
      ...sanitized,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateCloudTransaction(uid: string, tx: Transaction): Promise<void> {
  const sanitized = sanitizeTransactionForCloud(tx, uid);
  const path = `users/${uid}/transactions/${sanitized.id}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'transactions', sanitized.id), {
      portfolioId: sanitized.portfolioId,
      ticker: sanitized.ticker,
      type: sanitized.type,
      quantity: sanitized.quantity,
      price: sanitized.price,
      splitRatio: sanitized.splitRatio,
      date: sanitized.date,
      commission: sanitized.commission,
      currency: sanitized.currency,
      notes: sanitized.notes,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteCloudTransaction(uid: string, txId: string): Promise<void> {
  const safeId = sanitizeId(txId);
  const path = `users/${uid}/transactions/${safeId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'transactions', safeId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function updateCloudCurrency(uid: string, currency: CurrencyCode): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      displayCurrency: currency,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function updateCloudCompletedLessons(
  uid: string,
  lessonIds: string[],
): Promise<void> {
  const path = `users/${uid}`;
  const safeLessons = lessonIds
    .filter((id) => typeof id === 'string' && id.trim().length > 0)
    .map((id) => clampString(id, 64))
    .slice(0, 50);
  try {
    await updateDoc(doc(db, 'users', uid), {
      completedLessonIds: safeLessons,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export function subscribeUserAlerts(
  uid: string,
  onAlerts: (items: PriceAlert[]) => void,
  onError: (err: Error) => void,
): Unsubscribe {
  const path = `users/${uid}/alerts`;
  const q = query(collection(db, 'users', uid, 'alerts'), where('ownerId', '==', uid));
  return onSnapshot(
    q,
    (snapshot) => {
      const items: PriceAlert[] = snapshot.docs.map((d) => {
        const data = d.data();
        const createdIso =
          data.createdAt && typeof data.createdAt.toDate === 'function'
            ? (data.createdAt.toDate() as Date).toISOString()
            : new Date().toISOString();
        const rawCond = String(data.condition ?? 'ABOVE') as PriceAlertCondition;
        const condition = VALID_ALERT_CONDITIONS.includes(rawCond) ? rawCond : 'ABOVE';
        return {
          id: String(data.id ?? d.id),
          ticker: String(data.ticker ?? ''),
          condition,
          targetPrice: Number(data.targetPrice ?? 0),
          currency:
            data.currency === 'EUR' || data.currency === 'RON' ? data.currency : 'USD',
          active: Boolean(data.active),
          note: typeof data.note === 'string' && data.note.length > 0 ? data.note : undefined,
          acknowledgedAt: typeof data.acknowledgedAt === 'string' ? data.acknowledgedAt : null,
          createdAt: createdIso,
        };
      });
      onAlerts(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    },
  );
}

export async function createCloudAlert(uid: string, alert: PriceAlert): Promise<void> {
  const sanitized = sanitizePriceAlertForCloud(alert, uid);
  const path = `users/${uid}/alerts/${sanitized.id}`;
  try {
    await setDoc(doc(db, 'users', uid, 'alerts', sanitized.id), {
      ...sanitized,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateCloudAlert(uid: string, alert: PriceAlert): Promise<void> {
  const sanitized = sanitizePriceAlertForCloud(alert, uid);
  const path = `users/${uid}/alerts/${sanitized.id}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'alerts', sanitized.id), {
      ticker: sanitized.ticker,
      condition: sanitized.condition,
      targetPrice: sanitized.targetPrice,
      currency: sanitized.currency,
      active: sanitized.active,
      note: sanitized.note,
      acknowledgedAt: sanitized.acknowledgedAt,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteCloudAlert(uid: string, alertId: string): Promise<void> {
  const safeId = sanitizeId(alertId, 'alert');
  const path = `users/${uid}/alerts/${safeId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'alerts', safeId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export function subscribeUserDecisionJournals(
  uid: string,
  onEntries: (entriesByTxId: Record<string, DecisionJournalEntry>) => void,
  onError: (err: Error) => void,
): Unsubscribe {
  const path = `users/${uid}/decisionJournals`;
  const q = query(
    collection(db, 'users', uid, 'decisionJournals'),
    where('ownerId', '==', uid),
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const map: Record<string, DecisionJournalEntry> = {};
      for (const d of snapshot.docs) {
        const data = d.data();
        const txId = String(data.transactionId ?? d.id);
        const updatedIso =
          data.updatedAt && typeof data.updatedAt.toDate === 'function'
            ? (data.updatedAt.toDate() as Date).toISOString()
            : new Date().toISOString();
        const rawEmotion = String(data.emotion ?? 'neutru') as DecisionEmotion;
        const emotion = VALID_EMOTIONS.includes(rawEmotion) ? rawEmotion : 'neutru';
        map[txId] = {
          transactionId: txId,
          reason: String(data.reason ?? ''),
          targetPrice:
            typeof data.targetPrice === 'number' && Number.isFinite(data.targetPrice)
              ? data.targetPrice
              : null,
          targetCurrency:
            data.targetCurrency === 'EUR' || data.targetCurrency === 'RON'
              ? data.targetCurrency
              : 'USD',
          risks: String(data.risks ?? ''),
          emotion,
          updatedAt: updatedIso,
        };
      }
      onEntries(map);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    },
  );
}

export async function upsertCloudDecisionJournal(
  uid: string,
  entry: DecisionJournalEntry,
): Promise<void> {
  const sanitized = sanitizeDecisionJournalForCloud(entry, uid);
  const path = `users/${uid}/decisionJournals/${sanitized.id}`;
  const ref = doc(db, 'users', uid, 'decisionJournals', sanitized.id);

  try {
    const existingSnap = await getDoc(ref);
    if (!existingSnap.exists()) {
      await setDoc(ref, {
        ...sanitized,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        reason: sanitized.reason,
        targetPrice: sanitized.targetPrice,
        targetCurrency: sanitized.targetCurrency,
        risks: sanitized.risks,
        emotion: sanitized.emotion,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteCloudDecisionJournal(
  uid: string,
  transactionId: string,
): Promise<void> {
  const safeId = sanitizeId(transactionId, 'tx');
  const path = `users/${uid}/decisionJournals/${safeId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'decisionJournals', safeId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export function subscribeUserWatchlist(
  uid: string,
  onItems: (items: WatchlistItem[]) => void,
  onError: (err: Error) => void,
): Unsubscribe {
  const path = `users/${uid}/watchlist`;
  const q = query(collection(db, 'users', uid, 'watchlist'), where('ownerId', '==', uid));
  return onSnapshot(
    q,
    (snapshot) => {
      const items: WatchlistItem[] = snapshot.docs.map((d) => {
        const data = d.data();
        const createdIso =
          data.createdAt && typeof data.createdAt.toDate === 'function'
            ? (data.createdAt.toDate() as Date).toISOString()
            : new Date().toISOString();
        const updatedIso =
          data.updatedAt && typeof data.updatedAt.toDate === 'function'
            ? (data.updatedAt.toDate() as Date).toISOString()
            : createdIso;
        return {
          id: String(data.id ?? d.id),
          ticker: String(data.ticker ?? ''),
          targetPrice:
            typeof data.targetPrice === 'number' && Number.isFinite(data.targetPrice)
              ? data.targetPrice
              : null,
          targetCurrency:
            data.targetCurrency === 'EUR' || data.targetCurrency === 'RON'
              ? data.targetCurrency
              : 'USD',
          notes: String(data.notes ?? ''),
          createdAt: createdIso,
          updatedAt: updatedIso,
        };
      });
      onItems(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    },
  );
}

export async function upsertCloudWatchlistItem(
  uid: string,
  item: WatchlistItem,
): Promise<void> {
  const sanitized = sanitizeWatchlistForCloud(item, uid);
  const path = `users/${uid}/watchlist/${sanitized.id}`;
  const ref = doc(db, 'users', uid, 'watchlist', sanitized.id);
  try {
    const existingSnap = await getDoc(ref);
    if (!existingSnap.exists()) {
      await setDoc(ref, {
        ...sanitized,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        targetPrice: sanitized.targetPrice,
        targetCurrency: sanitized.targetCurrency,
        notes: sanitized.notes,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteCloudWatchlistItem(
  uid: string,
  itemId: string,
): Promise<void> {
  const safeId = sanitizeId(itemId, 'watch');
  const path = `users/${uid}/watchlist/${safeId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'watchlist', safeId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}


