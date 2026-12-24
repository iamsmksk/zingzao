"""Put the project root on sys.path so `matchmaker` imports without being installed."""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
