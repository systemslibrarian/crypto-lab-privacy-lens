# Build brief — crypto-lab-privacy-lens

Written 23 November 2026; revised the same day after an external review (corrections are built into the text). Paste this whole file to the coding agent, or save it as `brief.md` in the new
repo. It is self-contained apart from `_MASTER-TEMPLATE.md`, which must be in the repo root (or
readable at `audits/_MASTER-TEMPLATE.md` in the crypto-lab catalog repo).

> **STATUS: READY — build after the PRE-FLIGHT checks and the items marked "confirm".**

> **NOTE: the catalog cluster behind this proposal ("privacy engineering", 186 papers) is broad. This brief narrows it to one cryptographic mechanism; the rest of the cluster stays unassigned to a lab.**

**Where this lab came from.** The owner's Master Catalog (Google Sheet "00 - Master Catalog - All
Crypto Papers") was matched against all 264 Crypto Lab labs on 23 November 2026. 186 papers in the
owner's library matched no existing lab well and were grouped automatically under
"Proposed: Privacy Lens" (see the catalog's **Proposed New Labs** tab and the packet file
"CL packets - Proposed new labs"). That grouping is loose. Build from the canonical sources below,
not from the whole group.

**Using the owner's papers.** The sources below are in the Master Catalog with Paper IDs, DOIs and
Google Drive links; your session has Drive access — read them there to fill gaps and to confirm
every fact this brief tells you to confirm. Some copies are paywalled or institution-licensed:
use what you learn from them, cite them by title and DOI, quote at most a sentence where exact
wording matters, and never copy text, figures, tables or the PDFs themselves into the repo or the
README. Figures and tables from the papers may be recreated from the underlying concepts and the
lab's own computed data, in the lab's own design. Do not trace or replicate a paper's figure
layout, labels, or styling. Sources marked "not in the library" must be obtained from the
publisher; if you cannot reach one, say so in your report and do not reconstruct its content from
memory.

---

## KICKOFF (read this first)

Build a new Crypto Lab browser demo (Vite + TypeScript, static site, no backend) in the
repository **`crypto-lab-privacy-lens`**.

Read `_MASTER-TEMPLATE.md` in full and treat it as the BINDING spec for build, teaching, look,
accessibility, README and deploy. If `audits/kickoff.md` has been given to you, it governs how you
work inside this repo. This brief supplies only the demo-specific facts and the acceptance checks.
Where the template and this brief disagree on build/teach/look/a11y, the template wins. Where this
brief states cryptographic facts, check them against the cited primary source and by computation;
if you find one wrong, do not silently deviate: write "Brief said X; that is wrong because Y
(source or computation)" in your report and build the correct thing.

Build to every standard in the template, in its order: §1 Build, §3 Look, §2 Teach,
§4 Accessibility (including §4.1a setup rules, §4.1b claims suite, §4.1c mutation discipline run
from a script, §4.1d negative claim, §4.1e zero-test guard), §5 README, §6 Deploy with §6.1 and §6.2.

Hard rules (from the template; repeated because they are the ones that get broken): real
computation only, never a canned or simulated verdict; honest scoping in the page and the README;
do NOT weaken a gate to get a green run; if something cannot pass honestly, leave it failing and
say so. Do not touch the shared catalog files. Copy the top bar from an existing lab. Copy the
accessibility gate and `claims.spec.ts` shape from `crypto-lab-schnorr-forge` and rewrite every
lab-specific passage. Tests are written from the expected outcomes in this brief and the cited
sources, never from your own implementation's output; a mutation must break the mechanism behind a
verdict, not the flag that displays it.

When done, report: one-line summary with the test count; the mutation ledger (each mutation,
killed or not); every "confirm" item below with what the source actually says; confirmation that
grouping / auto-merge / PR gate / workflow_dispatch are all present; and the card metadata listed
at the end of this brief.

---

## BATCH-WIDE REQUIREMENTS (apply to every lab in this batch)

