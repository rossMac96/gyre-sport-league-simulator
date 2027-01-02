"""Settings shared by the live prototype.

There was no Python runtime here yet.  The roster size is deliberately one
setting rather than a collection of 2v2-specific decision branches; the fixed
step runtime will consume it when it builds a match context in sequence 2.
"""

from typing import Final

# Players per team in the initial local test configuration.  This is a test
# roster size, not a replacement for the seven-a-side laws.
num_players: Final[int] = 2

__all__ = ["num_players"]
