"""What Helios does with what it hears: only a sentence that starts with the wake word is ever acted on."""
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "extension" / "helios"))
import voicelogic as v


class Wake(unittest.TestCase):
    def test_wake_word_forms_the_speech_model_gives(self):
        for heard in ["helios what is on my board", "hey helios what is on my board", "hell he owes what is on my board",
                      "he lee us what is on my board", "okay helios, what is on my board"]:
            woke, cmd = v.split_wake(heard)
            self.assertTrue(woke, heard)
            self.assertEqual(cmd, "what is on my board", heard)

    def test_a_sentence_without_it_is_not_a_command(self):
        for heard in ["what is on my board", "the helios project is late", "hello there", ""]:
            self.assertFalse(v.split_wake(heard)[0], heard)

    def test_wake_word_alone_has_no_command(self):
        self.assertEqual(v.split_wake("Helios"), (True, ""))
        self.assertEqual(v.split_wake("hey helios."), (True, ""))


class EarsTest(unittest.TestCase):
    def test_talk_with_no_wake_word_is_dropped(self):
        e = v.Ears()
        self.assertEqual(e.hear("I was just saying what is on the tv", now=1), ("ignore", ""))
        self.assertEqual(e.hear("we should deploy on friday", now=2), ("ignore", ""))

    def test_wake_and_command_in_one_breath(self):
        self.assertEqual(v.Ears().hear("helios read my ideas", now=1), ("command", "read my ideas"))

    def test_wake_word_then_the_command_next(self):
        e = v.Ears()
        self.assertEqual(e.hear("helios", now=1), ("wake", ""))
        self.assertEqual(e.hear("what is open on the board", now=4), ("command", "what is open on the board"))
        self.assertEqual(e.hear("and then more talk", now=6), ("ignore", ""))   # back to waiting for the word

    def test_a_lone_wake_word_gives_up_after_a_few_seconds(self):
        e = v.Ears()
        e.hear("helios", now=1)
        self.assertTrue(e.expired(now=1 + v.AWAIT_SECONDS + 1))
        self.assertFalse(e.expired(now=30))
        self.assertEqual(e.hear("something said much later", now=40), ("ignore", ""))

    def test_late_command_after_the_wait_is_not_taken(self):
        e = v.Ears()
        e.hear("helios", now=1)
        self.assertEqual(e.hear("too late", now=1 + v.AWAIT_SECONDS + 2), ("ignore", ""))

    def test_the_small_model_catching_the_word_is_enough(self):
        e = v.Ears()
        self.assertEqual(e.hear("hello's what is on my board", grammar_text="helios", now=1), ("command", "what is on my board"))

    def test_stop_words_are_honoured(self):
        self.assertEqual(v.Ears().hear("helios stop", now=1), ("stop", ""))
        self.assertEqual(v.Ears().hear("helios, be quiet", now=1), ("stop", ""))
        e = v.Ears(); e.hear("helios", now=1)
        self.assertEqual(e.hear("never mind", now=2), ("stop", ""))


class Speech(unittest.TestCase):
    def test_sentences_start_with_the_first_one(self):
        self.assertEqual(v.sentences("All clear. Two tasks are open! Want them? Yes."), ["All clear.", "Two tasks are open!", "Want them?", "Yes."])
        self.assertEqual(v.sentences("Version 1.2.3 is out. Done."), ["Version 1.2.3 is out.", "Done."])

    def test_a_very_long_sentence_is_cut(self):
        long = ("word " * 200).strip() + "."
        parts = v.sentences(long, limit=100)
        self.assertTrue(all(len(p) <= 100 for p in parts) and len(parts) > 1)

    def test_code_links_and_marks_are_not_read_aloud(self):
        t = v.speakable("Try **this**:\n```py\nprint(1)\n```\nSee [docs](https://example.com/x) or https://example.com/y\n- first\n- `second`")
        self.assertNotIn("print", t)
        self.assertNotIn("http", t)
        self.assertNotIn("*", t)
        self.assertIn("docs", t)
        self.assertIn("a link", t)
        self.assertIn("second", t)

    def test_level_for_the_orb(self):
        self.assertEqual(v.level([]), 0.0)
        self.assertEqual(v.level([0] * 100), 0.0)
        self.assertEqual(v.level([20000] * 100), 1.0)
        self.assertTrue(0 < v.level([3000, -3000] * 50) < 1)


