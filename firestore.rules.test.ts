/**
 * Security Rules Verification Suite — ClariCuenta (Dirty Dozen TDD)
 * Validates that all 12 adversarial payloads from security_spec.md are rejected
 * by firestore.rules when executed against the Firebase Rules Unit Testing emulator.
 */

export interface DirtyDozenCase {
  id: number;
  name: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  auth: { uid: string; email_verified: boolean } | null;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_CASES: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'Unauthenticated Read/Write',
    operation: 'get',
    path: '/users/uid1/expenses/exp1',
    auth: null,
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Unverified Email Profile Create',
    operation: 'create',
    path: '/users/uid1',
    auth: { uid: 'uid1', email_verified: false },
    payload: { ownerId: 'uid1', holderName: 'Ana', auditMode: 'cuota_alimentaria' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Cross-User Profile PII Read',
    operation: 'get',
    path: '/users/uid1',
    auth: { uid: 'uid2', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Cross-User Expense List Scraping',
    operation: 'list',
    path: '/users/uid1/expenses',
    auth: { uid: 'uid2', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Identity Spoofing on Expense Create',
    operation: 'create',
    path: '/users/uid1/expenses/exp1',
    auth: { uid: 'uid1', email_verified: true },
    payload: { ownerId: 'uid2', merchant: 'Colegio', amount: 150000 },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Shadow / Ghost Field Injection (isAdmin)',
    operation: 'create',
    path: '/users/uid1',
    auth: { uid: 'uid1', email_verified: true },
    payload: { ownerId: 'uid1', isAdmin: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Orphaned Expense Create Without Parent Profile',
    operation: 'create',
    path: '/users/uidNoProfile/expenses/exp1',
    auth: { uid: 'uidNoProfile', email_verified: true },
    payload: { ownerId: 'uidNoProfile', merchant: 'Farmacia', amount: 45000 },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'ID Poisoning (Invalid Characters)',
    operation: 'create',
    path: '/users/uid1/expenses/bad$id..hack',
    auth: { uid: 'uid1', email_verified: true },
    payload: { ownerId: 'uid1', merchant: 'Tienda', amount: 10000 },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Value Poisoning (Negative Amount / Oversized String)',
    operation: 'update',
    path: '/users/uid1/expenses/exp1',
    auth: { uid: 'uid1', email_verified: true },
    payload: { amount: -99999, merchant: 'A'.repeat(250) },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Immutable Field Tampering (ownerId / createdAt)',
    operation: 'update',
    path: '/users/uid1/expenses/exp1',
    auth: { uid: 'uid1', email_verified: true },
    payload: { ownerId: 'uid2', createdAt: '2020-01-01T00:00:00Z' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Client Timestamp Forgery',
    operation: 'create',
    path: '/users/uid1/expenses/exp2',
    auth: { uid: 'uid1', email_verified: true },
    payload: { createdAt: '2020-01-01T00:00:00Z', updatedAt: '2020-01-01T00:00:00Z' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Terminal State Mutation on Reimbursed Expense',
    operation: 'update',
    path: '/users/uid1/expenses/expReembolsado',
    auth: { uid: 'uid1', email_verified: true },
    payload: { amount: 999999, reimbursementStatus: 'pendiente' },
    expected: 'PERMISSION_DENIED',
  },
];
