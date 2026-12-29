# Security Specification — Gambit Academy Cloud Persistence

## 1. Data Invariants
1. A `UserProfile` document at `/users/{userId}` can only be read or written by the authenticated verified owner (`request.auth.uid == userId`) or a verified admin (`petsknowit@gmail.com` with `email_verified == true`).
2. `AdventureLevelProgress` documents at `/users/{userId}/adventureLevels/{levelId}` cannot exist without a valid parent `/users/{userId}` profile document (`exists()` / `existsAfter()`).
3. Client writes may never forge `uid`, spoof `createdAt` or `updatedAt` timestamps (`== request.time`), inject shadow fields (`hasOnly`), or exceed string/array bounds.
4. `uid`, `levelId`, and `worldId` are immutable once created.
5. `list` queries on `/users/{userId}/adventureLevels` require `resource.data.uid == request.auth.uid` (or `isAdmin()`) and cannot expose another player's progress.
6. No unauthenticated or unverified writes are permitted anywhere in Firestore.

## 2. Dirty Dozen Attack Payloads (All Must Fail with PERMISSION_DENIED)
1. **Unauthenticated read/write** to `/users/uid_123` (`request.auth == null`).
2. **Unverified email write** (`email_verified: false`) attempting to create `/users/uid_123`.
3. **UID spoofing on create**: signed-in user `uid_a` tries creating `/users/uid_a` with `{ uid: 'uid_b' }` or creating `/users/uid_b` directly.
4. **Shadow field injection ("Ghost Field")**: owner updates `/users/uid_a` adding `{ isAdmin: true, role: 'super_admin' }`.
5. **Timestamp forging**: owner creates `/users/uid_a` with client-supplied `createdAt: '2020-01-01T00:00:00Z'` instead of `request.time`.
6. **Immutable field mutation**: owner updates `/users/uid_a` changing `createdAt` or `uid`, or updates `adventureLevels/w1_l1` changing `worldId` or `levelId`.
7. **Orphaned subcollection write**: owner creates `/users/uid_a/adventureLevels/w1_l1` when parent `/users/uid_a` does not exist and is not created in the same batch.
8. **Out-of-bounds stars/negative XP**: owner writes `stars: 99` or `xp: -500`.
9. **ID poisoning / Denial-of-Wallet**: attacker passes a 500-character invalid ID like `/users/uid_a/adventureLevels/../../../evil` or oversized string fields (`name` > 80 chars, `favorites` > 100 items).
10. **PII cross-user read**: authenticated `uid_b` attempts `get` on `/users/uid_a` (containing `email`).
11. **Admin email spoofing**: attacker signs in with unverified `email: 'petsknowit@gmail.com'` (`email_verified: false`) and attempts to read `/users/other_uid`.
12. **Blanket collection list**: attacker calls `getDocs(collection(db, 'users'))` attempting to enumerate all players.
