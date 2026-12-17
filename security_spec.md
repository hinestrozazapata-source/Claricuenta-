# Security Specification & Payload-First TDD — ClariCuenta

## 1. Data Invariants
1. **Strict Ownership & PII Isolation**: A user's `AuditProfile` (`/users/{userId}`) and all nested `Expense` documents (`/users/{userId}/expenses/{expenseId}`) are strictly private to `request.auth.uid == userId` with `request.auth.token.email_verified == true`. No cross-user reads or blanket `list` queries are permitted.
2. **Master Gate Relational Sync**: Every `Expense` creation requires the parent `/users/{userId}` document to exist (`exists(/databases/$(database)/documents/users/$(userId))`) and `incoming().ownerId == userId == request.auth.uid`.
3. **Immutable Identity & Timestamps**: `ownerId` and `createdAt` can never be altered after document creation. `createdAt` (on create) and `updatedAt` (on create/update) must strictly equal `request.time`.
4. **Schema Strictness & Size Boundaries**: No extra/ghost fields (`hasAll` + `hasOnly` on create; `affectedKeys().hasOnly(...)` on update). Every string has a strict `.size()` upper bound matching `firebase-blueprint.json`; amounts must be strictly positive (`> 0 && <= 10000000000`); percentages must be `0..100`.
5. **Terminal Reimbursement Locking**: Once an expense has `reimbursementStatus == 'reembolsado'`, non-note financial/settlement fields (`amount`, `splitPercent`, `reimbursementStatus`, `scope`) cannot be tampered with; only archival notes or audit metadata adjustments are allowed via explicit action branches.

## 2. The "Dirty Dozen" Attack Payloads (All Must Return PERMISSION_DENIED)
1. **Unauthenticated Read/Write**: Attempting `get` or `create` on `/users/uid1/expenses/exp1` with `auth == null`.
2. **Unverified Email Write**: Authenticated user with `email_verified: false` creating `/users/uid1`.
3. **Cross-User Profile Read (PII Leak)**: `uid2` attempting `get` on `/users/uid1`.
4. **Cross-User Expense List Scraping**: `uid2` attempting `list` on `/users/uid1/expenses`.
5. **Identity Spoofing on Create**: `uid1` creating `/users/uid1/expenses/exp1` with `ownerId: "uid2"`.
6. **Shadow / Ghost Field Injection**: `uid1` creating `/users/uid1` with an extra field `{ "isAdmin": true }`.
7. **Orphaned Expense Create (Master Gate Bypass)**: `uid1` creating `/users/uid1/expenses/exp1` when parent `/users/uid1` does not exist.
8. **ID Poisoning Attack**: Creating `/users/uid1/expenses/../../malicious$id` or an ID > 128 chars.
9. **Value Poisoning / Oversized String**: Updating `merchant` with a 500-character string (> 140 max) or `amount: -500`.
10. **Immutable Field Tampering**: Updating `ownerId` or `createdAt` on an existing `Expense`.
11. **Client Timestamp Forgery**: Creating or updating a document with a hardcoded client `Timestamp` instead of `request.time`.
12. **Terminal State Mutation**: Modifying `amount` or reverting `reimbursementStatus` on an expense already marked `reimbursementStatus: "reembolsado"`.