if __name__ == "__main__":
    unittest.main()


class Conversation(unittest.TestCase):
    """After Helios speaks, the next sentences need no wake word, until it goes quiet for a while."""

    def test_a_follow_up_needs_no_wake_word(self):
        e = v.Ears()
        e.open_follow(now=10)
        self.assertEqual(e.hear("and what about the quiz game", now=15), ("command", "and what about the quiz game"))
        self.assertEqual(e.hear("tell me more", now=15 + v.FOLLOW_SECONDS - 1), ("command", "tell me more"))   # each turn keeps it open

    def test_after_a_quiet_spell_the_name_is_needed_again(self):
        e = v.Ears()
        e.open_follow(now=10)
        self.assertEqual(e.hear("some other talk in the room", now=10 + v.FOLLOW_SECONDS + 1), ("ignore", ""))
        e.open_follow(now=100)
        self.assertTrue(e.follow_ended(now=100 + v.FOLLOW_SECONDS + 1))
        self.assertFalse(e.follow_ended(now=200))

    def test_closing_it_ends_it_at_once(self):
        e = v.Ears()
        e.open_follow(now=10)
        e.close_follow()
        self.assertEqual(e.hear("what is the time", now=11), ("ignore", ""))
        self.assertFalse(e.following(now=11))

    def test_a_longer_window_for_a_ringing_alarm(self):
        e = v.Ears()
        e.open_follow(now=0, seconds=120)
        self.assertEqual(e.hear("i'm up", now=100), ("command", "i'm up"))

    def test_the_wake_word_still_works_inside_a_conversation(self):
        e = v.Ears()
        e.open_follow(now=0)
        self.assertEqual(e.hear("helios stop", now=3), ("stop", ""))
        self.assertEqual(e.hear("helios what is next", now=4), ("command", "what is next"))



class SpokenText(unittest.TestCase):
    """What Piper is given to read. Symbols and file names that it would stumble over are turned into words."""

    def test_money_percent_and_ampersand(self):
        self.assertEqual(v.speakable("It costs $0.30 and saves 15% of time & money."), "It costs 0.30 dollars and saves 15 percent of time and money.")

    def test_abbreviations(self):
        self.assertEqual(v.speakable("Use tools, e.g. Python vs. Node, etc."), "Use tools, for example Python versus Node, et cetera")

    def test_snake_case_and_markdown(self):
        self.assertEqual(v.speakable("Call **make_item** then `run_tests`."), "Call make item then run tests.")

    def test_dashes_and_arrows_become_pauses_and_words(self):
        self.assertEqual(v.speakable("Fast \u2014 but risky -> be careful\u2026"), "Fast, but risky to be careful.")

    def test_paths_links_and_code_are_not_read_out(self):
        self.assertEqual(v.speakable("Open src/app/main.py now, see https://x.io/a?b=1"), "Open a file now, see a link")
        self.assertIn("code left out", v.speakable("Try ```print(1)``` ok"))

    def test_keys_and_emoji(self):
        self.assertEqual(v.speakable("Press Ctrl+Shift+X \U0001F680 to stop"), "Press control shift X to stop")

    def test_lists_and_empty(self):
        self.assertEqual(v.speakable("- one\n- two"), "one two")
        self.assertEqual(v.speakable(None), "")


