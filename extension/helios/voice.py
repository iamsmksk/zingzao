"""Helios's ears and voice, as a small program ZingZao starts while the Helios panel is open and stops when it closes.

It listens to the microphone, and only passes on what was said AFTER the word "Helios". It speaks replies out loud.
Everything stays on this computer: Vosk hears, Piper speaks.

ZingZao talks to it with one JSON object per line.
  to it:    {"cmd":"say","text":"..."}  {"cmd":"stop"}  {"cmd":"mute","on":true}  {"cmd":"quit"}
  from it:  {"type":"ready"}  {"type":"wake"}  {"type":"heard","text":"..."}  {"type":"stop"}  {"type":"idle"}
            {"type":"level","v":0..1,"who":"you"|"helios"}  {"type":"speaking","on":true|false}  {"type":"error","text":"..."}
"""
import json
import os
import queue
import sys
import threading
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import voicelogic  # noqa: E402

HOME = Path(os.environ.get("ZING_HELIOS_HOME") or Path.home() / ".zingzao" / "helios")
RATE = 16000
BLOCK = 2000          # 125 ms of sound at a time
SHIMMER = float(os.environ.get("ZING_HELIOS_SHIMMER", "0.06"))   # 0 turns the faint hologram ring off
# The designed voice ("crisp and confident"): Joe, played back 3% faster (a slightly higher pitch), asked to speak 10% quicker,
# with a steadier, more even delivery. PITCH changes the playback rate; the length_scale below cancels the speed that change would add.
PITCH, PACE, EXPRESSION, RHYTHM = (float(os.environ.get(k, d)) for k, d in (("ZING_HELIOS_PITCH", "1.03"), ("ZING_HELIOS_PACE", "0.90"), ("ZING_HELIOS_EXPRESSION", "0.50"), ("ZING_HELIOS_RHYTHM", "0.60")))
VOICE = os.environ.get("ZING_HELIOS_VOICE", "en_US-joe-medium.onnx")
DEBUG = os.environ.get("ZING_HELIOS_DEBUG") == "1"      # prints what each listener heard, for finding out why a sentence was missed
OUT = sys.stdout
_lock = threading.Lock()


def emit(**kw):
    with _lock:
        OUT.write(json.dumps(kw) + "\n")
        OUT.flush()


def find(pattern):
    hit = sorted(HOME.glob(pattern), key=lambda p: ("lgraph" not in p.name, p.name))      # the more accurate "lgraph" model first, if it is there
    if not hit:
        raise FileNotFoundError("Missing " + pattern + " in " + str(HOME) + ". Set Helios up again from its panel.")
    return hit[0]


def mic_device():
    d = os.environ.get("ZING_HELIOS_MIC", "").strip()
    return (int(d) if d.isdigit() else d) or None


# ---- the finish on the voice
POLISH = os.environ.get("ZING_HELIOS_POLISH", "1") != "0"
CUES = os.environ.get("ZING_HELIOS_CUES", "1") != "0"


def _smooth(np, x, rate, hz, taps=512):
    """x passed through a gentle low-pass at about hz (an exponential smoother, which numpy can do in one go)."""
    alpha = float(np.exp(-2.0 * np.pi * hz / rate))
    k = (1.0 - alpha) * alpha ** np.arange(taps)
    return np.convolve(x, k)[: len(x)]


def polish(np, a, rate, weight=0.0):
    """Warmth in the low voice, a touch of air on top, and a soft squeeze so quiet words are not lost: the broadcast sound of a film assistant."""
    if not POLISH or len(a) < 600:
        return a
    x = a.astype(np.float32) / 32768.0
    x = x + (0.30 + weight) * _smooth(np, x, rate, 220.0)       # warmth (and, for a menacing voice, depth)
    x = x + 0.14 * (x - _smooth(np, x, rate, 3200.0))           # air
    g = 1.7
    x = np.tanh(x * g) / np.tanh(g)                             # soft compression
    peak = float(np.max(np.abs(x))) or 1.0
    x = x * (0.86 / peak)
    return (x * 32767).astype(np.int16)


