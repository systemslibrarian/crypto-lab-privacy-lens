def recover(oracle) -> dict:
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
