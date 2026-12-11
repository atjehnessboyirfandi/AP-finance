# Security Specification — AP Project Finance Control (PT Alas Putra)

## 1. Data Invariants
1. **Default-Deny Safety Net**: Every unspecified path in Firestore denies all read and write access (`allow read, write: if false;`).
2. **RBAC Enforcement on Server (Firestore Rules)**: Roles are read exclusively from `/users/{request.auth.uid}` (plus verified email bootstrap for the designated Super Administrator `vennyirfandi@gmail.com`), never from client-editable claims. Users cannot self-assign or escalate their own role.
3. **Project Isolation**: Project Managers (`project_manager`) and Field Officers (`field_officer`) can only read projects and transactions where `projectId in userDoc.assignedProjectIds`. Field Officers cannot read `cashTransfers` (HQ treasury) or other projects' transactions.
4. **Transaction Immutability**: Once submitted, Field Officers cannot edit or delete any transaction. Once `status == 'dibukukan'` or `status == 'ditolak'`, NO user (not even Super Admin) can modify or delete the transaction record; adjustments must be logged via `/correctionRequests`.
5. **Segregation of Duties (No Self-Approval)**: On `/transactions/{txId}` updates for approval or verification, `request.auth.uid != existing().createdByUid` is strictly enforced.
6. **Approval Threshold Matrix**:
   - `totalAmount <= 5000000` -> `requiredApprovalLevel == 'finance_verification_only'`
   - `totalAmount > 5000000 && totalAmount <= 10000000` -> `requiredApprovalLevel == 'pm'`
   - `totalAmount > 10000000` -> `requiredApprovalLevel == 'pm_then_gm'`
7. **Mandatory Proof & Vendor Controls**: Every transaction creation requires non-empty `vendorPhone` (min 6 chars), `stampVerified == true`, `receiptHash` (min 16 chars), `photoCount >= 1`, and either valid GPS coordinates (`gpsLat`, `gpsLng`) or a non-empty `gpsExceptionReason`.
8. **Immutable Attachments & Audit Trail**: `/transactions/{txId}/attachments/{id}` and `/auditLogs/{logId}` strictly forbid `update` and `delete` (`if false;`).
9. **PII Isolation**: User email/phone/employeeCode live exclusively under `/users/{uid}/private/profile`, readable/writable only by the account owner or Super Admin.
10. **Strict Temporal Integrity**: `createdAt == request.time` on create and `updatedAt == request.time` on update.

## 2. The "Dirty Dozen" Attack Payloads (All Must Return PERMISSION_DENIED)
1. **Self-Role Escalation**: Field Officer writes `role: "super_admin"` to `/users/{uid}`.
2. **Cross-Project Read**: Field Officer assigned to `AP-BTG-01` reads `/transactions/{txId}` belonging to `AP-PSG-02`.
3. **Field Officer Edit After Submit**: Field Officer updates `totalAmount` on their own submitted transaction.
4. **Self-Approval Attack**: Officer creates a Rp7.500.000 transaction and attempts to set `status: "disetujui"` as PM.
5. **Threshold Bypass**: Client creates a Rp12.000.000 transaction with `requiredApprovalLevel: "finance_verification_only"` and `status: "dibukukan"`.
6. **Delete Posted Transaction**: Super Admin attempts `delete` on `/transactions/{txId}` or `/auditLogs/{logId}`.
7. **Missing Proof / Phone / Stamp**: Officer submits transaction with `photoCount: 0`, `vendorPhone: ""`, or `stampVerified: false`.
8. **Shadow Field Injection**: Update payload injects undeclared field `forceApproved: true` on `/transactions/{txId}`.
9. **Email Spoofing**: Unverified account (`email_verified: false`) with admin email attempts to create a project.
10. **PII Blanket Read**: Project Manager attempts `get` on `/users/{otherUid}/private/profile`.
11. **Path ID Poisoning**: Attacker writes document with 500-character invalid ID containing spaces/symbols.
12. **Client Timestamp Tampering**: Offline attacker submits `createdAt` backdated by 3 days (`createdAt != request.time`).