1. **Claim-to-evidence table** in the README and in a `claims.md`: claim | execution mode (computed / simulated model / text only) | evidence (test name) | source (section/page) | interpretation limit.
2. **Split the tests:** deterministic correctness; source KATs; property tests; statistical demonstrations. Only the first three gate CI. Statistical results are displayed with N and a 95% confidence interval and never used as flaky pass/fail cut-offs.
3. **Randomness:** the UI uses `crypto.getRandomValues`; tests inject a deterministic seeded RNG through an interface. Test seeding must never leak into the shipped default (a test asserts the default RNG is the cryptographic one).
4. **Exact encodings:** state the byte encoding of every hash/HMAC input, transcript, group element, integer and domain-separation label, in the code comments and the README.
5. **Independent oracle:** every "brief author's computation" is reproduced by a concrete independent route — a published vector, a second algorithm, an algebraic invariant, or a separately written reference in the test — and is never the only oracle.
6. **Boundaries:** subgroup/on-curve checks, canonical encodings, strict parsing and domain-separated transcript hashes wherever group elements, signatures or ciphertexts cross a module boundary.
7. **Threat-model line on every attack exhibit:** attacker inputs, oracle access, trusted components, success event, and what the exhibit does not establish.
8. **Units:** report trials, queries, samples and operations as separate, named quantities.
9. **No stochastic ordering assertions** ("A must be lower than B") unless a theorem guarantees them; use fixed fixtures or estimates with uncertainty.
10. **Wording:** never "secure" from a browser trial. Use "passed this check", "observed in this experiment", or "no distinguisher found within this budget". A timeout is "not completed within the budget".
11. **Figures:** may be recreated from the papers' concepts and the lab's own computed data, in the lab's own design; never trace a paper's layout, labels or styling.

---

## NEW DEMO BRIEF

- Repo name:         crypto-lab-privacy-lens
- Short name (H1):   Privacy Lens
- Subtitle:          Private proximity testing · private equality test · location grids
- One-liner:         Browser-based private proximity testing — two friends learning only whether they are near each other, with location mapped to grid cells, an ElGamal-based private equality test run per cell, and the leakage of a naive "send my coarse location" approach measured side by side
- Concept to teach:  "Are we close?" can be answered without either side revealing where they are. Turn location into grid cells and run a private equality test per grid: the output is one equality result per grid (three), whose OR is "near" — and the grid itself decides what "close" means and what those results leak. (Amended 2027-01-01: the first draft said "the only output is one bit".)
- Primitives/spec:   H. Lipmaa, "Verifiable Homomorphic Oblivious Transfer and Private Equality Test", ASIACRYPT 2003 (library CL15863). A. Narayanan, N. Thiagarajan, M. Lakhani, M. Hamburg, D. Boneh, "Location Privacy via Private Proximity Testing", NDSS 2011 (in the intake folder) — §3 reduces proximity testing to equality testing on three hexagonal grids. Library context: EP2015-0917, EP2012-0378.
- Accent (--accent): #e4d595   (assigned centrally for this batch of 25 to differ from every accent recorded in the crypto-lab corpus on 23 November 2026; confirm against the live catalog and neighbouring cards)
- Favicon emoji:     📍
- In scope:          see SCOPE below
- Non-goals:         see SCOPE below

GitHub "About" line: use the one-liner above.

---

## PRE-FLIGHT (verify, do not assume)

1. Confirm the repository name is free under `systemslibrarian` and no catalog card is titled
   "Privacy Lens".
2. In the catalog repo, search `CATALOG.md`, `corpus/labs.jsonl` and the lab READMEs for
   `proximity testing`, `private equality`, `location privacy`. If an existing lab already teaches this lab's core
   mechanism, STOP and report which lab and which panel — do not build a duplicate.
3. Labs the brief author expects to be neighbours (link the ones that exist under Related Demos,
   and do not re-teach what they already teach):
   - PSI Gate (`crypto-lab-psi-gate`)
   - Exposure Notification (`crypto-lab-exposure-notification`)
   - DP Noise (`crypto-lab-dp-noise`)
   - Patron Shield (`crypto-lab-patron-shield`)
   - ElGamal Plain (`crypto-lab-elgamal-plain`)
4. Playwright port: ask the catalog tool (`node tools/port-sync.js` in the catalog repo). If you
   cannot reach the catalog repo, stop and ask the owner for a port. Never 4173.

---

## SOURCES AND WHAT EACH IS FOR

In the owner's Master Catalog (rows marked "intake (new)" were supplied on 23 November 2026 and sit in the Drive folder "04 - Upload New Papers Here" until catalogued):

