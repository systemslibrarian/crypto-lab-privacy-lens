"""Native mirror of the Privacy Lens Challenge: find Bob from "are we near?" answers.

For this classroom game only. The page answers each question with real
private equality tests on P-256, one per grid in play (src/challenge/find-game.ts
and src/pet/). This kit computes the same answer directly from the two
positions' cells, so the answers have the same meaning: NEAR exactly when the
asker's cell equals Bob's cell in at least one grid in play. The geometry
(cube rounding, the three offsets) and Bob's draw from 16 bytes are the page's,
operation for operation. python/fixtures/cases.json pins the cells of shared
points and replays the page's own games through the programs here.
"""

import math
import secrets

S3 = math.sqrt(3)
DELTA = S3 / 2
OFFSETS = [(0, 0), (0, 1), (0, -1)]
MAP = (-2.5, 10.5, -2.5, 8.5)
PATCH = [(col - row // 2, row) for row in range(5) for col in range(5)]
BUDGET = 48
WIN_RADIUS = 0.6
GAME_BYTES = 16

EXERCISES = {
    "three-grids": {"grids": [0, 1, 2]},
    "one-grid": {"grids": [0]},
}

POSITION_REFUSED = (
    f"REFUSED — positions must lie on the map: x from {MAP[0]} to {MAP[1]}, "
    f"y from {MAP[2]} to {MAP[3]} (units of the hexagon side)."
)
# The same refusal texts as the page (src/challenge/find-game.ts).
ASK_MESSAGE = f"ask takes two numbers, x and y: oracle.ask(x, y). {POSITION_REFUSED}"
BUDGET_MESSAGE = f"No questions left: each game allows {BUDGET}."
RETURN_MESSAGE = 'Return {"x": <a number>, "y": <a number>}: your estimate of Bob’s position.'
FIRST_MESSAGE = "Ask at least one question first: call oracle.ask(x, y)."
CLOSED_MESSAGE = "This game is already closed."


class GameError(Exception):
    """A fail-closed game contract violation."""


def js_round(value):
    """JavaScript's Math.round: halves round up (Python's round() rounds halves to even)."""
    return math.floor(value + 0.5)


def cell_of(k, x, y):
    """The cell (q, r) of grid k containing (x, y): the nearest centre, by cube rounding."""
    x = x - OFFSETS[k][0]
    y = y - OFFSETS[k][1]
    fq = S3 / 3 * x - y / 3
    fr = 2 / 3 * y
    fs = -fq - fr
    q, r, s = js_round(fq), js_round(fr), js_round(fs)
    dq, dr, ds = abs(q - fq), abs(r - fr), abs(s - fs)
    if dq > dr and dq > ds:
        q = -r - s
    elif dr > ds:
        r = -q - s
    return (q, r)


def center_of(k, q, r):
    return (S3 * (q + r / 2) + OFFSETS[k][0], 1.5 * r + OFFSETS[k][1])


CORNER_OFFSETS = [(0, -1), (DELTA, -0.5), (DELTA, 0.5), (0, 1), (-DELTA, 0.5), (-DELTA, -0.5)]


def corners_of(k, q, r):
    cx, cy = center_of(k, q, r)
    return [(cx + dx, cy + dy) for dx, dy in CORNER_OFFSETS]


def in_map(x, y):
    return math.isfinite(x) and math.isfinite(y) and MAP[0] <= x <= MAP[1] and MAP[2] <= y <= MAP[3]


def _u32(data, i):
    return int.from_bytes(data[i:i + 4], "big")


def bob_of(data):
    """Bob's position from 16 bytes, exactly as the page draws it (see bobOf in find-game.ts)."""
    q, r = PATCH[(_u32(data, 0) * 25) // 2 ** 32]
    i = (_u32(data, 4) * 6) // 2 ** 32
    u = _u32(data, 8) / 2 ** 32
    v = _u32(data, 12) / 2 ** 32
    if u + v > 1:
        u = 1 - u
        v = 1 - v
    cx, cy = center_of(0, q, r)
    corners = corners_of(0, q, r)
    ax, ay = corners[i]
    bx, by = corners[(i + 1) % 6]
    return (cx + u * (ax - cx) + v * (bx - cx), cy + u * (ay - cy) + v * (by - cy))


def near(grids, a, b):
    """The answer the PETs give: do a and b share a cell in any grid in play?"""
    return any(cell_of(k, *a) == cell_of(k, *b) for k in grids)


def _is_point(value):
    return (
        type(value) is list
        and len(value) == 2
        and all(type(n) in (int, float) and math.isfinite(n) for n in value)
        and in_map(float(value[0]), float(value[1]))
    )


class FindGame:
    """One game with a sticky-failure oracle.

    Your program never receives this object: run_game.py gives it an oracle
    with the methods rules and ask and nothing else, as the page does.
    """

    def __init__(self, exercise="three-grids", random_bytes=None):
        if exercise not in EXERCISES:
            raise GameError("Unknown construction.")
        data = (random_bytes or secrets.token_bytes)(GAME_BYTES)
        if not isinstance(data, (bytes, bytearray)) or len(data) != GAME_BYTES:
            raise GameError("Random source returned an invalid byte string.")
        self._exercise = exercise
        self._bob = bob_of(bytes(data))
        self._asked = 0
        self._closed = False
        self._failure = None

    def _fail(self, error):
        if self._failure is None:
            self._failure = error if isinstance(error, GameError) else GameError(str(error))
        raise self._failure

    def _check_open(self):
        if self._failure is not None:
            raise self._failure
        if self._closed:
            raise GameError(CLOSED_MESSAGE)

    def rules(self, _argument=None):
        """rules() -> dict: the grids in play, the budget, the win radius, the map and the patch."""
        self._check_open()
        return {
            "grids": list(EXERCISES[self._exercise]["grids"]),
            "budget": BUDGET,
            "winRadius": WIN_RADIUS,
            "map": list(MAP),
            "patch": [list(c) for c in PATCH],
        }

    def ask(self, point=None):
        """ask([x, y]) -> {"near": bool, "asksLeft": int}."""
        self._check_open()
        try:
            if not _is_point(point):
                raise GameError(ASK_MESSAGE)
            if self._asked >= BUDGET:
                raise GameError(BUDGET_MESSAGE)
            self._asked += 1
        except GameError as error:
            return self._fail(error)
        answer = near(EXERCISES[self._exercise]["grids"], (float(point[0]), float(point[1])), self._bob)
        return {"near": answer, "asksLeft": BUDGET - self._asked}

    def finish(self, answer):
        """Score once: True when the answer is within 0.6 of Bob."""
        self._check_open()
        if self._asked == 0:
            self._fail(GameError(FIRST_MESSAGE))
        ok = (
            type(answer) is dict
            and set(answer) == {"x", "y"}
            and all(type(answer[k]) in (int, float) and math.isfinite(answer[k]) for k in ("x", "y"))
        )
        if not ok:
            self._fail(GameError(RETURN_MESSAGE))
        self._closed = True
        return math.hypot(answer["x"] - self._bob[0], answer["y"] - self._bob[1]) <= WIN_RADIUS
