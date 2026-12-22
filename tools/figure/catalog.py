"""Every exercise animation by name."""
import board
import climb
import home
import mobility
import moves
from home import Home
from moves import Move

BASES = {"Home", "Seated", "HandUp", "Kneeling", "Grip", "Climb"}

MOVES = dict(moves.MOVES)
for m in (board, climb, home, mobility):
    for k, v in vars(m).items():
        if isinstance(v, type) and v.__module__ == m.__name__ and issubclass(v, Move) and k not in BASES:
            MOVES[k.lower()] = v
for v in MOVES.values():
    if issubclass(v, Home):
        v.prepare()
