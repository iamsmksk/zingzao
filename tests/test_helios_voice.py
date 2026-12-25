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


def speak_to_wav(text, path, voice=None):
    """Piper says the sentence, then it is turned into what a microphone would give: 16 kHz, mono."""
    code = (
        "import sys, wave, numpy as np\n"
        "sys.path.insert(0, %r)\n" % str(VOICE.parent) +
        "from piper_tts import PiperVoice\n"
        "v = PiperVoice.load(%r)\n" % str(voice or VOICE_FILE) +
        "a = np.concatenate([np.concatenate([c.audio_int16_array for c in v.synthesize(t)] + [np.zeros(12000, np.int16)]) for t in sys.argv[1].split('|')]).astype(np.float64)\n"
        "n = int(len(a) * 16000 / v.config.sample_rate)\n"
        "x = np.interp(np.linspace(0, len(a) - 1, n), np.arange(len(a)), a).astype(np.int16)\n"
        "x = np.concatenate([np.zeros(8000, np.int16), x])\n"
        "w = wave.open(sys.argv[2], 'wb'); w.setnchannels(1); w.setsampwidth(2); w.setframerate(16000); w.writeframes(x.tobytes()); w.close()\n"
    )
    subprocess.run([str(PY), "-W", "ignore", "-c", code, text, str(path)], check=True, timeout=120)


def listen_to(wav, seconds=12, stop_on_heard=True, extra_env=None, send=None, until=None):
    """Runs the listening program on a recording and returns what it reported (leaving out the loudness readings)."""
    import threading
    import time
    env = dict(os.environ, ZING_HELIOS_FEED=str(wav), ZING_HELIOS_HOME=str(HOME), **(extra_env or {}))
    p = subprocess.Popen([str(PY), "-I", "-W", "ignore", str(VOICE)], stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True, env=env)
    for line in (send or []):
        p.stdin.write(json.dumps(line) + "\n"); p.stdin.flush()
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


if __name__ == "__main__":
    unittest.main()
