# Vortex GX Browser — Firestore Security Specification

## 1. Data Invariants
1. **Strict Owner Isolation (PII Protection)**: Every document under `/users/{userId}` and its subcollections (`bookmarks`, `shortcuts`, `history`) contains private user data and is readable/writable ONLY by the authenticated, email-verified user whose `request.auth.uid == userId` and `resource.data.ownerId == request.auth.uid`.
2. **Master Gate Parent Existence**: Subcollection writes (`bookmarks`, `shortcuts`, `history`) require that the parent `/users/{userId}` document exists and belongs to `request.auth.uid`.
3. **Immutable Ownership & Timestamps**: `ownerId` and `createdAt` are immutable after creation. All `createdAt`, `updatedAt`, and `visitedAt` fields must match `request.time` (server timestamp).
4. **No Shadow Fields or Oversized Strings**: Every document write validates exact required + allowed keys via `hasAll` / `hasOnly` on create and `affectedKeys().hasOnly(...)` on update, plus strict `.size()` bounds on every string.
5. **Safe URL Validation**: Bookmarks and Speed Dial shortcuts must only store `http://` or `https://` URLs (`^https?://.+`), blocking `javascript:` and `data:` schemes.
6. **Path ID Hardening**: All single-document operations validate path IDs with `isValidId(id)` (`^[a-zA-Z0-9_\-]+$`, max 128 chars).

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Unauthenticated read/write** to `/users/uid1`: must return `PERMISSION_DENIED`.
2. **Unverified email write** (`email_verified: false`): must return `PERMISSION_DENIED`.
3. **Cross-user PII read** (`uid2` reading `/users/uid1`): must return `PERMISSION_DENIED`.
4. **Identity spoofing** (`uid1` writing `ownerId: "uid2"` inside `/users/uid1/bookmarks/bm1`): must return `PERMISSION_DENIED`.
5. **Shadow field injection** (adding `isAdmin: true` or `role: "admin"` to `/users/uid1`): must return `PERMISSION_DENIED`.
6. **Client-forged timestamp** (`createdAt: "2020-01-01"` instead of `request.time`): must return `PERMISSION_DENIED`.
7. **Immutable field tampering** (updating `createdAt` or `ownerId` on `/users/uid1`): must return `PERMISSION_DENIED`.
8. **XSS scheme injection** (bookmark `url: "javascript:alert(1)"`): must return `PERMISSION_DENIED`.
9. **Oversized string poisoning** (bookmark `title` > 200 chars or `url` > 2048 chars): must return `PERMISSION_DENIED`.
10. **Path ID poisoning** (creating `/users/uid1/bookmarks/bad id!@#` or > 128 chars): must return `PERMISSION_DENIED`.
11. **Orphaned subcollection write** (creating a bookmark when parent `/users/uid1` does not exist): must return `PERMISSION_DENIED`.
12. **Invalid enum value** (`searchEngine: "bing"` or `accentTheme: "neon"`): must return `PERMISSION_DENIED`.
