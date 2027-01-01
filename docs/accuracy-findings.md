# Accuracy findings

Claims checked against the sources read (Narayanan et al., NDSS 2011, §3 and §3.1; Lipmaa, ASIACRYPT 2003, §5, Protocol 3 and Theorem 4; the library copies' abstracts of Gelles–Ostrovsky–Winoto and Patsakis–Kotzanikolaou–Bouroche; the OpenAlex abstract of Polakis et al.). Checked 31 December 2026.

1. **The paper's "≤ δ" and "≥ γδ" hold only up to boundary points.** Brief: "every pair at distance ≤ δ shares a cell … no pair at distance ≥ 2 shares a cell". Computed: strictly closer than δ always shares a cell, and strictly farther than 2 never does (100,000 seeded pairs; curated pairs at δ − 10⁻⁶ across every family of lines and at 2 + 2·10⁻⁶ across opposite corners). Exactly at the boundaries the answer depends on which cell owns a boundary point: with this page's rounding, the opposite corners (0, 0) and (0, 2), exactly 2 apart, share a Grid 2 cell, and pairs exactly δ apart straddling a strip with both ends on its edges can share none. The tests assert the strict forms and pin both boundary cases; the page's threat model and exhibit 04 say so. Disposition: wording qualified in the page and README; no change to the mechanism.
2. **"Each answer reveals one bit".** Brief's negative claim. In the paper's functionality (§3) Alice learns the equality result for each of the three grids, so an answer can carry up to three bits of which-grid information. The page states this next to the negative claim, and exhibit 05's search and the Challenge use only the OR (near / not near), so the claim is true of the attack as run. Disposition: the brief's sentence is kept verbatim as the negative claim and qualified beside it.
3. **Brief fact 2, the PET.** Confirmed against Lipmaa's Protocol 3: the sender's reply is `(c · E(−W_Sen; 0))^s · E(0; r′)` — the brief's description omits the re-randomization `E(0; r′)`, which the page implements (Bob's fresh `t`) and a mutation (M06) checks. Lipmaa draws `s` from the whole of `S = Z_M`; Narayanan et al.'s Protocol 1 draws `s` non-zero, as the brief says and the page does (s = 0 is refused).
4. **Brief fact 3, the grid constants.** Confirmed: δ = (√3/2)·s, γ = 4/√3, γδ = the hexagon's diagonal = 2s (NDSS §3), and the two-grid failure at a point where the grids meet. The unit tests reproduce all three.
5. **A malicious Bob.** Narayanan et al. (§3.1) note a malicious Bob can send `(g^s, h^s)` to appear nearby. Shown as a broken mode in exhibit 03 (the verdict follows the decryption, so Alice reads EQUAL for different cells).
6. **Real-world usage** is limited to what the sources state: the NDSS abstract's Android implementation with Facebook-managed keys, and Polakis et al.'s abstract (Facebook users within 5 m, 90% of Foursquare users within 15 m; both adopted spatial cloaking).
7. **LNCS volume numbers** were left out of three citations because Crossref and OpenAlex do not record them for these chapters; identifiers are not guessed.

No proposed change to cryptographic logic, pinned vectors or expected verdicts is outstanding.

**2027-01-01.** Finding 2 was revisited by an outside review (L1): keeping "one bit" in the negative claim and the
verdicts, with the three-result output stated only beside it, was not enough. The claim, the verdicts and every
restatement now name the three-result output, and the OR-only views are labelled. See docs/review-2027-01-01.md.
