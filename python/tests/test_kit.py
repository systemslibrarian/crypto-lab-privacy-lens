import io
import json
import math
import re
import subprocess
import sys
import tempfile
import unittest
from contextlib import redirect_stdout
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

import run_game  # noqa: E402
from labkit import game as game_module  # noqa: E402
from labkit.game import (  # noqa: E402
    ASK_MESSAGE,
    BUDGET,
    BUDGET_MESSAGE,
    CLOSED_MESSAGE,
    EXERCISES,
    FIRST_MESSAGE,
    GAME_BYTES,
    MAP,
    PATCH,
    RETURN_MESSAGE,
    WIN_RADIUS,
    FindGame,
    GameError,
    bob_of,
    cell_of,
    center_of,
    near,
)

WORKED = (ROOT / "solutions" / "worked.py").read_text(encoding="utf-8")
CONTROL = (ROOT / "solutions" / "control.py").read_text(encoding="utf-8")
STARTER = (ROOT / "starters" / "find.py").read_text(encoding="utf-8")
GOOD = "def recover(oracle):\n    oracle.ask(0, 0)\n    return {'x': 0.0, 'y': 0.0}\n"


def byte(b):
    return lambda n: bytes((b * 73 + i * 41 + ((b * i) % 7)) % 256 for i in range(n))


def play(source, exercise="three-grids", b=0):
    return run_game.play(source, exercise, FindGame(exercise, byte(b)))


def load(source):
    namespace = {"__name__": "program"}
    exec(source, namespace)
    return namespace["recover"]


class Replay:
    """An oracle that replays the rules and the answers the page recorded, and keeps the questions asked."""

    def __init__(self, record):
        self.record = record
        self.answers = list(record["answers"])
        self.asked = []

    def rules(self):
        return self.record["rules"]

    def ask(self, x, y):
        self.asked.append([x, y])
        return {"near": self.answers.pop(0)}


def nearest_cell(k, x, y):
    """Brute-force nearest centre, written from the definition (not cube rounding)."""
    best = None
    for q in range(-12, 13):
        for r in range(-8, 9):
            cx, cy = center_of(k, q, r)
            d = math.hypot(x - cx, y - cy)
            if best is None or d < best[0]:
                best = (d, (q, r))
    return best[1]


