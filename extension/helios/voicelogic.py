"""What Helios does with what it hears. No audio and no models in here, so it can be tested on its own.

Nothing is kept or sent anywhere unless the person said the wake word first:
  - a sentence that starts with "Helios" is a command
  - "Helios" on its own means "I'm talking to you": the NEXT sentence (within a few seconds) is the command
  - everything else is dropped on the spot
"""
import re

# The small speech model hears "Helios" in several ways. These are the ones seen in practice, plus the usual near-misses.
WAKE = re.compile(
    r"^\s*(?:(?:hey|hi|okay|ok|hello)\s+)?"
    r"(?:helios|hell\s+he\s+o(?:wes|ws|s)?|hell\s+yo(?:'?s)?|he\s+lee\s+(?:us|os)|hey\s+lee\s+(?:us|os)|healy\s+os|heal\s+ee\s+us)\b[\s,.:;!?-]*",
    re.I,
)
# Wake word first, then an ordinary request. "Helios stop" is always honoured at once.
STOP = re.compile(r"^(?:stop|quiet|be quiet|shut up|cancel|never ?mind|that'?s enough)\b", re.I)
AWAIT_SECONDS = 8.0
FOLLOW_SECONDS = 25.0     # after Helios finishes speaking, the next sentence needs no "Helios": it is a conversation


# The bigger speech model writes the name as other sounds-alike words ("hell he has", "hell he knows", "he loses"). Only used when the
# separate name-only model has already heard "Helios" in the same sentence, so ordinary talk is never cut up by it.
FUZZY = re.compile(
    r"^\s*(?:(?:hey|hi|okay|ok|hello)\s+)?(?:hello'?s\b|(?:hell|he|heal|healy|hello|hale|hail|hey)"
    r"(?:\s+(?:he|hee|ha|has|hi|lee|lease|lo|low|loss|loses|knows|owes|oh|o|us|ous|is|as|was|ows|os)){1,2}\b)[\s,.:;!?-]*", re.I)


def strip_garbled_wake(text):
    m = FUZZY.match(str(text or ""))
    return str(text)[m.end():].strip(" ,.:;!?-") if m else str(text or "").strip()


def strip_name_any(text):
    """Takes the name off the front of a sentence however it was written: Helios, or a sounds-like phrase."""
    t = str(text or "").strip()
    for rx in (WAKE, FUZZY):
        m = rx.match(t)
        if m:
            return t[m.end():].strip(" ,.:;!?-")
    return t


def split_wake(text):
    """(woke, command): did the sentence start with the wake word, and what came after it."""
    t = str(text or "").strip()
    m = WAKE.match(t)
    if not m:
        return False, t
    return True, t[m.end():].strip(" ,.:;!?-")


class Ears:
    """Takes finished sentences from the speech model, one at a time, and says what to do with each."""

    def __init__(self, now=0.0):
        self.waiting_since = None
        self.now = now
        self.follow_until = None
        self.follow_for = FOLLOW_SECONDS

    def open_follow(self, now, seconds=None):
        """A conversation is going: for a while, any sentence counts as the next thing said to Helios."""
        self.follow_for = float(seconds) if seconds else FOLLOW_SECONDS
        self.follow_until = now + self.follow_for

    def close_follow(self):
        self.follow_until = None

    def following(self, now):
        return self.follow_until is not None and now <= self.follow_until

    def follow_ended(self, now):
        """True once, when a conversation has gone quiet and the wake word is needed again."""
        if self.follow_until is not None and now > self.follow_until:
            self.follow_until = None
            return True
        return False

    def hear(self, text, grammar_text="", now=0.0):
        """Returns ('wake', '') | ('command', text) | ('stop', '') | ('ignore', '').

        text         what the full speech model made of the sentence
        grammar_text what the wake-word-only model made of it (more reliable for the word "Helios" itself)
        """
        text = str(text or "").strip()
        woke, cmd = split_wake(text)
        if not woke and "helios" in str(grammar_text or "").lower().split() and FUZZY.match(text):
            woke, cmd = True, strip_garbled_wake(text)   # the full model wrote the name as a sounds-like phrase AND the name-only model agrees: both must hear it
        if woke:
            self.waiting_since = None
            if not cmd:
                self.waiting_since = now
                return "wake", ""
            return self._decide(cmd)
        if self.following(now) and text:
            self.follow_until = now + self.follow_for      # every turn keeps the conversation open
            return self._decide(text)
        if self.waiting_since is not None:
            if now - self.waiting_since <= AWAIT_SECONDS:
                self.waiting_since = None
                return self._decide(text) if text else ("ignore", "")
            self.waiting_since = None
        return "ignore", ""

    def _decide(self, cmd):
        return ("stop", "") if STOP.match(cmd) else ("command", cmd)

    def expired(self, now):
        """True once, when a lone 'Helios' has waited too long for its command."""
        if self.waiting_since is not None and now - self.waiting_since > AWAIT_SECONDS:
            self.waiting_since = None
            return True
        return False


