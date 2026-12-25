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
SHIMMER = float(os.environ.get("ZING_HELIOS_SHIMMER", "0.10"))   # 0 turns the faint hologram ring off
VOICE = os.environ.get("ZING_HELIOS_VOICE", "en_US-joe-medium.onnx")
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


# ---- speaking
class Mouth:
    def __init__(self):
        import numpy as np
        from piper_tts import PiperVoice
        self.np = np
        self.voice = PiperVoice.load(str(find(VOICE)))
        self.todo = queue.Queue()
        self.cancel = threading.Event()
        self.speaking = threading.Event()
        threading.Thread(target=self._run, daemon=True).start()

    def say(self, text):
        self.cancel.clear()
        self.todo.put(voicelogic.speakable(text))

    def stop(self):
        self.cancel.set()
        while not self.todo.empty():
            try:
                self.todo.get_nowait()
            except queue.Empty:
                break

    def shimmer(self, a):
        """A very faint short echo, which is what gives the voice a hologram edge. Off when SHIMMER is 0."""
        if SHIMMER <= 0 or len(a) < 400:
            return a
        d = int(self.voice.config.sample_rate * 0.012)
        out = a.astype(self.np.float32)
        out[d:] += SHIMMER * a[:-d].astype(self.np.float32)
        return self.np.clip(out, -32000, 32000).astype(self.np.int16)

    def _run(self):
        import sounddevice as sd
        np = self.np
        stream = None
        while True:
            text = self.todo.get()
            if text is None:
                return
            try:
                self.speaking.set()
                emit(type="speaking", on=True)
                for sentence in voicelogic.sentences(text):
                    if self.cancel.is_set():
                        break
                    for chunk in self.voice.synthesize(sentence):
                        if self.cancel.is_set():
                            break
                        a = self.shimmer(chunk.audio_int16_array)
                        if stream is None or stream.samplerate != chunk.sample_rate:
                            if stream is not None:
                                stream.close()
                            stream = sd.OutputStream(samplerate=chunk.sample_rate, channels=1, dtype="int16")
                            stream.start()
                        step = int(chunk.sample_rate * 0.05)
                        for i in range(0, len(a), step):
                            if self.cancel.is_set():
                                break
                            part = a[i:i + step]
                            emit(type="level", v=round(voicelogic.level(part), 2), who="helios")
                            stream.write(part.reshape(-1, 1))
            except Exception as e:  # noqa: BLE001
                emit(type="error", text="Could not speak: " + str(e)[:200])
            finally:
                time.sleep(0.35)        # let the room go quiet so Helios does not hear its own last word
                self.speaking.clear()
                emit(type="speaking", on=False)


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
            continue
        if mouth.speaking.is_set() or muted.is_set():
            free.Reset(); wake.Reset(); caught = False       # its own voice (or a muted mic) is never listened to
            was_speaking = was_speaking or mouth.speaking.is_set()
            continue
        now = time.monotonic()
        if was_speaking:                                     # it just finished talking: the conversation stays open for a moment
            was_speaking = False
            ears.open_follow(now)
            emit(type="follow", on=True)
        if ears.follow_ended(now):
            emit(type="follow", on=False)
        if now - last_level > 0.12:
            import array
            last_level = now
            emit(type="level", v=round(voicelogic.level(array.array("h", block)), 2), who="you")
        if ears.expired(now):
            emit(type="idle")
        # The small word-list model answers fast: the orb lights up as soon as "Helios" is heard, before the sentence ends.
        if wake.AcceptWaveform(block):
            if "helios" in json.loads(wake.Result()).get("text", ""):
                caught = True
        elif not caught and "helios" in json.loads(wake.PartialResult()).get("partial", ""):
            caught = True                    # noted, but the orb only reacts once the main model agrees (below): the name-only model alone is too easily fooled
        if free.AcceptWaveform(block):
            text = json.loads(free.Result()).get("text", "")
            action, said = ears.hear(text, "helios" if caught else "", time.monotonic())
            caught = False
            if action == "wake":
                emit(type="wake")
            elif action == "command":
                emit(type="wake")
                emit(type="heard", text=said)
            elif action == "stop":
                mouth.stop()
                emit(type="stop")


def main():
    if "--check" in sys.argv:       # used by setup: are the models and libraries all there?
        try:
            import numpy, sounddevice, vosk  # noqa: F401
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
    try:
        mouth = Mouth()
        return listen(mouth)
    except Exception as e:  # noqa: BLE001
        emit(type="error", text=str(e)[:300], fatal=True)
        return 1


if __name__ == "__main__":
    sys.exit(main())