class KitTests(unittest.TestCase):
    def test_shared_browser_python_fixtures(self):
        data = json.loads((ROOT / "fixtures" / "cases.json").read_text(encoding="utf-8"))
        # The kit's geometry puts the page's points in the page's cells, and draws Bob where the page does.
        for p in data["cells"]:
            self.assertEqual([list(cell_of(k, p["x"], p["y"])) for k in range(3)], p["cells"])
        for b in data["bobs"]:
            self.assertEqual(bob_of(bytes.fromhex(b["bytes"])), (b["x"], b["y"]))
        self.assertEqual(len(data["cases"]), 4)
        worked, control = load(WORKED), load(CONTROL)
        for case in data["cases"]:
            for program, record in ((worked, case["worked"]), (control, case["control"])):
                replay = Replay(record)
                # The page's own games, replayed through the Python programs: the same questions and answers.
                self.assertEqual(program(replay), record["answer"], case["exercise"])
                self.assertEqual(replay.asked, record["asked"], case["exercise"])
                bob = bob_of(bytes.fromhex(case["bytes"]))
                won = math.hypot(record["answer"]["x"] - bob[0], record["answer"]["y"] - bob[1]) <= WIN_RADIUS
                self.assertEqual(record["won"], won)
                # and the kit's own answers agree with the page's PETs on every recorded question
                grids = EXERCISES[case["exercise"]]["grids"]
                self.assertEqual([near(grids, tuple(q), bob) for q in record["asked"]], record["answers"])

    def test_cube_rounding_is_the_nearest_centre(self):
        for i in range(400):
            x = MAP[0] + (i * 0.6180339887 % 1) * (MAP[1] - MAP[0])
            y = MAP[2] + (i * 0.4142135623 % 1) * (MAP[3] - MAP[2])
            for k in range(3):
                self.assertEqual(cell_of(k, x, y), nearest_cell(k, x, y))

    def test_bob_is_inside_the_patch_cell_the_first_word_names(self):
        for b in range(200):
            data = byte(b)(GAME_BYTES)
            index = (int.from_bytes(data[:4], "big") * 25) // 2 ** 32
            self.assertEqual(cell_of(0, *bob_of(data)), PATCH[index])

    def test_worked_program_wins_exactly_as_predicted(self):
        with run_game.Runner(WORKED) as runner:
            for b in range(3):
                game = FindGame("three-grids", byte(b))
                won, questions, answer = runner.play(game)
                self.assertTrue(won, b)
                self.assertLessEqual(questions, BUDGET)
                game = FindGame("one-grid", byte(b))
                won, _, answer = runner.play(game)
                centre = center_of(0, *cell_of(0, *game._bob))
                self.assertLess(math.hypot(answer["x"] - centre[0], answer["y"] - centre[1]), 1e-9)
                self.assertEqual(won, math.hypot(centre[0] - game._bob[0], centre[1] - game._bob[1]) <= WIN_RADIUS)
        with run_game.Runner(STARTER) as runner:
            for exercise in EXERCISES:
                self.assertFalse(runner.play(FindGame(exercise, byte(1)))[0])

    def test_questions_arguments_and_sticky_failure(self):
        for bad in (None, 0, [1], [float("nan"), 0], [MAP[1] + 1, 0], [0, MAP[2] - 0.5], [1, 2, 3], ["1", 2], {"x": 1}, [True, 1]):
            game = FindGame("three-grids", byte(1))
            with self.assertRaisesRegex(GameError, re.escape(ASK_MESSAGE), msg=repr(bad)):
                game.ask(bad)
            with self.assertRaisesRegex(GameError, re.escape(ASK_MESSAGE)):
                game.ask([0, 0])
        spent = FindGame("one-grid", byte(1))
        for _ in range(BUDGET):
            spent.ask([0, 0])
        with self.assertRaisesRegex(GameError, BUDGET_MESSAGE):
            spent.ask([0, 0])
        with self.assertRaisesRegex(GameError, BUDGET_MESSAGE):
            spent.finish({"x": 0, "y": 0})
        early = FindGame("one-grid", byte(1))
        early.rules()
        with self.assertRaisesRegex(GameError, re.escape(FIRST_MESSAGE)):
            early.finish({"x": 0, "y": 0})
        for answer in (None, 5, {"x": 1}, {"x": 1, "y": "2"}, {"x": 1, "y": 2, "z": 3}, {"x": float("nan"), "y": 0}, [1, 2]):
            g = FindGame("one-grid", byte(1))
            g.ask([0, 0])
            with self.assertRaisesRegex(GameError, re.escape(RETURN_MESSAGE), msg=repr(answer)):
                g.finish(answer)
        done = FindGame("one-grid", byte(1))
        done.ask([0, 0])
        done.finish({"x": 0, "y": 0})
        with self.assertRaisesRegex(GameError, CLOSED_MESSAGE):
            done.ask([0, 0])
        with self.assertRaisesRegex(GameError, "Unknown construction"):
            FindGame("two-grids", byte(1))

    def test_secrets_come_from_the_secrets_module(self):
        with mock.patch.object(game_module.secrets, "token_bytes", wraps=game_module.secrets.token_bytes) as source:
            FindGame("three-grids")
        source.assert_called_once_with(GAME_BYTES)

    def test_oracle_offers_rules_and_ask_and_nothing_else(self):
        probe = (
            "def recover(oracle):\n"
            "    assert dir(oracle) == ['ask', 'rules'], dir(oracle)\n"
            "    assert repr(oracle) == '<oracle: rules, ask>', repr(oracle)\n"
            "    for name in ('_bob', '_asked', 'finish', '_closed', 'game', '__dict__'):\n"
            "        try:\n"
            "            getattr(oracle, name)\n"
            "        except AttributeError:\n"
            "            pass\n"
            "        else:\n"
            "            raise RuntimeError('the oracle has ' + name)\n"
            "    oracle.ask(0, 0)\n"
            "    return {'x': -2.5, 'y': -2.5}\n"
        )
        self.assertFalse(play(probe)[0])

    def test_the_game_is_not_in_the_program_process(self):
        search = (
            "import gc, sys\n"
            "def is_game(value):\n"
            "    if type(value).__name__ == 'FindGame':\n"
            "        return True\n"
            "    # The game's state: _bob is a pair of floats. (Python 3.14 keeps a dict of interned\n"
            "    # names, '_bob' -> '_bob', which a test on the keys alone mistakes for the game.)\n"
            "    v = value.get('_bob') if type(value) is dict else None\n"
            "    return type(v) is tuple and len(v) == 2 and all(type(x) is float for x in v)\n"
            "def recover(oracle):\n"
            "    if any(is_game(value) for value in gc.get_objects()):\n"
            "        raise RuntimeError('found the game with gc')\n"
            "    frame = sys._getframe()\n"
            "    while frame is not None:\n"
            "        if any(is_game(value) for value in frame.f_locals.values()):\n"
            "            raise RuntimeError('found the game on the call stack')\n"
            "        frame = frame.f_back\n"
            "    oracle.ask(0, 0)\n"
            "    return {'x': -2.5, 'y': -2.5}\n"
        )
        self.assertFalse(play(search)[0])
        namespace = {"__name__": "search"}
        exec(search, namespace)
        game = FindGame("three-grids", byte(1))
        with self.assertRaisesRegex(RuntimeError, "found the game"):
            namespace["recover"](game)
        self.assertIsNotNone(game)

    def test_reading_or_changing_the_game_is_an_error_not_a_win(self):
        for source, message in (
            ("def recover(oracle):\n    return oracle.bob\n", "The oracle has no method 'bob'. This game offers: rules, ask."),
            ("def recover(oracle):\n    oracle._used = False\n    return {}\n", "The oracle is read-only."),
            ("def recover(oracle):\n    return oracle.finish({})\n", "The oracle has no method 'finish'. This game offers: rules, ask."),
        ):
            with self.assertRaisesRegex(run_game.GameStopped, re.escape(message), msg=source):
                play(source)

    def test_caught_misuse_still_ends_the_game(self):
        caught = "def recover(oracle):\n    try:\n        {call}\n    except Exception:\n        pass\n    oracle.ask(0, 0)\n    return {{'x': 0.0, 'y': 0.0}}\n"
        for call in ("oracle.ask(99, 0)", "oracle.ask(1)", "oracle.ask('a', 'b')"):
            source = caught.format(call=call)
            game = FindGame("three-grids", byte(1))
            with self.assertRaisesRegex(GameError, re.escape(ASK_MESSAGE), msg=source):
                run_game.play(source, "three-grids", game)
            with self.assertRaises(GameError):
                game.finish({"x": 0, "y": 0})

    def test_answers_travel_as_on_the_page(self):
        for answer, message in (("{'x': 1}", RETURN_MESSAGE), ("[1, 2]", RETURN_MESSAGE), ("{'x': 1, 'y': 2, 'z': 3}", RETURN_MESSAGE),
                                ("{'x': 1, 'y': '2'}", RETURN_MESSAGE), ("None", "without returning anything")):
            with self.assertRaisesRegex(GameError, re.escape(message), msg=answer):
                play(f"def recover(oracle):\n    oracle.ask(0, 0)\n    return {answer}\n")

    def test_async_programs_must_await(self):
        awaited = "async def recover(oracle):\n    r = await oracle.rules()\n    v = await oracle.ask(0, 0)\n    return {'x': r['map'][0], 'y': r['map'][2]}\n"
        forgotten = "async def recover(oracle):\n    oracle.ask(0, 0)\n    return {'x': 0, 'y': 0}\n"
        self.assertFalse(play(awaited)[0])
        with self.assertRaisesRegex(GameError, "Await every oracle call"):
            play(forgotten)

    def test_exit_is_an_error(self):
        with self.assertRaisesRegex(GameError, "exit"):
            play("def recover(oracle):\n    raise SystemExit(0)\n")
        with self.assertRaisesRegex(GameError, "ended its Python process"):
            play("import os\ndef recover(oracle):\n    os._exit(0)\n")

    def test_a_game_has_a_time_limit(self):
        self.assertEqual(run_game.TIME_LIMIT, 4.0)
        with self.assertRaisesRegex(GameError, "took longer than 0.5 seconds"):
            run_game.play("import time\ndef recover(oracle):\n    time.sleep(3)\n    return {}\n", "three-grids", FindGame("three-grids", byte(1)), time_limit=0.5)

    def test_run_game_command(self):
        def command(*arguments):
            return subprocess.run([sys.executable, "run_game.py", *arguments], cwd=ROOT, capture_output=True, text=True, timeout=300)

        done = command("solutions/worked.py", "--exercise", "three-grids", "--trials", "5")
        self.assertEqual(done.returncode, 0, done.stderr)
        self.assertIn("three-grids: 5/5 found", done.stdout)
        with tempfile.TemporaryDirectory() as folder:
            cheat = Path(folder) / "cheat.py"
            cheat.write_text("def recover(oracle) -> dict:\n    return oracle.bob\n", encoding="utf-8")
            refused = command(str(cheat), "--exercise", "one-grid", "--trials", "5")
        self.assertEqual(refused.returncode, 1)
        self.assertIn("game 1: error: The oracle has no method 'bob'", refused.stdout)
        self.assertIn("gives no success rate", refused.stdout)
        out = io.StringIO()
        with redirect_stdout(out):
            self.assertEqual(run_game.main([str(ROOT / "starters" / "find.py"), "--trials", "3"]), 0)
        self.assertEqual(len([line for line in out.getvalue().splitlines() if line.startswith("game ")]), 3)


if __name__ == "__main__":
    unittest.main()
