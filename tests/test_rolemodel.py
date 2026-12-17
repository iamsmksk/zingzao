import os
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "extension", "swarm"))
import rolemodel as rm


class RoleModel(unittest.TestCase):
    def test_which_job_an_agent_does(self):
        self.assertEqual(rm.role_of("planner"), "planning")
        self.assertEqual(rm.role_of("brainstorm-simple"), "planning")
        self.assertEqual(rm.role_of("brainstorm:my-own"), "planning")
        self.assertEqual(rm.role_of("builder"), "building")
        self.assertEqual(rm.role_of("bugfixer"), "building")
        self.assertEqual(rm.role_of("tester"), "testing")
        self.assertEqual(rm.role_of("reviewer"), "reviewing")
        self.assertEqual(rm.role_of("reviewer:security"), "reviewing")
        for other in ("helper", "looker", "step:3", "someone-else", ""):
            self.assertIsNone(rm.role_of(other), other)

    def test_default_is_no_choice(self):
        self.assertIsNone(rm.pick("builder", None, {}))
        self.assertEqual(rm.pick("builder", None, {"ZING_SWARM_MODEL": "sonnet"}), "sonnet")

    def test_role_choice_beats_the_one_model_setting(self):
        env = {"ZING_SWARM_MODEL": "sonnet", "ZING_SWARM_ROLE_MODELS": '{"planning": "opus", "testing": "haiku"}'}
        self.assertEqual(rm.pick("planner", None, env), "opus")
        self.assertEqual(rm.pick("brainstorm-risk", None, env), "opus")
        self.assertEqual(rm.pick("tester", None, env), "haiku")
        self.assertEqual(rm.pick("builder", None, env), "sonnet")
        self.assertEqual(rm.pick("helper", None, env), "sonnet")

    def test_a_what_if_for_that_agent_beats_everything(self):
        env = {"ZING_SWARM_ROLE_MODELS": '{"building": "haiku"}'}
        self.assertEqual(rm.pick("builder", {"agent": "builder", "model": "opus"}, env), "opus")
        self.assertEqual(rm.pick("tester", {"agent": "builder", "model": "opus"}, env), None)

    def test_rubbish_is_ignored_never_passed_to_claude(self):
        for bad in ('{"building": "gpt-9; rm -rf"}', '{"unknown": "opus"}', "not json", "[1]", '{"building": 3}', '{"building": "--model"}'):
            self.assertIsNone(rm.pick("builder", None, {"ZING_SWARM_ROLE_MODELS": bad}), bad)
        self.assertIsNone(rm.pick("builder", None, {"ZING_SWARM_MODEL": "x y"}))
        self.assertEqual(rm.pick("builder", None, {"ZING_SWARM_ROLE_MODELS": '{"building": "Sonnet"}'}), "sonnet")


    def test_a_models_pinned_to_the_task_beats_the_jobs_and_the_one_setting_but_not_a_what_if(self):
        env = {"ZING_SWARM_MODEL": "sonnet", "ZING_SWARM_ROLE_MODELS": '{"building": "haiku", "planning": "haiku"}'}
        self.assertEqual(rm.pick("builder", None, env, "opus"), "opus")
        self.assertEqual(rm.pick("planner", None, env, "opus"), "opus")
        self.assertEqual(rm.pick("helper", None, env, "opus"), "opus")
        self.assertEqual(rm.pick("builder", {"agent": "builder", "model": "haiku"}, env, "opus"), "haiku")
        self.assertEqual(rm.pick("builder", None, env, "nonsense"), "haiku")
        self.assertEqual(rm.pick("builder", None, env, ""), "haiku")


if __name__ == "__main__":
    unittest.main()
