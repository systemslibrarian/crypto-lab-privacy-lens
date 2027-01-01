"""Public constructor."""

from labkit.game import FindGame


def create_game(exercise="three-grids", random_bytes=None):
    """Create one fresh game: Bob stands somewhere in the patch; find him."""
    return FindGame(exercise) if random_bytes is None else FindGame(exercise, random_bytes)


__all__ = ["create_game"]