| Paper ID | Title | Year | Venue | DOI | Copy |
|---|---|---|---|---|---|
| CL15863 | Verifiable Homomorphic Oblivious Transfer and Private Equality Test | 2003 | Advances in Cryptology – ASIACRYPT 2003 | 10.1007/978-3-540-40061-5_27 | [Drive](https://drive.google.com/file/d/17o3ktMwaP_wXBFwzb_935xojIq64I9uu/view) |
| EP2015-0917 | Private Proximity Testing on Steroids: An NTRU-based Protocol | 2015 | Security and Trust Management | 10.1007/978-3-319-24858-5_11 | [Drive](https://drive.google.com/file/d/18_WsK5cGsUpBohYv9onMjd5X8-kxZMwm/view?usp=drivesdk) |
| EP2012-0378 | Multiparty Proximity Testing with Dishonest Majority from Equality Testing | 2012 | Automata, Languages, and Programming | 10.1007/978-3-642-31585-5_48 | [Drive](https://drive.google.com/file/d/1Ft_QJ_l7ILbbyPch3mfW0LrVQt_xw38G/view?usp=drivesdk) |
| EP2014-0531 | Spatial Bloom Filters: Enabling Privacy in Location-aware Applications | 2014 | Information Security and Cryptology | 10.1007/978-3-319-16745-9_2 | [Drive](https://drive.google.com/file/d/16JwyUGEWHQ-S2DEEVS-Fc-uKJYrq8Lrp/view?usp=drivesdk) |
| intake (new) | Location Privacy via Private Proximity Testing (Narayanan, Thiagarajan, Lakhani, Hamburg, Boneh) | 2011 | NDSS 2011 | — (no DOI) | [Drive](https://drive.google.com/file/d/1XR-PtX5emmG1Hh8JFHbxCRhzsttDpeFf/view?usp=drivesdk) |

Not in the library (obtain from the publisher; cite by title, authors, venue, year):
- none named

---

## FACTS (write tests from these, not from your code)

1. **Exponential ElGamal** in a prime-order group (P-256 via a vetted library, or a safe-prime subgroup; justify per §0): Enc(m) = (g^r, g^m·h^r), additively homomorphic.
2. **Private equality test (one common form, confirm against CL15863):** Alice sends Enc(a); Bob computes Enc(s·(a − b)) for uniform nonzero s and returns it; Alice decrypts and checks whether the result is the identity. Equal → identity; otherwise g^{s(a−b)} is uniform over the NON-identity elements of the prime-order group.
2a. **Threat model (state on the page):** semi-honest parties, DDH in the chosen group, an authenticated channel bound to a session context, ciphertext points validated (on curve, in subgroup). Malicious security would need proofs of well-formedness — named, not built.
2b. **Encoding:** a grid-cell identifier (integers (row, col) within a stated range) is mapped injectively to an exponent by a stated canonical encoding; equality needs no discrete-log recovery.
3. **Grids (checked by the brief author against Narayanan et al. §3):** run the equality test on three mutually offset hexagonal grids (their Figure 1). With hexagon side s, δ = (√3/2)·s (half the cell height) and γ = 4/√3: if two users are within δ they share a cell in at least one grid (detected as near); if they are at least γδ apart they learn nothing beyond "not within δ"; between δ and γδ the answer depends on position. The paper also explains why two grids are not enough (two people arbitrarily close on either side of a point where the grids meet are never detected). The lab implements the three hex grids, draws them, and shows the δ / γδ gap; it may add a single square grid as the naive comparison.

---

## SCOPE

In scope, as exhibits in this order:

1. **The question.** Plain intro.
2. **Naive approach** (send a coarse cell): what the server/friend learns.
3. **PET** step by step with real ElGamal.
4. **Grid choice:** one grid misses near-but-different-cell pairs; two grids fail at grid intersections; the paper's three offset hexagonal grids guarantee detection within δ and silence beyond γδ — all computed from coordinates.
5. **What the bit leaks:** each answer deliberately reveals the proximity bit; repeated queries from different positions narrow location — measured.

Non-goals (say so on the page and in the README): server-assisted variants, real GPS, map tiles from external services (no network).

---

## SECURITY / CORRECTNESS INVARIANTS

1. Bob never sees a in clear (module boundary).
2. The equality result is computed by decryption, not by comparing plaintexts.
3. Repeated-query leakage is measured with N shown.

If an invariant conflicts with a feature, the invariant wins.

---

## ARCHITECTURE

`group/ec.ts`, `elgamal/exp.ts`, `pet/protocol.ts`, `grid/hex.ts` (three offset grids), `attack/trilaterate.ts`. Pure modules with no DOM under `src/`, UI under `src/ui/`, long runs in a cancellable
worker with a time budget ("not finished within the budget" is never reported as a result).

---

## UI AND VISUAL SEMANTICS

Follow §3. Two-party message log; the three hexagonal grids drawn in SVG (no external tiles), with δ and γδ circles around the user; result bit with icon + text. State is never carried by colour alone (icon + text + colour); layout stacks
below 640px; plain-language "what is this / why it matters" intro before any number or hex.

---

## EDGE CASES (each fails closed and teaches via its message)

- s = 0 chosen: protocol refuses (would leak equality as always true).
- Ciphertext not on curve: rejected.
- Positions outside grid: refused.

---

## EXTENSION SEAMS (shape now, do not build)

Location tags (the paper's §4 idea) as a named extension. Mark each with `// [extension] point` and name it on the page as "not built here".

---

## ACCEPTANCE CHECKS — expected outcomes, derived independently of any implementation

Values marked "brief author's computation" were computed in Python from the definitions stated
here; reproduce them with your own code. Any value labelled "confirm" must be checked against the
named source before it becomes a test.

**A. Homomorphism:** for 1,000 random a, b: Dec(Enc(a)·Enc(b)) = g^{a+b}.
**B. PET:** equal inputs decrypt to identity in 1,000/1,000 runs; unequal inputs never decrypt to identity (1,000 runs).
**C0. Encoding:** distinct cells map to distinct exponents across the whole stated range.
**C. Grid guarantee (grid offsets transcribed from the paper's Figure 1, with the reference):** with side s = 1 (δ = √3/2 ≈ 0.8660, γδ = 2): over 100,000 seeded point pairs, every pair at distance ≤ δ shares a cell in at least one of the three grids, and no pair at distance ≥ 2 shares a cell in any grid (deterministic property over the seeded sample, plus curated boundary pairs listed in the test). **C2. Two grids are not enough:** a constructed pair arbitrarily close across an intersection point of two grids shares no cell in either.
**D. Mutations:** (1) s fixed to 1 (Alice learns g^{a−b}, which reveals a − b only because cell differences come from a small enumerable range — the test enumerates it); (2) Bob subtracts in the exponent the wrong way (equality never detected); (3) decrypt skips h^r cancellation; (4) result compared to plaintexts instead of decryption.
**E. Fail-closed named tests:** each EDGE CASE; invariant 1.
**F. (review L1, 2027-01-01)** Alice's output per question is three equality results; for a Bob sharing one or two grids' cells
with Alice the full-output candidate set is a strict subset of the OR-only one; every OR-only view is labelled; no sentence on the
page says "one bit"/"one answer" unless labelled OR-only.
**G. (review L2)** The promise reads "no other plaintext location information under DDH, semi-honest phones, one execution"; six
exclusions (transport metadata, prior knowledge, collusion, malicious behaviour, authenticated channels assumed, repeated queries /
anonymity); the comprehension check's key, by hand: only "Bob's cell from the server" and "Alice's cell from Bob" are hidden.
**H. (review L3)** With x = 5, a = 3, r = 7, s = 11: r = −a/x makes Alice's c2 the identity; t = −r·s makes Bob's c1 the identity;
t = −s(a − b)/x − r·s makes his c2 the identity. Each is redrawn (draws = 2) with a correct verdict; four cancelling draws are refused.
**I. (review L4)** scalarFrom is 48 bytes mod (n − 1): statistical distance below (n − 1)/2^384 < 2^−128 — "negligible bias".

---

## NEGATIVE CLAIM (§4.1d)

Claim, scoped to the construction on the page: **"Each question reveals three equality results, one per grid, by design — and under DDH with both phones semi-honest, no other plaintext location information. Ask enough times from enough places and the answers add up to a location: the protocol protects a single execution, not a stream of them, and it gives no location anonymity."**

Evidence fixture: Exhibit 5: every PET run correct (green), the attacker's estimate converges, `ONLY THE OR OF EACH ANSWER USED — AND THE LOCATION FOUND`.
(Amended 2027-01-01, review L1/L2: the claim first said "one bit … and nothing more in this model"; the recipient's
output is three per-grid results, and "nothing more" is scoped to plaintext location information under DDH with
semi-honest phones. See docs/review-2027-01-01.md.)

The three §4.1d assertions go in `e2e/claims.spec.ts`. Bite tests: delete the negative-claim text
and assertion 3 must fail; break a check inside the fixture and assertion 2 must fail.

---

## README NOTES

Follow §5. "What It Is" names the exact primitives, the security model, what is real vs modelled,
and "not production software — a teaching demo". "When to Use It" includes at least one "do NOT".
"What Can Go Wrong" is the concept line. "Real-World Usage": only what a cited primary source
states, with dates. "Build & Verify": test count, the KATs above, the mutation ledger summary, and
the a11y gate. Credit papers by title, authors and DOI, linking publisher pages, never PDF copies.
Name the narrowed scope.

---

## CARD METADATA TO REPORT BACK (for the catalog session; do not edit the catalog yourself)

Title: Privacy Lens. Subtitle as above. Suggested category: PRIVACY. Suggested level:
intermediate. Chips: only what the source actually implements. Accent #e4d595. After the
lab is live, the catalog session should rerun the Master Catalog lab match so the "Proposed:
Privacy Lens" papers move to this lab.

*"So whether you eat or drink or whatever you do, do it all for the glory of God." — 1 Corinthians 10:31*
