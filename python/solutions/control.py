import math

MIDDLE = (2 * math.sqrt(3), 3.0)


def recover(oracle) -> dict:
    # Control: one question from the middle of the patch, then answer the middle.
    oracle.ask(MIDDLE[0], MIDDLE[1])
    return {"x": MIDDLE[0], "y": MIDDLE[1]}
