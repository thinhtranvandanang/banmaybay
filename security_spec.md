# Security Specification: Space Shooter Neon

## 1. Data Invariants
1. Only authenticated users with a verified Google/Gmail email (`request.auth != null && request.auth.token.email_verified == true`) can read or write their own `/players/{playerId}` document.
2. Document ID `{playerId}` must strictly equal `request.auth.uid` and match `^[a-zA-Z0-9_-]+$` (`size <= 128`).
3. `email` is PII and must equal `request.auth.token.email`; collection-wide `list` queries on `/players` are denied (`allow list: if false`) so users cannot enumerate other players' emails.
4. `uid`, `email`, and `createdAt` are immutable after creation; `createdAt` and `updatedAt` must equal `request.time`.
5. `highScore` and `gamesPlayed` are non-negative bounded integers (`0..1000000`) and monotonically non-decreasing on updates.

## 2. Adversarial "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. Unauthenticated `get` on `/players/user123`.
2. Authenticated `list` on `/players` (PII scraping attempt).
3. Cross-user `get` on `/players/otherUserUid` as `user123`.
4. Unverified email (`email_verified: false`) `create` on `/players/user123`.
5. Identity spoofing `create` where `uid: "otherUserUid"` inside `/players/user123`.
6. Email spoofing `create` where `email: "victim@gmail.com"` does not match `request.auth.token.email`.
7. Shadow field `create` containing extra property `isAdmin: true`.
8. Client-forged timestamp `create` where `createdAt` is a client string/past date instead of `request.time`.
9. Oversized `displayName` (> 100 chars) or invalid ID path (> 128 chars / invalid chars).
10. Shadow update modifying immutable `email` or `createdAt` on `/players/user123`.
11. Score tampering update setting `highScore: -50` or `highScore: "999999"` (wrong type) or decreasing `highScore`.
12. `delete` attempt on `/players/user123`.