def question_lift(np, a, rate, amount=0.08):
    """Piper says a question flat. Over the last third the voice is played a little faster, which lifts the pitch the way a real question rises."""
    n = len(a)
    if n < rate * 0.5:
        return a
    cut = int(n * 0.66)
    tail = a[cut:].astype(np.float32)
    m = len(tail)
    pos = np.cumsum(1.0 + amount * np.linspace(0.0, 1.0, m)) - 1.0
    pos = pos[pos < m - 1]
    lifted = np.interp(pos, np.arange(m), tail)
    fade = np.linspace(1.0, 0.0, min(200, len(lifted)))
    lifted[-len(fade):] *= fade
    return np.concatenate([a[:cut].astype(np.float32), lifted]).astype(np.int16)


def tone(np, rate, f0, f1, ms, volume=0.10):
    """A short soft chirp from f0 to f1, for the listening cues."""
    n = int(rate * ms / 1000)
    t = np.arange(n) / rate
    f = f0 + (f1 - f0) * (t / max(t[-1], 1e-6))
    wave = np.sin(2 * np.pi * np.cumsum(f) / rate)
    env = np.sin(np.pi * np.arange(n) / n) ** 2                  # fades in and out, so there is no click
    return (wave * env * volume * 32767).astype(np.int16)


CUE_TONES = {"wake": (700.0, 1100.0, 110), "end": (900.0, 560.0, 140)}     # rising: I am listening. falling: I have stopped.


# ---- speaking
class Mouth:
    def __init__(self):
        import numpy as np
        from piper_tts import PiperVoice
        self.np = np
        self.PiperVoice = PiperVoice
        self.voice = PiperVoice.load(str(find(VOICE)))
        self.todo = queue.Queue()
        self.cancel = threading.Event()
        self.speaking = threading.Event()
        threading.Thread(target=self._run, daemon=True).start()

    def say(self, text):
        self.cancel.clear()
        self.todo.put([(m, voicelogic.speakable(c)) for m, c in voicelogic.moods(text)])     # [(mood, words)]: the feeling decides how each part is said

    def cue(self, name):
        """A small sound for 'I am listening' or 'I have stopped'. The microphone is muted while it plays, like any other sound Helios makes."""
        if CUES and name in CUE_TONES:
            self.todo.put(("cue", name))

    def stop(self):
        self.cancel.set()
        while not self.todo.empty():
            try:
                self.todo.get_nowait()
            except queue.Empty:
                break

    def design(self, noise=None, length=None, rhythm=None):
        from piper_tts.voice import SynthesisConfig
        return SynthesisConfig(length_scale=length or PACE * PITCH, noise_scale=noise or EXPRESSION, noise_w_scale=min(0.9, max(0.3, RHYTHM if rhythm is None else rhythm)))

    def shimmer(self, a, rate=None):
        """A very faint short echo, which is what gives the voice a hologram edge. Off when SHIMMER is 0."""
        if SHIMMER <= 0 or len(a) < 400:
            return a
        d = int((rate or self.voice.config.sample_rate) * 0.012)
        out = a.astype(self.np.float32)
        out[d:] += SHIMMER * a[:-d].astype(self.np.float32)
        return self.np.clip(out, -32000, 32000).astype(self.np.int16)

    def _run(self):
        import random
        import sounddevice as sd
        np = self.np
        rng = random.Random()
        stream = None

        def play(a, rate):
            nonlocal stream
            if stream is None or stream.samplerate != rate:
                if stream is not None:
                    stream.close()
                stream = sd.OutputStream(samplerate=rate, channels=1, dtype="int16")
                stream.start()
            step = int(rate * 0.05)
            for i in range(0, len(a), step):
                if self.cancel.is_set():
                    break
                part = a[i:i + step]
                emit(type="level", v=round(voicelogic.level(part), 2), who="helios")
                stream.write(part.reshape(-1, 1))

        while True:
            item = self.todo.get()
            if item is None:
                return
            if isinstance(item, tuple):                          # a cue: a soft sound, not speech
                try:
                    self.speaking.set()
                    f0, f1, ms = CUE_TONES[item[1]]
                    rate = int(self.voice.config.sample_rate * PITCH)
                    play(tone(np, rate, f0, f1, ms), rate)
                except Exception:  # noqa: BLE001
                    pass
                finally:
                    time.sleep(0.12)
                    self.speaking.clear()
                continue
            try:
                self.speaking.set()
                emit(type="speaking", on=True)
                for mood, text in item:
                    mo = voicelogic.MOODS.get(mood, voicelogic.MOODS["neutral"])
                    rate = int(self.voice.config.sample_rate * PITCH * mo["pitch"])
                    for words, beat, kind in voicelogic.phrases(text):
                        if self.cancel.is_set():
                            break
                        noise, length = voicelogic.vary(rng, EXPRESSION + mo["noise"], PACE * PITCH * mo["pace"] * mo["pitch"])
                        cfg = self.design(noise, length, RHYTHM + mo["rhythm"])
                        audio = [c.audio_int16_array for c in self.voice.synthesize(words, syn_config=cfg)]
                        if not audio or self.cancel.is_set():
                            continue
                        a = np.concatenate(audio)
                        if kind == "question":
                            a = question_lift(np, a, rate)
                        elif kind == "exclaim" and mo["end"] > 0:
                            a = question_lift(np, a, rate, mo["end"])          # a happy sentence ends on a lift
                        a = self.shimmer(polish(np, a, rate, mo.get("weight", 0.0)), rate)
                        if mo["gain"] != 1.0:
                            a = (a.astype(np.float32) * mo["gain"]).astype(np.int16)
                        play(a, rate)
                        if beat and not self.cancel.is_set():       # the breath before the next thought
                            play(np.zeros(int(rate * beat * mo["beat"]), dtype=np.int16), rate)
            except Exception as e:  # noqa: BLE001
                emit(type="error", text="Could not speak: " + str(e)[:200])
            finally:
                time.sleep(0.35)        # let the room go quiet so Helios does not hear its own last word
                self.speaking.clear()
                emit(type="speaking", on=False)


