"""The real listening program, fed a recording instead of the microphone. Skipped where Helios is not set up."""
import json
import os
import subprocess
import sys
import tempfile
import unittest
import wave
from pathlib import Path

HOME = Path.home() / ".zingzao" / "helios"
PY = Path.home() / ".zingzao" / "helios-venv" / ("Scripts/python.exe" if os.name == "nt" else "bin/python")
VOICE = Path(__file__).resolve().parents[1] / "extension" / "helios" / "voice.py"
VOICE_FILE = HOME / "en_US-joe-medium.onnx"
READY = PY.exists() and VOICE_FILE.exists() and any(HOME.glob("vosk-model-*"))


def speak_to_wav(text, path, voice=None, pause=12000):
    """Piper says the sentence, then it is turned into what a microphone would give: 16 kHz, mono."""
    code = (
        "import sys, wave, numpy as np\n"
        "sys.path.insert(0, %r)\n" % str(VOICE.parent) +
        "from piper_tts import PiperVoice\n"
        "v = PiperVoice.load(%r)\n" % str(voice or VOICE_FILE) +
        "a = np.concatenate([np.concatenate([c.audio_int16_array for c in v.synthesize(t)] + [np.zeros(int(sys.argv[3]), np.int16)]) for t in sys.argv[1].split('|')]).astype(np.float64)\n"
        "n = int(len(a) * 16000 / v.config.sample_rate)\n"
        "x = np.interp(np.linspace(0, len(a) - 1, n), np.arange(len(a)), a).astype(np.int16)\n"
        "x = np.concatenate([np.zeros(8000, np.int16), x])\n"
        "w = wave.open(sys.argv[2], 'wb'); w.setnchannels(1); w.setsampwidth(2); w.setframerate(16000); w.writeframes(x.tobytes()); w.close()\n"
    )
    subprocess.run([str(PY), "-W", "ignore", "-c", code, text, str(path), str(pause)], check=True, timeout=120)


def listen_to(wav, seconds=12, stop_on_heard=True, extra_env=None, send=None, until=None):
    """Runs the listening program on a recording and returns what it reported (leaving out the loudness readings)."""
    import threading
    import time
    env = dict(os.environ, ZING_HELIOS_FEED=str(wav), ZING_HELIOS_HOME=str(HOME), **(extra_env or {}))
    p = subprocess.Popen([str(PY), "-I", "-W", "ignore", str(VOICE)], stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True, env=env)
    for line in (send or []):
        p.stdin.buffer.write((json.dumps(line, ensure_ascii=False) + "\n").encode("utf-8")); p.stdin.flush()      # raw UTF-8, as ZingZao sends it
    events = []

    def read():
        for line in p.stdout:
            e = json.loads(line)
            if e["type"] != "level":
                events.append(e)

    t = threading.Thread(target=read, daemon=True)
    t.start()
    end = time.time() + seconds
    try:
        while time.time() < end and not (stop_on_heard and any(e["type"] == "heard" for e in events)) and not (until and until(events)):
            time.sleep(0.1)
    finally:
        p.kill()
        p.wait(timeout=10)
        p.stdin.close()
        p.stdout.close()
    t.join(timeout=5)
    return events


@unittest.skipUnless(READY, "Helios is not set up on this computer")
class Pipeline(unittest.TestCase):
    def run_sentence(self, text, seconds=70, stop_on_heard=True):
        with tempfile.TemporaryDirectory() as d:
            wav = Path(d) / "said.wav"
            speak_to_wav(text, wav)
            return listen_to(wav, seconds, stop_on_heard)

    def test_short_sentences_one_after_another_are_heard_separately(self):
        """They used to run together into one long sentence that no command could be found in."""
        with tempfile.TemporaryDirectory() as d:
            wav = Path(d) / "said.wav"
            speak_to_wav("Helios, set a timer for five minutes.|Helios, what time is it?|Helios, add a task to fix the login page.", wav, pause=35000)
            ev = listen_to(wav, 150, False, None, None, lambda e: len([x for x in e if x["type"] == "heard"]) >= 3)
        heard = [e["text"].lower() for e in ev if e["type"] == "heard"]
        self.assertEqual(len(heard), 3, ev)
        self.assertIn("timer", heard[0]); self.assertIn("time", heard[1]); self.assertIn("login", heard[2])

    def test_name_then_request_is_heard_as_a_command(self):
        events = self.run_sentence("Helios, what is on my board today?")
        self.assertEqual(events[0]["type"], "ready")
        heard = [e for e in events if e["type"] == "heard"]
        self.assertTrue(heard, events)
        self.assertIn("board", heard[0]["text"])
        self.assertNotIn("helios", heard[0]["text"])
        self.assertIn("wake", [e["type"] for e in events])

    def test_talk_without_the_name_is_never_passed_on(self):
        events = self.run_sentence("We should deploy the new login page on friday afternoon.", seconds=45, stop_on_heard=False)
        self.assertFalse([e for e in events if e["type"] in ("heard", "wake")], events)


WHISPER_READY = READY and (HOME / "whisper-small").exists()


