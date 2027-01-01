import math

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
