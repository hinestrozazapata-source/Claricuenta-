import {
  collection,
  deleteDoc,
  doc,
  documentId,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import {
  type AuditProfile,
  createDefaultProfile,
  EXPENSE_CATEGORIES,
  type ExpenseRecord,
  FIELD_LIMITS,
} from '../types/audit';

const LOCAL_PROFILE_KEY = 'claricuenta_local_profile_v1';
const LOCAL_EXPENSES_KEY = 'claricuenta_local_expenses_v1';

const ID_PATTERN = /^[a-zA-Z0-9_-]+$/;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export function sanitizeId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
  return cleaned || `exp_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

export function sanitizeProfilePayload(profile: AuditProfile, uid: string) {
  return {
    ownerId: uid,
    holderName: String(profile.holderName || '').trim().slice(0, FIELD_LIMITS.holderName),
    auditMode:
      profile.auditMode === 'cuota_alimentaria' ||
      profile.auditMode === 'personal' ||
      profile.auditMode === 'mixto'
        ? profile.auditMode
        : 'cuota_alimentaria',
    beneficiaryName: String(profile.beneficiaryName || '').trim().slice(0, FIELD_LIMITS.beneficiaryName),
    coParentName: String(profile.coParentName || '').trim().slice(0, FIELD_LIMITS.coParentName),
    monthlyQuota: Math.min(
      FIELD_LIMITS.maxAmount,
      Math.max(0, Number.isFinite(Number(profile.monthlyQuota)) ? Number(profile.monthlyQuota) : 0)
    ),
    sharedSplitPercent: Math.min(
      100,
      Math.max(0, Number.isFinite(Number(profile.sharedSplitPercent)) ? Number(profile.sharedSplitPercent) : 50)
    ),
    currency:
      profile.currency === 'COP' ||
      profile.currency === 'USD' ||
      profile.currency === 'MXN' ||
      profile.currency === 'EUR'
        ? profile.currency
        : 'COP',
    demoSeeded: Boolean(profile.demoSeeded),
  };
}

export function sanitizeExpensePayload(
  expense: Omit<ExpenseRecord, 'id' | 'createdAt' | 'updatedAt'>,
  uid: string
) {
  const today = new Date().toISOString().slice(0, 10);
  const validDate = DATE_PATTERN.test(expense.date) ? expense.date : today;
  const safeAmount = Math.min(
    FIELD_LIMITS.maxAmount,
    Math.max(1, Number.isFinite(Number(expense.amount)) ? Number(expense.amount) : 1)
  );
  const safeCategory = (EXPENSE_CATEGORIES as readonly string[]).includes(expense.category)
    ? expense.category
    : 'Otros';
  const safeScope =
    expense.scope === 'cuota_ordinaria' ||
    expense.scope === 'extraordinario_compartido' ||
    expense.scope === 'personal'
      ? expense.scope
      : 'cuota_ordinaria';
  const safeDocType =
    expense.documentType === 'factura_electronica' ||
    expense.documentType === 'recibo_fisico' ||
    expense.documentType === 'comprobante_transferencia' ||
    expense.documentType === 'foto_evidencia' ||
    expense.documentType === 'sin_soporte'
      ? expense.documentType
      : 'sin_soporte';
  const safeReimb =
    expense.reimbursementStatus === 'no_aplica' ||
    expense.reimbursementStatus === 'pendiente' ||
    expense.reimbursementStatus === 'reembolsado'
      ? expense.reimbursementStatus
      : safeScope === 'extraordinario_compartido'
        ? 'pendiente'
        : 'no_aplica';

  return {
    ownerId: uid,
    date: validDate,
    merchant: (String(expense.merchant || '').trim() || 'Movimiento sin comercio').slice(0, FIELD_LIMITS.merchant),
    description: String(expense.description || '').trim().slice(0, FIELD_LIMITS.description),
    amount: Math.round(safeAmount * 100) / 100,
    category: safeCategory,
    scope: safeScope,
    documentType: safeDocType,
    invoiceNumber: String(expense.invoiceNumber || '').trim().slice(0, FIELD_LIMITS.invoiceNumber),
    hasEvidence: Boolean(expense.hasEvidence),
    evidenceId: String(expense.evidenceId || '').trim().slice(0, FIELD_LIMITS.evidenceId),
    evidenceName: String(expense.evidenceName || '').trim().slice(0, FIELD_LIMITS.evidenceName),
    evidenceHash: String(expense.evidenceHash || '').trim().slice(0, FIELD_LIMITS.evidenceHash),
    splitPercent:
      safeScope === 'extraordinario_compartido'
        ? Math.min(100, Math.max(0, Number(expense.splitPercent) || 0))
        : 0,
    reimbursementStatus: safeReimb,
    notes: String(expense.notes || '').trim().slice(0, FIELD_LIMITS.notes),
    aiClassified: Boolean(expense.aiClassified),
  };
}

// Local storage helpers for instant offline / pre-login usage
export function loadLocalProfile(): AuditProfile {
  try {
    const raw = localStorage.getItem(LOCAL_PROFILE_KEY);
    if (!raw) return createDefaultProfile('local-user');
    return { ...createDefaultProfile('local-user'), ...JSON.parse(raw) };
  } catch {
    return createDefaultProfile('local-user');
  }
}

export function saveLocalProfile(profile: AuditProfile): void {
  try {
    localStorage.setItem(LOCAL_PROFILE_KEY, JSON.stringify(profile));
  } catch {
    // ignore storage quota errors
  }
}

export function loadLocalExpenses(): ExpenseRecord[] {
  try {
    const raw = localStorage.getItem(LOCAL_EXPENSES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveLocalExpenses(expenses: ExpenseRecord[]): void {
  try {
    localStorage.setItem(LOCAL_EXPENSES_KEY, JSON.stringify(expenses));
  } catch {
    // ignore storage quota errors
  }
}

// Firestore operations with strict error handling
export async function ensureCloudProfile(
  uid: string,
  displayName?: string | null
): Promise<AuditProfile> {
  const path = `users/${uid}`;
  const ref = doc(db, 'users', uid);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      return snap.data() as AuditProfile;
    }
    const base = createDefaultProfile(uid);
    if (displayName) {
      base.holderName = displayName.slice(0, FIELD_LIMITS.holderName);
    }
    const payload = {
      ...sanitizeProfilePayload(base, uid),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(ref, payload);
    return { ...base, ownerId: uid };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveCloudProfile(uid: string, profile: AuditProfile): Promise<AuditProfile> {
  const path = `users/${uid}`;
  const ref = doc(db, 'users', uid);
  try {
    const snap = await getDoc(ref);
    const clean = sanitizeProfilePayload(profile, uid);
    if (!snap.exists()) {
      await setDoc(ref, {
        ...clean,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        holderName: clean.holderName,
        auditMode: clean.auditMode,
        beneficiaryName: clean.beneficiaryName,
        coParentName: clean.coParentName,
        monthlyQuota: clean.monthlyQuota,
        sharedSplitPercent: clean.sharedSplitPercent,
        currency: clean.currency,
        updatedAt: serverTimestamp(),
      });
    }
    return { ...profile, ...clean, ownerId: uid };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function fetchCloudExpenses(uid: string): Promise<ExpenseRecord[]> {
  const path = `users/${uid}/expenses`;
  try {
    const q = query(
      collection(db, 'users', uid, 'expenses'),
      where('ownerId', '==', uid),
      orderBy('date', 'desc'),
      orderBy(documentId(), 'desc'),
      limit(500)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<ExpenseRecord, 'id'>),
    }));
  } catch (error) {
    // Fallback query without composite index requirement if index is still building
    try {
      const simpleQ = query(
        collection(db, 'users', uid, 'expenses'),
        where('ownerId', '==', uid),
        limit(500)
      );
      const snap = await getDocs(simpleQ);
      return snap.docs
        .map((d) => ({
          id: d.id,
          ...(d.data() as Omit<ExpenseRecord, 'id'>),
        }))
        .sort((a, b) => b.date.localeCompare(a.date));
    } catch (innerError) {
      handleFirestoreError(innerError, OperationType.LIST, path);
    }
  }
}

export async function createCloudExpense(
  uid: string,
  expense: Omit<ExpenseRecord, 'id' | 'createdAt' | 'updatedAt'>,
  preferredId?: string
): Promise<ExpenseRecord> {
  const id = preferredId && ID_PATTERN.test(preferredId) ? preferredId : sanitizeId(`exp_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`);
  const path = `users/${uid}/expenses/${id}`;
  const clean = sanitizeExpensePayload(expense, uid);
  try {
    await setDoc(doc(db, 'users', uid, 'expenses', id), {
      ...clean,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return { id, ...clean };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateCloudExpense(
  uid: string,
  expenseId: string,
  previousStatus: ExpenseRecord['reimbursementStatus'],
  expense: Omit<ExpenseRecord, 'id' | 'createdAt' | 'updatedAt'>
): Promise<ExpenseRecord> {
  const path = `users/${uid}/expenses/${expenseId}`;
  const clean = sanitizeExpensePayload(expense, uid);
  try {
    const ref = doc(db, 'users', uid, 'expenses', expenseId);
    if (previousStatus === 'reembolsado') {
      // Terminal state lock: only notes & updatedAt allowed
      await updateDoc(ref, {
        notes: clean.notes,
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        date: clean.date,
        merchant: clean.merchant,
        description: clean.description,
        amount: clean.amount,
        category: clean.category,
        scope: clean.scope,
        documentType: clean.documentType,
        invoiceNumber: clean.invoiceNumber,
        hasEvidence: clean.hasEvidence,
        evidenceId: clean.evidenceId,
        evidenceName: clean.evidenceName,
        evidenceHash: clean.evidenceHash,
        splitPercent: clean.splitPercent,
        reimbursementStatus: clean.reimbursementStatus,
        notes: clean.notes,
        aiClassified: clean.aiClassified,
        updatedAt: serverTimestamp(),
      });
    }
    return { id: expenseId, ...clean };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteCloudExpense(uid: string, expenseId: string): Promise<void> {
  const path = `users/${uid}/expenses/${expenseId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'expenses', expenseId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function seedCloudExpensesBatch(
  uid: string,
  samples: Omit<ExpenseRecord, 'createdAt' | 'updatedAt'>[]
): Promise<ExpenseRecord[]> {
  const path = `users/${uid}/expenses`;
  try {
    const batch = writeBatch(db);
    const created: ExpenseRecord[] = [];
    for (const item of samples.slice(0, 10)) {
      const id = sanitizeId(item.id);
      const { id: _ignored, ...rest } = item;
      const clean = sanitizeExpensePayload(rest, uid);
      batch.set(doc(db, 'users', uid, 'expenses', id), {
        ...clean,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      created.push({ id, ...clean });
    }
    batch.update(doc(db, 'users', uid), {
      demoSeeded: true,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    return created;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}