# ---- hearing it properly: a second, more accurate listener that re-reads each sentence once it is over
PROMPT = "Helios, set an alarm, set a timer, wake me up at seven, what's on my board, add a task, brainstorm, open the agent hub, open the coach, good morning."


class Whisper:
    """Whisper (faster-whisper, small) re-listens to every sentence the quick model flagged as a command. It is slower but more accurate.
    Loads in the background; until it is ready the quick model's words are used."""

    def __init__(self):
        self.model = None
        self.dir = HOME / "whisper-small"
        if os.environ.get("ZING_HELIOS_WHISPER", "1") != "0" and self.dir.exists():
            threading.Thread(target=self._load, daemon=True).start()

    def _load(self):
        try:
            from faster_whisper import WhisperModel
            self.model = WhisperModel("small", device="cpu", compute_type="int8", download_root=str(self.dir), local_files_only=True, cpu_threads=4)
            emit(type="hearing", engine="whisper")
        except Exception as e:  # noqa: BLE001
            emit(type="error", text="The better hearing did not load, so the quick one is used: " + str(e)[:160])

    def ready(self):
        return self.model is not None

    def transcribe(self, pcm):
        """The words in 16 kHz mono 16-bit sound, in English."""
        import numpy as np
        a = np.frombuffer(pcm, dtype=np.int16).astype(np.float32) / 32768.0
        segs, _ = self.model.transcribe(a, language="en", beam_size=1, condition_on_previous_text=False, temperature=0.0, initial_prompt=PROMPT)
        return " ".join(s.text.strip() for s in segs).strip()


# ---- listening
def play_file(path, audio):
    import wave
    time.sleep(float(os.environ.get("ZING_HELIOS_FEED_DELAY", "0")))     # tests only: time to send a command before the sound starts
    with wave.open(path, "rb") as w:
        data = w.readframes(w.getnframes())
    data += b"\0" * (RATE * 2 * 2)                  # two seconds of quiet at the end, so the last sentence is finished
    for i in range(0, len(data), BLOCK * 2):
        audio.put(data[i:i + BLOCK * 2])
        time.sleep(0.01)


