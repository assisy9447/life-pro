# Security Specification — Dayline Google Sign-In

## 1. Data Invariants
1. A `/users/{userId}` document may only be created, read, updated, or deleted by the authenticated owner whose `request.auth.uid == userId` and (for writes) `request.auth.token.email_verified == true`.
2. `uid` and `createdAt` are immutable after creation; `createdAt == request.time` on create and `updatedAt == request.time` on create/update.
3. Private PII (`email`, `emailVerified`) is isolated under `/users/{userId}/private/info` and strictly readable/writable only by its verified owner.
4. No `list` scraping on `/users` or `/users/{userId}/private` is permitted.
5. Every string field enforces strict `.size()` bounds and IDs match `^[a-zA-Z0-9_\\-]+$`.
6. Unknown/shadow fields (e.g., `role`, `isAdmin`, `isVerified`) are rejected on both create and update.

## 2. The "Dirty Dozen" Attack Payloads
1. **Unauthenticated read** of `/users/alice`: denied by `isSignedIn()`.
2. **Cross-user read** of `/users/alice` by `bob`: denied by `isOwner(userId)`.
3. **Cross-user PII read** of `/users/alice/private/info` by `bob`: denied by `isOwner(userId)`.
4. **Unverified email write** (`email_verified == false`): denied by `isVerified()`.
5. **Identity spoofing** (`uid: "alice"` while signed in as `bob`): denied by `data.uid == request.auth.uid`.
6. **Ghost/shadow field injection** (`isAdmin: true`) on `/users/{uid}` create: denied by `hasOnly(...)`.
7. **Shadow update** (`affectedKeys` includes `role`) on `/users/{uid}` update: denied by `affectedKeys().hasOnly(...)`.
8. **Immutable field tampering** (changing `createdAt` or `uid` on update): denied by equality checks with `existing()`.
9. **Client timestamp forgery** (`updatedAt: "2020-01-01T00:00:00Z"`): denied by `== request.time`.
10. **ID poisoning** (`/users/<200-char junk>`): denied by `isValidId(userId)`.
11. **Value poisoning** (`displayName` > 120 chars or `photoURL` > 500 chars or wrong type): denied by `isValidUserProfile()`.
12. **Collection list scraping** (`list /users`): denied by `allow list: if false;`.
