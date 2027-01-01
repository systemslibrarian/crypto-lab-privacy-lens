# Privacy Lens

**Private proximity testing · private equality test · location grids**

Browser-based private proximity testing — two friends learning only whether they are near each other, with location mapped to grid cells, an ElGamal-based private equality test run per cell, and the leakage of a naive "send my coarse location" approach measured side by side

## What It Is

"Are we close?" can be answered without either friend revealing where they are. Narayanan, Thiagarajan, Lakhani, Hamburg and Boneh (NDSS 2011) turn each position into the cell it falls in on three mutually offset hexagonal grids and run one private equality test (PET) per grid: Alice learns, per grid, whether her cell equals Bob's — three equality results per question; under DDH with both phones semi-honest, Bob and the relaying server learn no plaintext location information (transport metadata, collusion and lying phones are outside that promise); the server only forwards ciphertexts.

The PET is Lipmaa's homomorphic equality test (ASIACRYPT 2003, Protocol 3) in the two-message form of the NDSS paper's Protocol 1. Alice sends an exponential-ElGamal encryption of her cell, `c = (g^r, g^a·h^r)`; Bob replies with `c′ = (c1^s·g^t, (c2·g^−b)^s·h^t) = Enc(s·(a − b))` for random nonzero `s` and fresh `t`; Alice decrypts and reads EQUAL exactly when the result is the identity. No discrete logarithm is ever taken.

**Security model:** semi-honest parties, DDH in the P-256 group, an authenticated channel between the two phones, and strict validation of every point that crosses a module boundary (65-byte uncompressed SEC 1 encoding, on the curve, not the identity; P-256 has cofactor 1). Malicious security would need proofs that each reply is well formed — named on the page, not built.

**What is real:** P-256 arithmetic (through `@noble/curves`, cross-checked in the tests against OpenSSL and an independent BigInt implementation), the ElGamal encryption and decryption, every PET, the grid geometry, and every measurement. **What is modelled:** the two phones, the forwarding server and the network all live in this page; positions are points on a drawn map, not GPS. **Not production software — a teaching demo.**

**Narrowed scope.** The brief's catalog cluster ("privacy engineering", 186 papers) is broad; this lab covers one mechanism — grid-based private proximity testing from an ElGamal PET — and links to other labs for the rest (differential privacy and planar-Laplace location noise in DP Noise, set intersection in PSI Gate, contact tracing in Exposure Notification).

## Exhibits