class GarbledName(unittest.TestCase):
    def test_the_bigger_model_writes_the_name_in_other_ways(self):
        for heard, cmd in [("hell he has set a timer for five minutes", "set a timer for five minutes"), ("hell he knows what is on my board today", "what is on my board today"),
                           ("he loses wake me up at seven", "wake me up at seven")]:
            self.assertEqual(v.Ears().hear(heard, "helios", 1.0), ("command", cmd), heard)

    def test_without_the_name_only_model_agreeing_nothing_is_cut(self):
        self.assertEqual(v.Ears().hear("hell he has set a timer", "", 1.0), ("ignore", ""))
        # the name-only model alone is not enough: it can be fooled by ordinary talk
        self.assertEqual(v.Ears().hear("we should deploy the new login page on friday", "helios", 1.0), ("ignore", ""))
        self.assertEqual(v.Ears().hear("set a timer for five minutes", "helios", 1.0), ("ignore", ""))

    def test_loudness_of_a_block_of_sound(self):
        import array
        self.assertEqual(v.rms(b""), 0.0)
        self.assertEqual(v.rms(array.array("h", [0] * 100).tobytes()), 0.0)
        self.assertAlmostEqual(v.rms(array.array("h", [3000, -3000] * 50).tobytes()), 3000.0)

    def test_phrases_breathe_like_a_person(self):
        ph = v.phrases("Good morning. You have two things on your board today, and a timer finishing in five minutes. Shall I read them?")
        words = [p[0] for p in ph]
        self.assertEqual(words[0], "Good morning.")
        self.assertEqual(ph[0][1], 0.30)                              # a short opener gets a lighter beat
        self.assertTrue(any(p[0].endswith(",") for p in ph))          # the long sentence was cut at its comma
        comma = [p for p in ph if p[0].endswith(",")][0]
        self.assertLess(comma[1], 0.2)
        self.assertEqual(ph[-1][2], "question")
        self.assertGreater(ph[-1][1], 0.4)
        self.assertEqual(" ".join(words).replace(" ,", ","), "Good morning. You have two things on your board today, and a timer finishing in five minutes. Shall I read them?")

    def test_a_short_sentence_is_never_cut_and_nothing_is_lost(self):
        self.assertEqual(v.phrases("Done."), [("Done.", 0.30, "say")])
        long = "Right, so the first thing is the matchmaker queue, which drops anyone who has waited too long, but only if nobody can match them."
        ph = v.phrases(long)
        self.assertGreater(len(ph), 1)
        self.assertEqual(" ".join(p[0] for p in ph), long)
        self.assertTrue(all(len(p[0]) >= 14 for p in ph))
        self.assertEqual(v.phrases(""), [])

    def test_variety_stays_in_a_safe_range(self):
        import random
        rng = random.Random(1)
        seen = set()
        for _ in range(200):
            n, l = v.vary(rng, 0.5, 0.9)
            self.assertTrue(0.35 <= n <= 0.75, n)
            self.assertTrue(0.87 <= l <= 0.93, l)
            seen.add(n)
        self.assertGreater(len(seen), 20)


class Feeling(unittest.TestCase):
    def test_tags_split_the_text_and_are_never_spoken(self):
        got = v.moods("[excited] It worked! Nice. [concerned] But the test is red.")
        self.assertEqual(got, [("excited", "It worked! Nice."), ("concerned", "But the test is red.")])
        self.assertEqual(v.moods("Plain words."), [("neutral", "Plain words.")])
        self.assertEqual(v.moods("[WARM]Hi there."), [("warm", "Hi there.")])
        for _, words in v.moods("[amused] Ha, fair. [calm] Okay."):
            self.assertNotIn("[", words)

    def test_other_brackets_are_left_alone(self):
        self.assertEqual(v.moods("See [the docs] now."), [("neutral", "See [the docs] now.")])
        self.assertEqual(v.strip_moods("[warm] Hello  [calm] there."), "Hello there.")

    def test_every_mood_is_a_gentle_change_in_a_safe_range(self):
        for name, m in v.MOODS.items():
            self.assertTrue(0.9 <= m["pace"] <= 1.25, name)
            self.assertTrue(0.9 <= m["pitch"] <= 1.05, name)
            self.assertTrue(-0.15 <= m["noise"] <= 0.15, name)
            self.assertTrue(0.75 <= m["beat"] <= 1.8 and 0.85 <= m["gain"] <= 1.0, name)
        self.assertEqual(v.MOODS["neutral"]["pace"], 1.0)
        self.assertGreater(v.MOODS["excited"]["noise"], v.MOODS["calm"]["noise"])
        self.assertLess(v.MOODS["excited"]["pace"], v.MOODS["concerned"]["pace"])
