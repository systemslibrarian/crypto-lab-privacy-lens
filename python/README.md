# Privacy Lens — Python kit

Find Bob from "are we near?" answers, in plain Python.

```bash
python run_game.py starters/find.py --exercise three-grids
python run_game.py solutions/worked.py --exercise one-grid --trials 64
python -m unittest discover -s tests -v
```

Your program defines `def recover(oracle) -> dict:`. It may call `oracle.rules()`
freely and `oracle.ask(x, y)` up to 48 times, with a position on the map, and
returns `{"x": float, "y": float}`. You win when the answer is within 0.6 of Bob.

As on the page, your program runs in a separate Python process. It receives an
oracle with the methods `rules` and `ask` and nothing else. A position off the
map, a 49th question, a malformed answer, an exception or more than 4 seconds
ends the whole run.

## Exercises

- `three-grids`: three hexagonal grids offset by (0, 0), (0, 1) and (0, −1).
- `one-grid`: grid 1 only.

## Files

- `labkit/game.py` — the game. The page answers each question with real private
  equality tests on P-256, one per grid in play; this kit computes the same
  answer from the two positions' cells. The geometry and Bob's draw from 16
  bytes are the page's, operation for operation.
- `fixtures/cases.json` — the cells of 200 points, 50 of Bob's draws, and four
  games the page played, with the questions and answers; the tests replay them
  through the programs here.
- `starters/find.py` — one question, then the corner of the map: never a win.
- `solutions/worked.py` — split the possible triangles in half, one question at
  a time: success 1 with three grids, 0.24π/√3 ≈ 0.4353 with one.
- `solutions/control.py` — one question, then the middle of the patch: ≈ 0.0174.

The starter and solutions are generated from the page's own code
(`node scripts/python-sync.mjs write` in the lab repository).