1. **The question** — Alice and Bob on a map with the three grids; one press runs the three real PETs and shows both messages on the wire, what Alice decrypted per grid, and the verdict.
2. **The naive approach** — Bob sends his cell in the clear: the server and Alice both know his hexagon (6 of the map's 345 triangles, 1.7% of the map). The private test leaves Alice three equality results — measured against the OR-only view, NEAR or not, which is labelled as a teaching view — and the server no plaintext location information; the candidate regions are drawn and measured.
3. **The private equality test** — step by step with real ElGamal on P-256. Break it: Bob forgets to blind (`s = 1`) and Alice recovers his exact cell by walking the 16,384 encodings of the grid; a lying Bob sends `(g^u, h^u)` and Alice reads EQUAL for different cells; `s = 0` and a flipped ciphertext digit are refused.
4. **Choosing the grid** — three, two, one or a naive square grid: test any pair, try three boundary presets (two grids miss a pair 0.000002 apart across a corner), and measure detection rates over up to 100,000 random pairs by distance band, with Wilson intervals.
5. **What the answers leak** — the negative claim: Bob stands still at a secret point; Alice asks from wherever best splits the remaining possibilities; every answer is three real PETs and every check passes — and Bob is pinned to one triangle of side 1, by a search that deliberately uses only the OR of each answer.
6. **Challenge** — `def recover(oracle) -> dict:` in Python: find Bob from one-bit answers (an OR-only game: the oracle returns NEAR or not, not the three per-grid results).

## When to Use It

- To see how an equality test on encrypted values works, and why the random `s` and the strict point checks are there.
- To see how the choice of grid decides what "near" means, and why the paper uses three hexagonal grids.
- To see, measured, what a stream of answers adds up to — even using only their OR.
- **Do NOT** read a private proximity test as protecting a location against a friend who may ask as often as they like from wherever they like: exhibit 05.
- **Do NOT** use this code for real locations: no malicious security, no rate limits, no GPS handling.

## Live Demo

https://systemslibrarian.github.io/crypto-lab-privacy-lens/

## What Can Go Wrong

"Are we close?" can be answered without either side revealing where they are — but the grid decides what "close" means and what its three per-grid results leak. One grid misses friends a step apart across a cell edge; two grids miss friends arbitrarily close across a point where the grids meet. Without the random blinding `s`, the reply reveals the cell. Without proofs of well-formedness, a lying phone can claim to be near. And however good each test is, answers to many questions from chosen places locate a stationary friend.

## Real-World Usage

- The NDSS 2011 paper reports implementing the system on Android, using Facebook to manage users' public keys (its abstract).
- Polakis et al. (ACM CCS 2015) showed that deployed proximity services answered "how near" questions that located users precisely — within 5 meters for Facebook users and 15 meters for 90% of Foursquare users — and that both companies then adopted spatial cloaking (their abstract).

## How to Run Locally

```bash
npm ci
npm run dev          # http://localhost:5173/crypto-lab-privacy-lens/
npm test             # unit tests (Vitest)
npm run test:e2e:all # accessibility gate + claims suite (Playwright, builds first)
npm run test:python  # native Python kit and shared fixtures
npm run test:mutations
npm run test:student-mutations
```

## Build & Verify

- **Unit tests (Vitest): 52 tests in 6 files** — P-256's published generator and order, g^k against OpenSSL (node:crypto) and an independent BigInt curve, strict point parsing; ElGamal recomputed on the independent curve and the homomorphism over 1,000 random pairs; the PET on 1,000 equal and 1,000 unequal pairs, Bob's reply recomputed from its trace, the NDSS h-encoding, s = 0 refused, off-curve inputs refused, both invariants, the s = 1 recovery, the three-result output reproduced against the OR, identity cancellation in Alice's and Bob's ciphertexts redrawn or refused, the scalar-reduction bias bound; cube rounding against a brute-force search, the injective encoding over all 49,152 values, the three-grid guarantees over 100,000 seeded pairs plus curated boundary pairs, the exact-boundary cases, two grids' failure; the triangles; the Challenge game, its exhaustive three-grid check over all 150 patch triangles, its closed-form predictions, fail-closed paths and shared fixtures; the RNG; the reading list.
- **Native Python kit: 15 tests** — the same game; the page's cells of 200 points and 50 Bob draws; four of the page's real games replayed through the kit's programs (same questions, same answers); the worked program, starter and control; an oracle that offers `rules` and `ask` and nothing else in a separate process; caught misuse; answers sent as on the page; async programs; the 4-second limit; the `run_game.py` command. Passes on Python 3.13 and 3.14.
- **Claims suite (Playwright): 25 tests** — nine displayed-claim tests that re-derive each exhibit from its published evidence (every ciphertext, reply and decryption recomputed on an independent BigInt P-256; every cell by a brute-force nearest-centre search; the naive and private candidate sets; the broken modes; the boundary presets; the measurement; the negative-claim fixture with its three §4.1d assertions; the three-result output against the OR-only view; a sweep of every sentence on the page for unlabelled "one bit" or "learned nothing"; the scoped privacy promise and the threat-model comprehension check), a retirement and no-op-guard test, the reading section, and fourteen tests of the Challenge's identity, exact runs, fail-closed paths, lifecycle, sharing and accessibility states.
- **Maintenance controls: 13 tests** on the workflow, pinning, provenance and the Python kit's sync, run before every build (21 node tests with the runner-pin and publish-request checks).
- **Mutation ledgers: 38 of 38 killed** — 26 in `scripts/mutate.mjs` (the brief's four: s fixed to 1, the exponent subtracted the wrong way, decryption without the h^r cancellation, plaintexts compared instead of decrypting; then s = 0 allowed, no re-randomization, wrong cube rounding, a misplaced third grid, a colliding encoding, AND for OR, a wrong naive candidate set, a wrong recovered cell, an inverted narrowing, a wrong δ, both §4.1d bites and an accessibility bite; and from the 2027-01-01 review: no fresh draw on identity cancellation for Bob or Alice, no refusal, the OR-only candidate set again, the OR-only label removed, "one answer" back in a verdict, the comprehension key and an exclusion changed, and the wrong reduction modulus) and 12 in `mutations/check-student-challenge.mjs` (inverted and widened scorer, one grid answered for three, the budget, off-map and malformed positions, an answer before a question, extra answer fields, sticky failure, Bob outside his cell, wrong rules, the random source). Evidence in `mutations/observed.json` and `docs/evidence/student-challenge-mutations.json`.
- **Accessibility gate: 4 full-drive tests** — axe-core WCAG 2.1 A/AA, arithmetic and non-text contrast, reflow at 380px, scroll-region and focus oracles over every driven state in dark and light.

## Claim-to-evidence table

The full table is in [claims.md](claims.md).

## Negative claim

> Each question reveals three equality results, one per grid, by design — and under DDH with both phones semi-honest, no other plaintext location information. Ask enough times from enough places and the answers add up to a location: the protocol protects a single execution, not a stream of them, and it gives no location anonymity.

Evidence fixture (exhibit 05): a secret Bob in the 25-cell patch; Alice asks from the triangle that best splits the remaining candidates, each answer three real PETs on P-256; every PET decrypts to the identity exactly when the cells match, every reply is freshly blinded and re-randomized, every point parses strictly, the search uses only the OR of each answer — **ONLY THE OR OF EACH ANSWER USED — AND THE LOCATION FOUND**. The page also says what the construction really reveals per answer: the equality result of each of the three grids; the search uses only their OR.

## Outside review, 2027-01-01

A read-only source review (findings L1–L4) was reproduced and checked against the code and the sources before anything changed; all four were right or partly right and are fixed. What was checked, what changed and why: [docs/review-2027-01-01.md](docs/review-2027-01-01.md).

## Notes on the brief

The brief is in [docs/brief.md](docs/brief.md); decisions made while building (the accent, the P-256 group, the Challenge design) are in [docs/decisions.md](docs/decisions.md); where the brief or a source needed qualifying is in [docs/accuracy-findings.md](docs/accuracy-findings.md). The DOI checks are in [docs/doi-verification.json](docs/doi-verification.json).

## Performance

Everything runs on the main thread. One PET is about ten P-256 scalar multiplications (a few milliseconds each in the browser). Exhibit 05's search asks 5 to 39 questions (mean 17.6, measured over all 150 triangles of the patch), i.e. up to 117 PETs, and yields to the browser between questions. The unblinded-recovery walk in exhibit 03 is at most 16,384 point additions.

## Non-goals

Server-assisted variants (the paper's Protocol 2), real GPS, map tiles from external services (no network), malicious-security proofs, multiparty proximity, and the paper's location tags (§4), which are named on the page as an extension not built here.

## Further Reading

<!-- BEGIN GENERATED FURTHER READING -->

The research papers and specifications behind this lab: where each construction comes from, the attacks and analyses that test it, and the standards it follows. Each note says what that source adds to this lab.

- **The construction.** Arvind Narayanan, Narendran Thiagarajan, Mugdha Lakhani, Michael Hamburg and Dan Boneh, “Location Privacy via Private Proximity Testing,” Network and Distributed System Security Symposium (NDSS) 2011. [NDSS 2011 paper (official copy)](https://www.ndss-symposium.org/wp-content/uploads/2017/09/nara.pdf). The question: The source of the whole design: proximity testing reduced to private equality tests on the cells of three offset hexagonal grids, so that each phone learns only whether its friend is near. The naive approach: Starts from location services that make each phone send its position to a server, and sets the goal of revealing nothing about either friend’s location beyond proximity; even an ideal “within a distance” answer, it notes, lets a friend who moves around find a stationary user. The private equality test: Section 3.1, Protocol 1: the same test in the asymmetric two-message form used here, with s chosen non-zero, and the warning that a malicious Bob can send an encryption of zero to look nearby. Choosing the grid: Section 3: three hexagonal grids offset from one another; friends within δ, half a cell’s height, always share a cell in some grid, and friends at least γδ apart, γ = 4/√3, learn nothing beyond “not within δ”. It also explains why two grids are not enough. What the answers leak: Defines its functionality on cells precisely because a “within distance δ” answer lets a friend triangulate by moving, and notes that crossing a grid boundary while moving can still be observed. Challenge: The three grids the Challenge answers with, and the triangles their edges cut the plane into — the finest region any set of answers can reach.
- **The equality test.** Helger Lipmaa, “Verifiable Homomorphic Oblivious Transfer and Private Equality Test,” Advances in Cryptology — ASIACRYPT 2003, LNCS, pp. 416–433. [doi:10.1007/978-3-540-40061-5_27](https://doi.org/10.1007/978-3-540-40061-5_27). The private equality test: The homomorphic private equality test (Protocol 3): the chooser sends an encryption of her value, the sender multiplies the encrypted difference by a random s and re-randomizes it, and the chooser learns only whether it decrypts to zero. Theorem 4 gives its correctness and sender privacy for a group of public prime order.
- **The encryption.** Taher ElGamal, “A public key cryptosystem and a signature scheme based on discrete logarithms,” IEEE Transactions on Information Theory 31(4), 1985, pp. 469–472. [doi:10.1109/TIT.1985.1057074](https://doi.org/10.1109/TIT.1985.1057074). The private equality test: The public-key encryption underneath, here with the message in the exponent so that ciphertexts can be added and scaled; decryption gives g^m, and the test only asks whether that is the identity.
- **More than two friends.** Ran Gelles, Rafail Ostrovsky and Kina Winoto, “Multiparty Proximity Testing with Dishonest Majority from Equality Testing,” Automata, Languages, and Programming (ICALP 2012), LNCS, pp. 537–548. [doi:10.1007/978-3-642-31585-5_48](https://doi.org/10.1007/978-3-642-31585-5_48). The private equality test: Builds proximity testing for groups of friends from equality tests on ElGamal ciphertexts, with no honest majority — the direction this page names and does not build.
- **A lattice-based alternative.** Constantinos Patsakis, Panayiotis Kotzanikolaou and Mélanie Bouroche, “Private Proximity Testing on Steroids: An NTRU-based Protocol,” Security and Trust Management (STM 2015), LNCS, pp. 172–184. [doi:10.1007/978-3-319-24858-5_11](https://doi.org/10.1007/978-3-319-24858-5_11). Choosing the grid: Keeps proximity as a yes-or-no question and replaces the discrete-log equality test with a faster one based on the NTRU lattice cryptosystem.
- **The attack on deployed services.** Iasonas Polakis, George Argyros, Theofilos Petsios, Suphannee Sivakorn and Angelos D. Keromytis, “Where’s Wally? Precise User Discovery Attacks in Location Proximity Services,” ACM CCS 2015, pp. 817–828. [doi:10.1145/2810103.2813605](https://doi.org/10.1145/2810103.2813605). What the answers leak: Attacks deployed location-proximity services: answers to “is this user near?” asked from attacker-chosen places pinpoint users, with proved bounds on how many queries it takes — the danger this exhibit measures against a private test. Challenge: The attack the Challenge asks for: choose where to ask from so that each yes-or-no answer cuts the possible positions, and count the questions it takes.

<!-- END GENERATED FURTHER READING -->

## Related Demos

<!-- BEGIN GENERATED RELATED DEMOS -->

- [ElGamal Plain](https://systemslibrarian.github.io/crypto-lab-elgamal-plain/)
- [PSI Gate](https://systemslibrarian.github.io/crypto-lab-psi-gate/)
- [DP Noise](https://systemslibrarian.github.io/crypto-lab-dp-noise/)
- [Exposure Notification](https://systemslibrarian.github.io/crypto-lab-exposure-notification/)
- [Patron Shield](https://systemslibrarian.github.io/crypto-lab-patron-shield/)

<!-- END GENERATED RELATED DEMOS -->

## Challenge and Python kit

The final tab uses the shared Challenge component and self-hosted Pyodide. You are Alice; your Python `recover(oracle)` may call `oracle.rules()` freely and `oracle.ask(x, y)` up to 48 times, and returns `{"x": float, "y": float}`. Each `ask` runs real PETs on the page and answers only NEAR or not near. You win when your answer is within 0.6 of Bob.

- **Three offset hexagonal grids:** narrow Bob to one triangle of side 1, whose centre is within 1/√3 ≈ 0.577 of every point in it — success 1.
- **One hexagonal grid:** the answers can only find Bob's hexagon — success 0.24π/√3 ≈ 0.4353 at best.
- **Control** (one question, then the middle of the patch): 0.24π/(25√3) ≈ 0.0174.

Download `privacy-lens-python-kit.zip` from the panel for `oracle.py`, `run_game.py`, the starter, worked solutions, shared fixtures and native tests. The contract and derivations are in [docs/attack-challenge.md](docs/attack-challenge.md).

---

*One of the browser demos in the [Crypto Lab](https://crypto-lab.systemslibrarian.dev/) suite.*

*"So whether you eat or drink or whatever you do, do it all for the glory of God." — 1 Corinthians 10:31*
