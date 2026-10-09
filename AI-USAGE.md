# AI-USAGE.md — Arca

**Tool:** Claude (Anthropic) in Claude Code. The commit trailers name Claude Opus 5 and Claude Sonnet 5.

**How this file was made.** I did not keep this file during the project. I am reconstructing it on 2026-10-09 from the git history, and this file was itself drafted with Claude (see the last entry in section 1). I did not save my prompts, so "what I asked for" is taken from the commit subjects and messages.

**What the history can and cannot show.**

- 11 of the 56 commits carry a `Co-Authored-By: Claude` trailer. Those are the commits I can prove were AI-assisted.
- The trailers are not a complete record. Many commits without one are large and are written in the same style as the ones with one, so a missing trailer does not mean I wrote that code by hand.
- mostly AI generated with semi-technical to non-technical human written documentation.
---

## 1. How I used AI

### 2026-08-30 — PIN sign-in replaces Discord (Claude Opus 5)
- **Asked for:** remove Discord OAuth and let members sign in with a PIN, and let players add their own containers.
- **Got back:** `backend/lib/pin.ts` (scrypt hash, constant-time compare, attempt throttle), a migration that drops the Discord column, and permission rules so a player cannot change a container's kind or owner.
- **Kept / changed:** I kept it at the time. I replaced the PIN a day later (see section 2, entry 1).
- **Commit:** [d155a43](https://github.com/Kuroishin-beep/Arca/commit/d155a431162908dd8fe882b4fef198e7857b2a30)

### 2026-09-17 — Responsive shell, shared NumberStepper, combined auth tabs (Claude Sonnet 5)
- **Asked for:** the responsive sidebar plan from `Design.md`, plus shared UI parts.
- **Got back:** a 48px icon rail and full sidebar by breakpoint, a `NumberStepper` atom reused by two dialogs, one `AuthTabs` component, and an `aria-live` announcement for live updates.
- **Kept / changed:** it also fixed an end-to-end test locator that started matching the hidden rail link.
- **Commit:** [9bb17b0](https://github.com/Kuroishin-beep/Arca/commit/9bb17b022b11c469aec1535da339ba55487a8726)

### 2026-09-20 — Character sheet, editable in place (Claude Opus 5)
- **Asked for:** scope item S1, the character sheet.
- **Got back:** eight stored properties (attributes, hp, wp, death rolls, conditions, profile, skills, spells). Max HP, skill values, movement, and damage bonus are derived on read and never stored. Each save sends one section, so two people editing different sections cannot overwrite each other. It came with 34 unit and contract tests and 6 Playwright tests.
- **Kept / changed:** kept. The commit reports the tests passing.
- **Commit:** [d747572](https://github.com/Kuroishin-beep/Arca/commit/d7475722e2608921be8c2846cbe22149558e1998)

### 2026-09-20 — Campaign catalogue (Claude Opus 5)
- **Asked for:** scope item S3, a catalogue. The commit goes one step past the scope: copies keep reading from their entry, so one correction reaches every copy.
- **Got back:** catalogue entries as objects with no containment edge, copies as an item plus one relation row storing only quantity and notes, GM-only writes, and 13 contract tests.
- **Kept / changed:** kept. In the same session it chose not to make item creation GM-only, because that contradicted scope item M4. That became its own commit later (`5b3a1d7`).
- **Commit:** [d5f28d9](https://github.com/Kuroishin-beep/Arca/commit/d5f28d90aa313027542633275e4af1fd478fa9dd)

### 2026-09-21 — Signed session cookies and catalogue hardening (Claude Opus 5)
- **Asked for:** a "bug sweep before push".
- **Got back:** HMAC-signed session cookies in `session-token.ts`, catalogue copies that refuse edits to inherited fields, read-only inherited fields in the item editor, and modal layout fixes. It added unit tests for the token code and a Postgres suite for catalogue copies.
- **Kept / changed:** kept. This is the code I explain in section 3, part B.
- **Commit:** [9ea8071](https://github.com/Kuroishin-beep/Arca/commit/9ea80712cd8d718427a53c7f2c1332807f47e2f7)

### 2026-09-22 — Typed databases and adaptive container columns (Claude Opus 5)
- **Asked for:** the reference diagram (Weapons DB and Items DB feeding Backpack and At Hand).
- **Got back:** per-type fields such as Grip, STR, and Damage for weapons, containers that show only the columns every item in them shares, a "Where" column, and item names as links to a detail panel.
- **Kept / changed:** it also fixed a `waitForURL` race in an existing test.
- **Commit:** [6fd0bf8](https://github.com/Kuroishin-beep/Arca/commit/6fd0bf85eddb58ae91e1a702ec96cafc336f942d)

### 2026-09-22 — Accessibility contrast pass (Claude Opus 5)
- **Asked for:** an accessibility sweep.
- **Got back:** the faint-text colour raised from about 2.4–2.8:1 to 4.7:1 (dark) and 4.8:1 (light), and real labels on the catalogue quantity inputs. The sweep covered 9 screens, 2 themes, and 3 widths.
- **Kept / changed:** kept.
- **Commit:** [8f5256e](https://github.com/Kuroishin-beep/Arca/commit/8f5256e614181caed21fa0c6aa13b05c0d460d79)

### 2026-10-09 — Drafting this file (Claude)
- **Asked for:** an `AI-USAGE.md` built from the repo's commit history and the badge README.
- **Got back:** this draft, with a TODO wherever only I can say what happened.
- **Kept / changed:** I am filling in the TODOs myself and deleting any claim I cannot back up.
- **Commit:** [TODO(you): link the commit that adds this file]

---

## 2. Where the AI got it wrong
### Entry 1 — A weak PIN login
- **What it gave me:** PIN sign-in, picked from a roster of member names on the sign-in screen (`d155a43`).
- **What was wrong:** a four-digit PIN is a weak credential. Listing the members on the sign-in page also told anyone holding the link who was at the table.
- **What I did instead:** email and password with an 8-character minimum. The roster is gone from sign-in, and a wrong password, an unknown address, and "not at this table" all give the same answer. The migration drops the PIN column instead of renaming it, so an old PIN hash cannot survive under a form that asks for a longer password.
- **Commit:** [4ae3996](https://github.com/Kuroishin-beep/Arca/commit/4ae3996fc7ee3000e8c1dbe0317225d18844f088)

### Entry 2 — A session cookie anyone could forge
- **What it gave me:** a session cookie holding the bare user id (`c9fdecb`).
- **What was wrong:** the seeded ids are public in the repo, and one of them is the GM. Setting the cookie by hand to that id signed anyone in as the GM with no password.
- **What I did instead:** the cookie is now `userId.signature`, an HMAC over the id. Anything that does not verify is treated as signed out.
- **Commit:** [9ea8071](https://github.com/Kuroishin-beep/Arca/commit/9ea80712cd8d718427a53c7f2c1332807f47e2f7)

### Entry 3 — Moves that deadlocked and duplicated stacks
- **What it gave me:** `moveItem` in `postgres-repository.ts` (`c9fdecb`).
- **What was wrong:** two bugs.
  1. A helper inside the transaction took a second connection from the pool. The pool holds five, so five concurrent moves each waited for a sixth and the whole app hung.
  2. The quantity was read before taking the lock, so twelve concurrent single-unit splits of a stack of 14 left 25 items.
- **What I did instead:** the helper now uses the transaction's own connection, and the quantity is re-read under the lock. Quantity and weight also got ceilings, because 1e308 passed validation and rendered as Infinity. Two Postgres concurrency tests cover it: 12 concurrent splits conserve the count, and 6 whole-stack moves cannot over-draw.
- **Commit:** [15e673b](https://github.com/Kuroishin-beep/Arca/commit/15e673b3ac07b800b5045d366e29b3612b67fdad)

---

## 3. Who wrote what

### Part A — Code I wrote myself
**Candidate 1 — the live-channel filter** (`backend/api/stream.ts`, commit [752e461](https://github.com/Kuroishin-beep/Arca/commit/752e4611b8835b7922046f21a0b1477144925676))
Every member's live stream used to receive every event for the campaign. Events carry no contents, but they do carry container ids, so a player learned the moment the GM moved something in a container they could not see, and got its id. Each event is now filtered through `canRead`, the same permission check the pages use, before it is sent. An event with nothing visible left is dropped. I reused the existing check rather than writing a second permission model, so the two cannot disagree.

**Candidate 2 — the move/archive lock** (`archiveItem` and `moveItem` in `backend/db/postgres-repository.ts`, same commit)
Archiving an item and moving part of a stack were independent writes, so racing them could delete a stack and still leave half of it alive in the destination. Both now take the same row lock, and a move whose item was archived while waiting is refused with a clear message. Whichever commits first wins, and the other sees the result.

**Candidate 3 — the move/quantity re-read** (`moveItem`, commit [15e673b](https://github.com/Kuroishin-beep/Arca/commit/15e673b3ac07b800b5045d366e29b3612b67fdad))
A lock only helps if the value is read after taking it. I moved the quantity read inside the transaction, so each split decides from the number as it is under the lock, not from a stale copy read earlier.

### Part B — AI-written code I understand best: `backend/lib/session-token.ts`

Written by Claude Opus 5 in commit [9ea8071](https://github.com/Kuroishin-beep/Arca/commit/9ea80712cd8d718427a53c7f2c1332807f47e2f7), which carries the trailer.

**What it does.** `signSession` turns a user id into `userId.signature`, where the signature is an HMAC-SHA256 of the id using a secret only the server knows. `verifySession` splits the cookie at the last dot, recomputes the signature, and returns the user id only if it matches. Anything else (no cookie, an old bare-id cookie, a tampered one, garbage) returns `null`, which the app treats the same as being signed out.

**Why it is built this way.**
- The id stays in the clear because it is not secret. Only the proof that the server issued it matters.
- The signature is compared with `timingSafeEqual`. A normal `===` returns sooner the earlier it finds a wrong byte, and that timing difference can be used to recover a signature one byte at a time. A length mismatch returns `null` first, because `timingSafeEqual` throws on unequal lengths.
- The HMAC input is prefixed with a label (`arca-session-v1`), so a signature made for some other purpose can never pass as a session.
- The secret comes from `ARCA_SESSION_SECRET` if set (and it throws if shorter than 32 characters). Otherwise it is derived from `DATABASE_URL`, so deploying this fix needs no new setting and every serverless instance agrees on the key. In fixture mode it is random per process.
- We kept it because the old cookie let anyone become the GM, and this closes that with about 100 lines and no new dependency.
