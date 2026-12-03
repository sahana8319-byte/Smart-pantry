# Smart Pantry – Firestore Security Specification (Phase 0)

## 1. Data Invariants
1. **Strict Ownership**: Every document in `users`, `pantry_items`, `receipts`, `notifications`, and `user_settings` belongs to exactly one authenticated, email-verified user (`request.auth.uid`).
2. **No Cross-User Access**: Users may never read, list, create, update, or delete another user's records.
3. **Immutable Ownership & Timestamps**: `userId`, document IDs (`itemId`, `receiptId`, `notificationId`), and `createdAt` cannot be modified after creation. All `createdAt` and `updatedAt` fields must equal `request.time`.
4. **Strict Field Allowlisting**: No unvalidated or ghost fields may be written on `create` or `update`.
5. **Bounded Strings & Arrays**: All strings have explicit `.size()` bounds; `receipts.products` is bounded to `1..100` items; all IDs match `^[a-zA-Z0-9_\-]+$`.
6. **PII Isolation**: `/users/{userId}` forbids `list` queries and restricts `get`, `create`, `update` strictly to `request.auth.uid == userId`.

## 2. Adversarial Payloads ("Dirty Dozen")
1. **Unauthenticated read/write** on `/pantry_items/item-1` → `PERMISSION_DENIED`.
2. **Unverified email write** (`email_verified == false`) on `/pantry_items/item-1` → `PERMISSION_DENIED`.
3. **Cross-user read** (`auth.uid = "userA"` reading `"userB"`'s item) → `PERMISSION_DENIED`.
4. **Cross-user list without userId filter** (`list` on `/pantry_items`) → `PERMISSION_DENIED`.
5. **Identity spoofing create** (`auth.uid = "userA"` creating item with `userId: "userB"`) → `PERMISSION_DENIED`.
6. **Shadow/ghost field injection** (`isAdmin: true` in `pantry_items` create or update) → `PERMISSION_DENIED`.
7. **Oversized document ID poisoning** (1,500-char `itemId`) → `PERMISSION_DENIED`.
8. **Oversized `productName` string** (> 80 chars) → `PERMISSION_DENIED`.
9. **Negative quantity or invalid category** (`quantity: -5` or `category: "Unknown"`) → `PERMISSION_DENIED`.
10. **Client-forged `createdAt` timestamp** (not `request.time`) → `PERMISSION_DENIED`.
11. **Ownership transfer update** (changing `userId` on existing item) → `PERMISSION_DENIED`.
12. **Blanket list on PII collection** (`list` on `/users`) → `PERMISSION_DENIED`.
