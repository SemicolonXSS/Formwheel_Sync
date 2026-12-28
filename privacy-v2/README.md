# SYNC private V2 candidate (staged, not yet advertised)

This standalone version uses an additive `syncRoomsV2` root. Merge only that key into the latest trusted operational RTDB Rules, never replace the full ruleset with this fragment. Existing `syncRooms` is untouched; legacy clients cannot enter a new private V2 room and their old room answers were never protected by rules. Existing rooms remain available through the old page with a clear warning; no automatic fallback to old rooms.

Design:
- Metadata and lobby roster readable by authenticated guests with invite code; raw answers accessible only to their author before reveal. A room/answer root read is denied. The aggregate submitted markers contain only booleans and are member-readable.
- Answer + submitted marker must be committed atomically; choices are immutable, integer 0–3, tied to authenticated UID, round and current membership. A roster is frozen during a match. Active non-host leave exits the client UI but preserves roster and rejoin ability.
- Host can advance only allowed state transitions, with server timestamp and 40s minimum before reveal (existing timeout). No all-submitted early reveal in this version: RTDB rules cannot securely count dynamic UID submissions without an additional trusted backend/roster-slot protocol. On reveal members read immutable choices; score/streak are derived from public revealed votes on each client. No host-writeable score field. Scores remain local and not a trusted global ranking.
- A completed V2 room retains its records; replay creates a new room rather than resetting/deleting previous votes. Explicit host exit retains old host deletion behavior. Local offline party remains available if Firebase is denied.
- V2 UI/tests are deliberately isolated until rules are deployed. Add a clearly labeled link to V2 after operational rule verification. To avoid silently weakening privacy, show a separate legacy warning/link for old rooms instead of silently creating legacy rooms.
- No production tests use real data. Test environment is `demo-sync-privacy`; server-time expiry is simulated only by admin fixture after asserting client cannot spoof it.

Run from this directory after installing `firebase-tools`, `firebase`, `@firebase/rules-unit-testing`, and `playwright`:
`firebase emulators:exec --project demo-sync-privacy --only database "node rules.test.mjs"`
`node browser.test.cjs` (optional PLAYWRIGHT_PATH/CHROMIUM_PATH env overrides).
