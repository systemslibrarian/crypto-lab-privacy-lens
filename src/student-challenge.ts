import { mountStudentWorkspace, type StudentExercise } from 'crypto-lab-hidden-bit/experiments';
import 'crypto-lab-hidden-bit/experiments/style.css';
import { BUDGET, createFindGame, EXERCISES, type ExerciseId, type FindAnswer } from './challenge/find-game';
import { withReading } from './reading';

export const PYTHON_WORKED = `import math

S3 = math.sqrt(3)
D = S3 / 2
OFFSETS = [(0, 0), (0, 1), (0, -1)]


def js_round(v):
    # JavaScript's Math.round, so the cells agree with the page's to the last bit.
    return math.floor(v + 0.5)


def cell(k, x, y):
    # The cell of grid k holding (x, y): the nearest centre, by cube rounding.
    x -= OFFSETS[k][0]
    y -= OFFSETS[k][1]
    fq = S3 / 3 * x - y / 3
    fr = 2 / 3 * y
    fs = -fq - fr
    q, r, s = js_round(fq), js_round(fr), js_round(fs)
    dq, dr, ds = abs(q - fq), abs(r - fr), abs(s - fs)
    if dq > dr and dq > ds:
        q = -r - s
    elif dr > ds:
        r = -q - s
    return (k, q, r)


def triangles(box):
    # The three grids' edges cut the map into triangles of side 1. Every point
    # of one triangle gets the same answer to every question: nothing finer
    # can ever be learned.
    x0, x1, y0, y1 = box
    out = []
    for j in range(math.floor(x0 / D) - 2, math.ceil(x1 / D) + 3):
        for i in range(math.floor(y0 - j / 2) - 2, math.ceil(y1 - j / 2) + 3):
            p = [(j * D, i + j / 2), ((j) * D, (i + 1) + j / 2), ((j + 1) * D, i + (j + 1) / 2), ((j + 1) * D, (i + 1) + (j + 1) / 2)]
            for a, b, c in ((p[0], p[1], p[2]), (p[1], p[3], p[2])):
                cx = (a[0] + b[0] + c[0]) / 3
                cy = (a[1] + b[1] + c[1]) / 3
                if x0 <= cx <= x1 and y0 <= cy <= y1:
                    out.append((cx, cy, [cell(k, cx, cy) for k in range(3)]))
    return out


def recover(oracle) -> dict:
    rules = oracle.rules()
    grids = rules["grids"]
    tris = triangles(rules["map"])
    # For each grid's cell, the triangles inside it.
    holding = {}
    for n, t in enumerate(tris):
        for k in grids:
            holding.setdefault(t[2][k], set()).add(n)
    near = lambda n: set().union(*(holding[tris[n][2][k]] for k in grids))
    left = set(range(len(tris)))
    asked = 0
    while asked < rules["budget"] and len(left) > 1:
        # Ask from the triangle whose answer splits what is left most evenly.
        best, score = None, 0
        for n in range(len(tris)):
            yes = len(near(n) & left)
            if min(yes, len(left) - yes) > score:
                best, score = n, min(yes, len(left) - yes)
        if best is None:
            break
        v = oracle.ask(tris[best][0], tris[best][1])
        asked += 1
        left = left & near(best) if v["near"] else left - near(best)
    # Answer the centre of what is left.
    x = y = 0.0
    for n in sorted(left):
        x += tris[n][0]
        y += tris[n][1]
    return {"x": x / len(left), "y": y / len(left)}
`;

export const PYTHON_CONTROL = `import math

MIDDLE = (2 * math.sqrt(3), 3.0)


def recover(oracle) -> dict:
    # Control: one question from the middle of the patch, then answer the middle.
    oracle.ask(MIDDLE[0], MIDDLE[1])
    return {"x": MIDDLE[0], "y": MIDDLE[1]}
`;

export const PYTHON_STARTER = `def recover(oracle) -> dict:
    rules = oracle.rules()
    # rules["grids"]: the grids in play, numbered 0, 1, 2. rules["budget"]: questions per game.
    # rules["map"]: [x0, x1, y0, y1]. rules["patch"]: Bob's 25 possible cells of grid 0, as [q, r].
    # Cells are hexagons of side 1. Grid k's cell (q, r) has centre
    #   (sqrt(3) * (q + r / 2), 1.5 * r + o), with o = 0, 1, -1 for grids 0, 1, 2.
    v = oracle.ask(3.0, 3.0)
    # v["near"]: True when (3, 3) shares a cell with Bob in some grid in play.
    # v["asksLeft"]: questions left in this game.
    # TODO: narrow Bob down. This answers the corner of the map, which never wins.
    return {"x": rules["map"][0], "y": rules["map"][2]}
`;