def sentences(text, limit=400):
    """Cuts a reply into sentences, so the first one can be spoken while the rest is still being made."""
    text = re.sub(r"\s+", " ", str(text or "")).strip()
    parts = re.split(r"(?<=[.!?])\s+(?=[A-Z0-9\"'(])", text)
    out = []
    for p in parts:
        p = p.strip()
        while len(p) > limit:                       # a very long sentence is cut at a comma or space
            cut = max(p.rfind(", ", 0, limit), p.rfind(" ", 0, limit))
            cut = cut if cut > 40 else limit
            out.append(p[:cut + 1].strip())
            p = p[cut + 1:].strip()
        if p:
            out.append(p)
    return out


# ---- how it is said: phrases, the beats between them, and a little variety
# A phrase is a piece the voice says in one go. The beat after it depends on what ended it, the way a person breathes: a short one at a comma,
# a longer one at the end of a sentence, longest before a new thought. Long sentences are cut at a natural spot so they do not run on.
BEATS = {".": 0.40, "?": 0.46, "!": 0.36, "…": 0.55, ":": 0.30, ";": 0.24, ",": 0.14, "—": 0.20, "-": 0.20}
SOFT_CUT = re.compile(r"(?<=,)\s+|\s+(?=(?:and|but|so|because|which|while|though|then)\s)|\s+—\s+|(?<=;)\s+")
SHORT_OPENER = 3          # words: an opener like "Good morning." or "Right," gets a lighter beat


def phrases(text, soft_limit=60):
    """[(words, beat_in_seconds, kind)] where kind is 'question', 'exclaim' or 'say'."""
    out = []
    for sent in sentences(text):
        end = sent[-1] if sent and sent[-1] in ".?!…" else "."
        kind = "question" if end == "?" else "exclaim" if end == "!" else "say"
        pieces = [sent]
        if len(sent) > soft_limit:
            pieces = [x.strip() for x in SOFT_CUT.split(sent) if x and x.strip()]
            merged = []                                   # never leave a tiny scrap on its own
            for x in pieces:
                if merged and (len(x) < 14 or len(merged[-1]) < 14):
                    merged[-1] = merged[-1] + " " + x
                else:
                    merged.append(x)
            pieces = merged
        for i, piece in enumerate(pieces):
            last = i == len(pieces) - 1
            tail = piece.rstrip()[-1:] if piece.strip() else "."
            beat = BEATS.get(end if last else (tail if tail in BEATS else ","), 0.14 if not last else 0.4)
            if last and len(piece.split()) <= SHORT_OPENER and end == ".":
                beat = 0.30                                # "Good morning." then a breath, not a full stop
            out.append((piece, beat, kind if last else "say"))
    return out


# ---- feeling: a sentence can start with a one-word tag like [warm]. The tag is never spoken; it only changes how the next words are said.
# pace > 1 is slower. pitch > 1 is higher. noise is how much the delivery varies, rhythm how uneven the timing is, beat scales the pauses,
# end is how far a "!" sentence rises at the close, gain is loudness, weight (optional) is extra depth in the low voice.
MOODS = {
    "neutral":   dict(pace=1.00, pitch=1.000, noise=0.00,  rhythm=0.00,  beat=1.00, end=0.00, gain=1.00),
    "warm":      dict(pace=1.05, pitch=0.990, noise=0.04,  rhythm=0.05,  beat=1.15, end=0.00, gain=0.92),
    "excited":   dict(pace=0.93, pitch=1.040, noise=0.12,  rhythm=0.12,  beat=0.80, end=0.06, gain=1.00),
    "amused":    dict(pace=0.97, pitch=1.025, noise=0.12,  rhythm=0.10,  beat=1.05, end=0.05, gain=0.97),
    "concerned": dict(pace=1.10, pitch=0.970, noise=-0.04, rhythm=0.00,  beat=1.30, end=0.00, gain=0.88),
    "calm":      dict(pace=1.10, pitch=0.980, noise=-0.08, rhythm=-0.10, beat=1.20, end=0.00, gain=0.90),
    "serious":   dict(pace=1.06, pitch=0.960, noise=-0.10, rhythm=-0.05, beat=1.25, end=0.00, gain=0.95),
    "menacing":  dict(pace=1.22, pitch=0.920, noise=-0.14, rhythm=-0.22, beat=1.80, end=0.00, gain=1.00, weight=0.55),   # a cold, slow, deep villain: only when asked for
}
MOOD_TAG = re.compile(r"\[(" + "|".join(MOODS) + r")\]\s*", re.I)


