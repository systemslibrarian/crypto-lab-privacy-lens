# Challenge: find Bob from one-bit answers

The Challenge tab and the Python kit run the same game. Bob stands still at a
secret point. You are Alice in private proximity testing (Narayanan et al.,
NDSS 2011): you may ask "are we near?" from positions you choose, and each
answer is computed by real private equality tests. Name a point within 0.6
of Bob.

## Game contract

- **One game.** The page draws 16 random bytes with one
  `crypto.getRandomValues` call, the kit with one `secrets.token_bytes` call.
  Read as four big-endian 32-bit words w0…w3: Bob's cell is
  `PATCH[floor(w0·25/2^32)]` (25 hexagons of grid 1, side 1, five rows of
  five), triangle `i = floor(w1·6/2^32)` of the six (centre, corner i,
  corner i+1) of that cell, and `u = w2/2^32`, `v = w3/2^32` folded into it
  (if `u + v > 1` use `1 − u`, `1 − v`). Bob is uniform in his cell, and his
  cell is uniform over the patch (the index draw's bias is below 10^−8).
- **Exercises.** `three-grids` (three hexagonal grids offset by (0, 0),
  (0, 1) and (0, −1), the paper's construction) and `one-grid` (grid 1 only).
- **`oracle.rules()`** is free: `{"grids", "budget": 48, "winRadius": 0.6,
  "map": [x0, x1, y0, y1], "patch": [[q, r], ...]}`.
- **`oracle.ask(x, y)`** puts Alice at (x, y) on the map. On the page, for each
  grid in play, Alice encrypts her cell under a fresh ElGamal key on P-256,
  Bob returns `Enc(s·(a − b))` with a fresh nonzero `s`, and Alice decrypts.
  The answer is `{"near": bool, "asksLeft": int}`: NEAR when some grid's test
  decrypted to the identity. At most 48 questions per game.
- **Answer.** `{"x": number, "y": number}`. You win when it is within 0.6 of
  Bob.
- **Fail-closed.** A position off the map, a malformed position, a 49th
  question, an answer before any question, a malformed answer, an exception or
  a time-out (4 seconds per game) stops the batch, and the batch gives no
  success rate.

The page runs real PETs; the kit computes the same answer from the two
positions' cells (the geometry, operation for operation the page's).
`python/fixtures/cases.json` pins the cells of 200 points, 50 of Bob's draws,
and four of the page's own games, whose questions and answers the kit's
programs reproduce.

## Predictions derived before implementation

- The three grids' edges cut the plane into equilateral triangles of side 1.
  Each triangle has one corner from each grid's set of centres, so it lies in
  exactly one cell of each grid; every point in it gets the same answer to
  every question. A triangle is therefore the finest region any set of
  answers can reach.
- `three-grids`: the worked program narrows the candidates to Bob's triangle
  and answers its centroid, which is 1/√3 ≈ 0.577 < 0.6 from the triangle's
  corners. **Success 1.** (Over all 150 triangles of the patch the narrowing
  needs at most 39 questions; the budget is 48.)
- `one-grid`: the answers can only find Bob's hexagon, inside which he is
  uniform. The disc of radius 0.6 about the centre lies inside the hexagon
  (0.6 < δ = √3/2), so the best success is the disc's share of the hexagon:
  π·0.6² ÷ (3√3/2) = 0.24π/√3 ≈ **0.4353**, reached by answering the centre.
- **Control** (one question from the middle of the patch, then answer that
  point): Bob's cell is the middle one with probability 1/25, and then the
  same disc argument applies: 0.24π/(25√3) ≈ **0.0174** in both exercises.
- **Starter**: answers the corner of the map, more than 2 from every point of
  the patch: success 0.

The unit suite plays the programs through real games and checks every one of
the 150 triangles with the geometry; the Python suite runs them through the
separate-process runner.

## Negative controls and interpretation

- A broken rule ends the run and is never counted as a loss.
- A win is not a flaw in the private equality test: every test in it is
  correct. It is the lab's negative claim (exhibit 05): the protocol protects
  one question, not a stream of them.
- The paper's functionality in fact tells Alice which grids matched; this
  game gives only their OR, and still finds Bob.
- These results concern this map, this patch, hexagons of side 1 and a
  stationary Bob with exact positions.

## Further reading

- **The construction.** Narayanan, Thiagarajan, Lakhani, Hamburg and Boneh, “Location Privacy via Private Proximity Testing,” NDSS 2011 (no DOI). https://www.ndss-symposium.org/wp-content/uploads/2017/09/nara.pdf
- **The equality test.** Lipmaa, “Verifiable Homomorphic Oblivious Transfer and Private Equality Test,” ASIACRYPT 2003. [doi:10.1007/978-3-540-40061-5_27](https://doi.org/10.1007/978-3-540-40061-5_27)
- **The encryption.** ElGamal, “A public key cryptosystem and a signature scheme based on discrete logarithms,” IEEE Transactions on Information Theory, 1985. [doi:10.1109/TIT.1985.1057074](https://doi.org/10.1109/TIT.1985.1057074)
- **More than two friends.** Gelles, Ostrovsky and Winoto, “Multiparty Proximity Testing with Dishonest Majority from Equality Testing,” ICALP 2012. [doi:10.1007/978-3-642-31585-5_48](https://doi.org/10.1007/978-3-642-31585-5_48)
- **A lattice-based alternative.** Patsakis, Kotzanikolaou and Bouroche, “Private Proximity Testing on Steroids: An NTRU-based Protocol,” STM 2015. [doi:10.1007/978-3-319-24858-5_11](https://doi.org/10.1007/978-3-319-24858-5_11)
- **The attack on deployed services.** Polakis, Argyros, Petsios, Sivakorn and Keromytis, “Where’s Wally? Precise User Discovery Attacks in Location Proximity Services,” ACM CCS 2015. [doi:10.1145/2810103.2813605](https://doi.org/10.1145/2810103.2813605)