const JS_WORKED = `async function recover(oracle) {
  // The same greedy narrowing as the Python version: see the Python tab of the kit.
  throw new Error('Use the Python worked program.');
}`;
const starter = `async function recover(oracle) {
  const rules = await oracle.rules();
  await oracle.ask(3, 3);
  return { x: rules.map[0], y: rules.map[2] };
}`;

const apiHint = 'async function recover(oracle) returns { x, y }. await oracle.rules() is free; await oracle.ask(x, y) answers { near, asksLeft }.';
const pythonApiHint = `def recover(oracle) -> dict: return {"x": float, "y": float}, your estimate of Bob's position. oracle.rules() is free and returns {"grids", "budget", "winRadius", "map", "patch"}. oracle.ask(x, y) puts Alice at (x, y) on the map and returns {"near": bool, "asksLeft": int}; at most ${BUDGET} questions per game.`;

const QUICK_REFERENCE: readonly [string, string][] = [
  ['Follow the starter', 'Your function is <code>def recover(oracle) -&gt; dict</code>. It returns <code>{"x": ..., "y": ...}</code>: your estimate of where Bob stands, in units of the hexagon side.'],
  ['Synchronous functions', 'Call the oracle without <code>await</code>: <code>v = oracle.ask(3.0, 3.0)</code>. A program that starts with <code>async def</code> must write <code>await oracle.ask(3.0, 3.0)</code>.'],
  ['Return shapes', '<code>oracle.ask</code> returns a dict: <code>v["near"]</code> is <code>True</code> or <code>False</code>, <code>v["asksLeft"]</code> a whole number. <code>oracle.rules()</code> returns a dict of lists and numbers.'],
  ['Bytes:', ''],
  ['Helpers:', ''],
  ['Compare bytes', ''],
];

function adaptQuickReference(panel: HTMLElement): void {
  const helpers = panel.querySelector<HTMLElement>('#student-python-helpers-help');
  if (helpers) {
    helpers.textContent = 'This game deals in positions on a map (pairs of numbers), not bytes. The byte helpers the shared workspace offers are not needed here; the math module is.';
    helpers.dataset.labReference = 'privacy-lens';
  }
  for (const item of panel.querySelectorAll<HTMLLIElement>('#student-python-reference li')) {
    const text = item.textContent ?? '';
    const match = QUICK_REFERENCE.find(([start]) => text.startsWith(start));
    if (!match) continue;
    if (match[1]) {
      item.innerHTML = match[1];
      item.dataset.labReference = 'privacy-lens';
    } else item.remove();
  }
}

const EXPLAIN: Readonly<Record<ExerciseId, { best: string; why: string; control: string }>> = {
  'three-grids': {
    best: 'Success 100%',
    why: 'This game’s oracle is OR-only — each answer is one bit, NEAR or not, though the protocol gives Alice three per-grid results — but questions from well-chosen places split the possible positions. The three grids cut the map into triangles of side 1, and the answers can single out Bob’s triangle (at most 39 questions for any triangle of the patch). Its centre is within 1/√3, about 0.577, of every point in it — inside the 0.6 the game asks for.',
    control: 'Success about 1.74% (0.24π/(25√3)): one question says almost nothing, so the answer is a guess at the middle of the patch.',
  },
  'one-grid': {
    best: 'Success about 43.5% (0.24π/√3)',
    why: 'With one grid the answers can only find Bob’s hexagon, inside which he is anywhere. The best answer is its centre, and Bob is within 0.6 of it with probability π·0.6² divided by the hexagon’s area 3√3/2.',
    control: 'Success about 1.74% (0.24π/(25√3)).',
  },
};