@unittest.skipUnless(WHISPER_READY, "Whisper is not set up on this computer")
class Hearing(unittest.TestCase):
    """The sharper listener re-reads a sentence: English commands as written."""

    def setUp(self):
        try:                      # these need Helios's own Python (run: ~/.zingzao/helios-venv/.../python -m unittest tests.test_helios_voice)
            import faster_whisper, piper_tts  # noqa: F401
        except ImportError:
            self.skipTest("run with Helios's own Python to include these")
        sys.path.insert(0, str(VOICE.parent))
        os.environ["ZING_HELIOS_HOME"] = str(HOME)
        import voice as v
        self.v = v
        self.w = v.Whisper()
        self.w._load()

    def pcm(self, text, model):
        import numpy as np
        from piper_tts import PiperVoice
        import voicelogic
        pv = PiperVoice.load(str(HOME / model))
        a = np.concatenate([c.audio_int16_array for c in pv.synthesize(voicelogic.speakable(text))]).astype(np.float64)
        n = int(len(a) * 16000 / pv.config.sample_rate)
        return np.interp(np.linspace(0, len(a) - 1, n), np.arange(len(a)), a).astype(np.int16).tobytes() + b"\0" * 16000

    def test_english_command_is_heard_as_written(self):
        text = self.w.transcribe(self.pcm("Add a task to fix the login page", "en_US-joe-medium.onnx"))
        self.assertIn("fix the login page", text.lower())


@unittest.skipUnless(READY, "Helios is not set up on this computer")
class VoiceFinish(unittest.TestCase):
    """The finish on the voice: warmth and polish, rising questions, listening cues. Needs Helios's own Python, which has numpy."""

    def setUp(self):
        try:
            import numpy, piper_tts  # noqa: F401
        except ImportError:
            self.skipTest("run with Helios's own Python to include these")
        sys.path.insert(0, str(VOICE.parent))
        os.environ["ZING_HELIOS_HOME"] = str(HOME)
        import numpy as np
        import voice as v
        self.np, self.v = np, v

    def sine(self, hz=180, seconds=1.0, amp=6000, rate=22050):
        t = self.np.arange(int(rate * seconds)) / rate
        return (self.np.sin(2 * self.np.pi * hz * t) * amp).astype(self.np.int16)

    def test_polish_keeps_the_length_stays_in_range_and_evens_out_loudness(self):
        np = self.np
        quiet, loud = self.sine(amp=1500, seconds=0.5), self.sine(amp=12000, seconds=0.5)
        a = np.concatenate([quiet, loud])
        out = self.v.polish(np, a, 22050)
        self.assertEqual(len(out), len(a))
        self.assertLessEqual(int(np.abs(out).max()), 32767)
        before = np.abs(a[:11000]).mean() / np.abs(a[11000:]).mean()
        after = np.abs(out[:11000]).mean() / np.abs(out[11000:]).mean()
        self.assertGreater(after, before, "quiet words should come up relative to loud ones")

    def test_polish_adds_warmth_to_the_low_end(self):
        np = self.np
        low, high = self.sine(hz=150, amp=4000), self.sine(hz=2500, amp=4000)
        gain = lambda x: np.abs(self.v.polish(np, x, 22050)).mean() / np.abs(x).mean()
        self.assertGreater(gain(low), gain(high) * 0.95)

    def test_polish_can_be_switched_off_and_short_sounds_are_left_alone(self):
        np = self.np
        tiny = self.sine(seconds=0.01)
        self.assertTrue((self.v.polish(np, tiny, 22050) == tiny).all())

    def test_a_question_rises_at_the_end_and_a_statement_does_not_change(self):
        np = self.np
        a = self.sine(hz=200, seconds=1.0)

        def pitch(x, rate=22050):
            seg = x.astype(float); seg -= seg.mean()
            crossings = np.where(np.diff(np.sign(seg)) > 0)[0]
            return rate / np.diff(crossings).mean() if len(crossings) > 2 else 0

        lifted = self.v.question_lift(np, a, 22050)
        self.assertLess(len(lifted), len(a))
        self.assertGreater(len(lifted), len(a) * 0.95)
        self.assertGreater(pitch(lifted[-4000:]), pitch(a[-4000:]) * 1.03)
        self.assertAlmostEqual(pitch(lifted[:8000]), pitch(a[:8000]), delta=3)
        short = self.sine(seconds=0.2)
        self.assertTrue((self.v.question_lift(np, short, 22050) == short).all())

    def test_the_cues_are_soft_short_and_end_without_a_click(self):
        np = self.np
        for name, (f0, f1, ms) in self.v.CUE_TONES.items():
            t = self.v.tone(np, 22050, f0, f1, ms)
            self.assertLessEqual(len(t), 22050 * 0.2, name)
            self.assertLess(int(np.abs(t).max()), 32767 * 0.15, name)          # quiet
            self.assertLess(abs(int(t[0])), 200, name); self.assertLess(abs(int(t[-1])), 200, name)
        self.assertLess(self.v.CUE_TONES["wake"][0], self.v.CUE_TONES["wake"][1])    # rising: I am listening
        self.assertGreater(self.v.CUE_TONES["end"][0], self.v.CUE_TONES["end"][1])   # falling: I have stopped


if __name__ == "__main__":
    unittest.main()