def moods(text, start="neutral"):
    """[(mood, words)]: the text cut at each [tag], every piece said in the mood of the tag before it."""
    out, mood, pos = [], start, 0
    for m in MOOD_TAG.finditer(str(text or "")):
        chunk = text[pos:m.start()].strip()
        if chunk:
            out.append((mood, chunk))
        mood = m.group(1).lower()
        pos = m.end()
    tail = str(text or "")[pos:].strip()
    if tail:
        out.append((mood, tail))
    return out


def strip_moods(text):
    """The words as they should appear on screen: no tags."""
    return re.sub(r"\s+", " ", MOOD_TAG.sub("", str(text or ""))).strip()


def vary(rng, noise, length, spread=0.06):
    """A little variety from one phrase to the next, so no two sound as if they were stamped out by the same machine. Stays in a safe range."""
    n = min(0.75, max(0.35, noise + rng.uniform(-spread, spread * 1.3)))
    l = length * (1 + rng.uniform(-0.03, 0.03))
    return round(n, 3), round(l, 3)


ABBREV = [(r"\be\.g\.", "for example"), (r"\bi\.e\.", "that is"), (r"\betc\.", "et cetera"), (r"\bvs\.?(?=\s)", "versus"), (r"\bapprox\.", "approximately"),
          (r"\bw/o\b", "without"), (r"\bw/(?=\s)", "with"), (r"\bCtrl\+", "control "), (r"\bAlt\+", "alt "), (r"\bShift\+", "shift ")]


def speakable(text):
    """What is worth reading aloud, in the way the voice reads it best: no code, links or markdown marks, and symbols turned into words."""
    t = str(text or "")
    t = re.sub(r"```.*?```", " (code left out) ", t, flags=re.S)
    t = re.sub(r"`([^`]*)`", r"\1", t)
    t = re.sub(r"\[([^\]]+)\]\((?:https?://)[^)]+\)", r"\1", t)
    t = re.sub(r"https?://\S+", "a link", t)
    t = re.sub(r"[A-Za-z]:\\[^\s]+|(?:\.{0,2}/)?(?:[\w.-]+/){2,}[\w.-]+", "a file", t)          # paths are not read out
    for pat, word in ABBREV:
        t = re.sub(pat, word, t, flags=re.I)
    t = re.sub(r"[\u2014\u2013]|\s--\s", ", ", t)                                             # dashes become a short pause
    t = t.replace("\u2026", ".").replace("=>", " to ").replace("->", " to ").replace("\u2192", " to ")
    t = re.sub(r"\$\s?(\d[\d,]*(?:\.\d+)?)", r"\1 dollars", t)
    t = re.sub(r"(\d)\s?%", r"\1 percent", t)
    t = re.sub(r"\s&\s", " and ", t)
    t = re.sub(r"(?<=\w)\s?\+\s?(?=\w)", " plus ", t)
    t = re.sub(r"(?<=[A-Za-z])_(?=[A-Za-z])", " ", t)                                         # snake_case is read as words
    t = re.sub(r"[*_#>|~^\\<>{}\[\]]+", " ", t)
    t = re.sub(r"[\U0001F000-\U0001FFFF\u2600-\u27BF\uFE0F]", "", t)                           # emoji
    t = re.sub(r"^\s*[-\u2022]\s+", "", t, flags=re.M)
    t = re.sub(r"\(\s*\)", "", t)
    t = re.sub(r"([.!?,])\1+", r"\1", t)
    t = re.sub(r"\s+([,.!?;:])", r"\1", t)
    return re.sub(r"\s+", " ", t).strip()


def rms(block):
    """Average loudness of a block of 16-bit sound given as bytes, on the same scale as the samples."""
    import array
    a = array.array("h", block)
    return (sum(x * x for x in a) / len(a)) ** 0.5 if len(a) else 0.0


def level(samples):
    """0..1 loudness of a block of 16-bit samples, for the orb. Quiet rooms stay near 0."""
    if not len(samples):
        return 0.0
    peak = max(abs(int(s)) for s in samples[:: max(1, len(samples) // 256)])
    return min(1.0, peak / 12000.0)