function exercise(id: ExerciseId): StudentExercise<FindAnswer> {
  const ex = EXERCISES[id];
  const e = EXPLAIN[id];
  return {
    id,
    label: ex.label,
    description: `Bob stands still somewhere in a patch of 25 hexagonal cells. You are Alice: ask "are we near?" from positions you choose, up to ${BUDGET} times, and name a point within 0.6 of him. Each answer comes from real private equality tests, ${id === 'one-grid' ? 'on one grid' : 'one on each of three offset grids'}.`,
    inputHint: 'oracle.ask(x, y) runs the PETs with Alice at (x, y) and returns only whether any of them said EQUAL.',
    apiHint,
    metric: {
      kind: 'recovery',
      explanation: 'Success rate = games in which your answer is within 0.6 of Bob ÷ games. Each game places Bob afresh: a cell of the patch, then a point in it, both uniform. The 95% interval is the Wilson interval.',
    },
    card: withReading('challenge', {
      construction: ex.label,
      game: 'Each question is real: Alice encrypts her cell of each grid under a fresh ElGamal key on P-256, Bob blinds the difference with his own cell, and Alice decrypts. The oracle tells you only NEAR (some grid said EQUAL) or not near — an OR-only game: the protocol itself gives Alice all three per-grid results.',
      budget: `${BUDGET} questions per game; oracle.rules() is free.`,
      predict: 'Before you run: with one bit per answer (this game’s OR-only oracle), can Alice find Bob to within 0.6? Does it matter whether there are three grids or one?',
    }),
    starter,
    python: { starter: PYTHON_STARTER, apiHint: pythonApiHint },
    worked: {
      source: JS_WORKED,
      pythonSource: PYTHON_WORKED,
      title: 'Split the possible positions in half, one question at a time',
      prediction: e.best,
      explanation: e.why,
      extension: {
        source: starter,
        pythonSource: PYTHON_CONTROL,
        title: 'Control: one question, then guess the middle',
        prediction: e.control,
        explanation: 'The control asks once and answers the middle of the patch. What finds Bob is the stream of questions, not any single answer.',
      },
    },
    createGame: () => createFindGame(id),
  };
}

export const findExercises: readonly StudentExercise<FindAnswer>[] = (Object.keys(EXERCISES) as ExerciseId[]).map(exercise);

export function mountFindChallenge(panel: HTMLElement): void {
  mountStudentWorkspace(panel, {
    exercises: findExercises,
    kind: 'Recover',
    level: 'Intermediate',
    goal: 'Play Alice: write a Python program that finds a friend from nothing but "are we near?" answers — one bit each, in this OR-only game — and measure how close it gets.',
    heading: 'Challenge',
    kicker: 'STUDENT-WRITTEN PYTHON',
    intro: 'Private proximity testing tells Alice one thing per question: whether she and Bob are near. The cryptography keeps everything else hidden. But Alice may ask again, from wherever she likes. Your program decides where to ask from and, at the end, where Bob is.',
    rules: `Your program may call oracle.rules() freely and oracle.ask(x, y) up to ${BUDGET} times, with a position on the map, and must return {"x": number, "y": number}. You win when it is within 0.6 of Bob. A position off the map, too many questions, a malformed answer, an error or a timeout stops the whole batch.`,
    runtimeHint: 'Each game runs your program again from the start, with Bob placed afresh. Python runs in a separate worker. A game that takes longer than 4 seconds stops the worker; the next Run starts a new one.',
    traceHint: 'The record shows, for each game, where your program asked from and what the PETs answered.',
    languages: ['python'],
    classroom: {
      title: 'A classroom experiment',
      steps: [
        'Before running, predict the success of the worked program with three grids and with one.',
        'Run the starter, the worked program and the control on both exercises. Do the results match your predictions?',
        'Explain why one grid can never do better than about 43.5%, however many questions you ask.',
        'Exhibit 05 runs the same narrowing. Say what a deployment could do, outside the cryptography, to make it harder.',
      ],
      handIn: 'Hand in your Python program, your predictions, the measured success rates, and one paragraph on what one private equality test hides and what a stream of them reveals.',
      link: { href: 'https://github.com/systemslibrarian/crypto-lab-privacy-lens/blob/main/docs/attack-challenge.md', label: 'Instructor and student worksheet' },
    },
    defaultTrials: 10,
    maxTrials: 1000,
    pythonKit: { href: 'privacy-lens-python-kit.zip', label: 'Download the Python kit' },
    exportFilename: 'privacy-lens-experiment.json',
    onMount: adaptQuickReference,
  });
}