def listen(mouth):
    import sounddevice as sd
    import vosk
    vosk.SetLogLevel(-1)
    model = vosk.Model(str(find("vosk-model-*")))
    free = vosk.KaldiRecognizer(model, RATE)
    wake = vosk.KaldiRecognizer(model, RATE, json.dumps(["helios", "hey helios", "[unk]"]))
    ears = voicelogic.Ears()
    audio = queue.Queue(maxsize=40)
    muted = threading.Event()
    whisper = Whisper()
    jobs = queue.Queue()
    utt = []                         # the sound of the sentence being spoken, for the second listener
    floor, voiced, quiet_run = [], 0, 0      # the room's loudness, and how long it has been quiet since speech
    QUIET_BLOCKS = 10                         # 10 x 125 ms: patient enough for someone who speaks slowly

    def second_opinion(pcm):
        """Whisper's reading of a sentence the quick listener ignored. It counts only if it starts with the name, or a conversation is open."""
        try:
            text = whisper.transcribe(pcm)
        except Exception as e:  # noqa: BLE001
            emit(type="error", text="The better hearing stumbled: " + str(e)[:120])
            return
        if DEBUG:
            emit(type="debug", whisper=text)
        now = time.monotonic()
        rest = voicelogic.strip_name_any(text)
        woke = rest != text.strip()
        if not (woke or ears.following(now) or ears.waiting_since is not None):
            return                                  # ordinary talk that mentioned nothing for Helios
        if woke:
            emit(type="wake")
        if not rest:                                # just the name: wait for the request
            ears.waiting_since = now
            mouth.cue("wake")
            return
        ears.waiting_since = None
        if ears.following(now):
            ears.follow_until = now + ears.follow_for
        action = "stop" if voicelogic.STOP.match(rest) else "command"
        if action == "stop":
            mouth.stop(); emit(type="stop")
        else:
            emit(type="heard", text=rest, engine="whisper")

    def reread():
        while True:
            job = jobs.get()
            pcm, said, name = job[:3]
            if len(job) > 3:
                second_opinion(pcm)
                continue
            text = said
            try:
                text = whisper.transcribe(pcm)
                if DEBUG:
                    emit(type="debug", whisper=text)
                text = voicelogic.strip_name_any(text) if name else text.strip()
                if not text:
                    text = said
            except Exception as e:  # noqa: BLE001
                emit(type="error", text="The better hearing stumbled, so the quick one was used: " + str(e)[:120])
                text = said
            emit(type="heard", text=text, engine="whisper")

    threading.Thread(target=reread, daemon=True).start()

    def commands():
        for line in sys.stdin:
            try:
                c = json.loads(line)
            except ValueError:
                continue
            if c.get("cmd") == "say":
                mouth.say(str(c.get("text", ""))[:4000])
            elif c.get("cmd") == "stop":
                mouth.stop()
            elif c.get("cmd") == "mute":
                muted.set() if c.get("on") else muted.clear()
            elif c.get("cmd") == "follow":       # the panel decides when a conversation starts (alarm ringing) or is over ("that's all")
                if c.get("on"):
                    ears.open_follow(time.monotonic(), c.get("seconds"))
                    emit(type="follow", on=True)
                else:
                    ears.close_follow()
                    emit(type="follow", on=False)
            elif c.get("cmd") == "quit":
                break
        os._exit(0)          # the panel closed: end completely, nothing keeps listening

    threading.Thread(target=commands, daemon=True).start()

    def callback(data, frames, t, status):
        try:
            audio.put_nowait(bytes(data))
        except queue.Full:
            pass

    caught = False
    last_level = 0.0
    was_speaking = False
    feed = os.environ.get("ZING_HELIOS_FEED")      # for tests only: a 16 kHz mono sound file stands in for the microphone
    try:
        if feed:
            threading.Thread(target=play_file, args=(feed, audio), daemon=True).start()
        else:
            stream = sd.RawInputStream(samplerate=RATE, blocksize=BLOCK, dtype="int16", channels=1, callback=callback, device=mic_device())
            stream.start()
    except Exception as e:  # noqa: BLE001
        emit(type="error", text="The microphone could not be opened: " + str(e)[:200], fatal=True)
        return 2
    emit(type="ready")
    while True:
        try:
            block = audio.get(timeout=0.5)
        except queue.Empty:
            if ears.expired(time.monotonic()):
                emit(type="idle")
                mouth.cue("end")
            continue
        if mouth.speaking.is_set() or muted.is_set():
            free.Reset(); wake.Reset(); caught = False; utt.clear(); voiced = 0; quiet_run = 0       # its own voice (or a muted mic) is never listened to
            was_speaking = was_speaking or mouth.speaking.is_set()
            continue
        utt.append(block)
        if len(utt) > 240:
            del utt[:len(utt) - 240]
        now = time.monotonic()
        if was_speaking:                                     # it just finished talking: the conversation stays open for a moment
            was_speaking = False
            ears.open_follow(now)
            emit(type="follow", on=True)
        if ears.follow_ended(now):
            emit(type="follow", on=False)
            mouth.cue("end")
        if now - last_level > 0.12:
            import array
            last_level = now
            emit(type="level", v=round(voicelogic.level(array.array("h", block)), 2), who="you")
        if ears.expired(now):
            emit(type="idle")
            mouth.cue("end")
        # The small word-list model answers fast: the orb lights up as soon as "Helios" is heard, before the sentence ends.
        if wake.AcceptWaveform(block):
            if "helios" in json.loads(wake.Result()).get("text", ""):
                caught = True
        elif not caught and "helios" in json.loads(wake.PartialResult()).get("partial", ""):
            caught = True                    # noted, but the orb only reacts once the main model agrees (below): the name-only model alone is too easily fooled
        # The speech model alone waits for a long silence before it ends a sentence, so a few short sentences ran together. Ending one after
        # about 0.8 seconds of quiet (quiet being measured against this room's own noise) keeps each thing you say separate.
        loud = voicelogic.rms(block)
        floor.append(loud)
        if len(floor) > 80:
            del floor[0]
        quiet_level = max(150.0, 2.5 * sorted(floor)[len(floor) // 5])
        if loud > quiet_level:
            voiced += 1; quiet_run = 0
        elif voiced:
            quiet_run += 1
        done = free.AcceptWaveform(block)
        forced = not done and voiced >= 3 and quiet_run >= QUIET_BLOCKS
        if done or forced:
            voiced = 0; quiet_run = 0
            if forced:
                if "helios" in json.loads(wake.FinalResult()).get("text", ""):
                    caught = True
                text = json.loads(free.FinalResult()).get("text", "")
            else:
                text = json.loads(free.Result()).get("text", "")
            pcm = b"".join(utt); utt.clear()
            named = bool(voicelogic.WAKE.match(text) or voicelogic.FUZZY.match(text)) or caught
            second = ears.following(time.monotonic()) or ears.waiting_since is not None
            action, said = ears.hear(text, "helios" if caught else "", time.monotonic())
            if action == "ignore" and whisper.ready() and (caught or second) and len(pcm) > 16000 and jobs.qsize() < 3:
                jobs.put((pcm, text, False, "probe"))    # the quick listener could not make it out, but the name was heard (or a conversation is open): Whisper spells better
            if DEBUG:
                emit(type="debug", quick=text, name_only_heard_helios=caught, action=action, seconds=round(len(pcm) / 32000, 1))
            caught = False
            if action == "wake":
                emit(type="wake")
                mouth.cue("wake")
            elif action == "command":
                emit(type="wake")
                if whisper.ready():
                    jobs.put((pcm, said, named))
                else:
                    emit(type="heard", text=said, engine="vosk")
            elif action == "stop":
                mouth.stop()
                emit(type="stop")


def main():
    if "--check" in sys.argv:       # used by setup: are the models and libraries all there?
        try:
            import numpy, sounddevice, vosk, faster_whisper  # noqa: F401
            from piper_tts import PiperVoice  # noqa: F401
            find("vosk-model-*"); find(VOICE)
            print(json.dumps({"ok": True}))
        except Exception as e:  # noqa: BLE001
            print(json.dumps({"ok": False, "why": str(e)[:300]}))
        return 0
    if "--say" in sys.argv:         # speak one line to a sound file, for trying a voice without the microphone
        import wave
        text, path = sys.argv[sys.argv.index("--say") + 1], sys.argv[sys.argv.index("--wav") + 1]
        mouth = Mouth()
        pcm = b"".join(mouth.shimmer(c.audio_int16_array).tobytes() for c in mouth.voice.synthesize(text))
        with wave.open(path, "wb") as w:
            w.setnchannels(1); w.setsampwidth(2); w.setframerate(mouth.voice.config.sample_rate); w.writeframes(pcm)
        print(json.dumps({"ok": True, "seconds": round(len(pcm) / 2 / mouth.voice.config.sample_rate, 1)}))
        return 0
    sys.stdout.reconfigure(encoding="utf-8")
    sys.stdin.reconfigure(encoding="utf-8", errors="replace")     # Windows would read the commands in its own code page, and Tamil would arrive garbled
    try:
        mouth = Mouth()
        return listen(mouth)
    except Exception as e:  # noqa: BLE001
        emit(type="error", text=str(e)[:300], fatal=True)
        return 1


if __name__ == "__main__":
    sys.exit(main())
