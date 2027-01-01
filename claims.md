# Claims and their evidence — Privacy Lens

Every claim the page makes, how it is produced, the test that pins it, the source, and how far it can be read.

| Claim | Execution mode | Evidence (test name) | Source | Interpretation limit |
|---|---|---|---|---|
| P-256's generator and order are the published ones; g^k agrees with OpenSSL and an independent BigInt curve | computed | unit `the generator and the order are the published ones…`, `g^k matches OpenSSL and the independent BigInt curve…` | FIPS 186-5 / SEC 2 | The curve arithmetic is `@noble/curves`; the lab drives it |
| Every point crossing a module boundary is parsed strictly; off-curve, wrong-length, compressed, identity and non-hex encodings are refused | computed | unit `FAIL-CLOSED: strict point parsing…`, `FAIL-CLOSED: a ciphertext or key that is not on the curve…`; claims `the private equality test…` (flipped digit) | SEC 1 | — |
| Exponential ElGamal: Enc(m; r) = (g^r, g^m·h^r); Dec(Enc(a)·Enc(b)) = g^(a+b) for 1,000 random pairs | computed | unit `Enc(m; r) = (g^r, g^m·h^r) recomputed…`, `A. homomorphism…` | ElGamal 1985 | Decryption returns g^m; no discrete log is taken |
| PET: equal cells decrypt to the identity 1,000/1,000; unequal never, and the result is blinded; Bob's reply is the formula; the h-encoding agrees | computed | unit `B. equal inputs…`, `B. unequal inputs…`, `Bob’s reply is…`, `Narayanan et al.’s h-encoding…`; claims `the question: every PET re-derived on an independent curve…` | Lipmaa 2003, Protocol 3, Thm 4; NDSS 2011 §3.1 | Semi-honest model |
| Invariant 1: Bob receives only wire strings and his own cell | computed (structural) | unit `INVARIANT 1: Bob’s inputs are the wire strings…` | brief invariant 1 | — |
| Invariant 2: the verdict comes from decryption — a lying Bob's (g^u, h^u) reads EQUAL for different cells | computed | unit `INVARIANT 2…`; claims `the private equality test…` | NDSS 2011 §3.1 | Malicious security is named, not built |
| s = 0 is refused; with s = 1 Alice recovers Bob's exact cell by walking 16,384 encodings | computed | unit `FAIL-CLOSED: s = 0 is refused…`, `BROKEN MODE: with s = 1…`; claims `the private equality test…` | Lipmaa 2003; NDSS 2011 | The walk works because cells are few, not because the DLP is easy |
| Cells: cube rounding = nearest centre; the encoding is injective over all 49,152 (grid, cell) values; off-map positions and out-of-range cells are refused | computed | unit `cube rounding agrees…`, `C0. … distinct exponents…`, `FAIL-CLOSED: cells outside the range…` | NDSS 2011 §3 | — |
| δ = √3/2, γ = 4/√3, γδ = 2; pairs closer than δ always share a cell in some grid, pairs farther than 2 never do | computed | unit `δ = (√3/2)·s…`, `C. … 100,000 seeded pairs…`, `curated boundary pairs…`; claims `choosing the grid…` | NDSS 2011 §3 | Strict inequalities; exactly at δ and 2 the boundary rule decides (unit `exactly AT the boundaries…`) |
| Two grids miss a pair 2·10⁻⁶ apart across a corner; one grid misses pairs across an edge | computed | unit `C2. two grids are not enough…`, `one grid and the naive square grid miss…`; claims `choosing the grid…` | NDSS 2011 §3 | — |
| Detection rates by distance band over random pairs | statistical demonstration (N and 95% Wilson interval shown) | claims `choosing the grid: the measurement counts add up…` (counts and the deterministic three-grid guarantees only) | — | Sampled; not a proof |
| The naive message pins Bob to one hexagon (6 triangles); the private test leaves Alice all but 13 triangles when not near, the server all | computed | claims `the naive approach…` | NDSS 2011 §1 | Triangle counts of this map |
| Triangles: each has one corner per grid and lies in one cell of each; the finest region answers can reach | computed | unit `each triangle has side s, one vertex per grid’s set of centres…` | NDSS 2011 §3 (Figures 2–3 argument) | — |
| Challenge: the worked program pins all 150 patch triangles within 48 questions and wins every three-grids game; one-grid answers the cell's centre; predictions 1, 0.24π/√3, 0.24π/(25√3) | computed + closed form | unit `three-grids: the worked narrowing pins every one of the 150 patch triangles…`, `the worked program wins exactly as predicted…`, `the one-grid prediction … quadrature`, fixtures; Python `test_shared_browser_python_fixtures`, `test_worked_program_wins_exactly_as_predicted`; claims `the worked Python program finds Bob in every three-grids game…` | Polakis et al. 2015; NDSS 2011 | This map, side 1, a stationary Bob |
| Negative claim | computed | claims `the negative claim: every PET of the search is correct and enforced, and Bob is pinned to one triangle` | NDSS 2011 §3; Polakis et al. 2015 | See below |

## Negative claim

> Each answer reveals one bit, by design, and nothing more in this model. Ask enough times from enough places and the bits add up to a location — the protocol protects a single query, not a stream of them.

Fixture: exhibit 05. Bob stands at a secret point in the 25-cell patch. Alice asks from the triangle that best splits the remaining candidates; each answer is three real PETs on P-256. Every PET decrypts to the identity exactly when the two cells match ✓, Bob blinds every reply with a fresh nonzero s ✓, every reply is a fresh encryption ✓, every point parses strictly ✓, Alice uses one bit per question ✓ — **ONE BIT PER ANSWER — AND THE LOCATION FOUND**. The claims suite re-derives every answer from the two positions with a brute-force cell finder, checks that one triangle of side 1 is left, that Bob is inside it, and that the estimate is within 1/√3 of him.

The construction in fact reveals each grid's equality result per answer; the search uses only their OR. The usual remedies — rate limits, plausibility checks on movement — are outside the cryptography.

## Mutations

`scripts/mutate.mjs`: 17 of 17 killed (`mutations/observed.json`). `mutations/check-student-challenge.mjs`: 12 of 12 killed (`docs/evidence/student-challenge-mutations.json`).
