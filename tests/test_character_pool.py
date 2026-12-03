import importlib
import json
from pathlib import Path
import sys
import types
import unittest
from unittest.mock import patch


pkg = types.ModuleType("character_pool_tests")
pkg.__path__ = [str(Path(__file__).resolve().parents[1])]
with patch.dict(sys.modules, {pkg.__name__: pkg, "folder_paths": types.ModuleType("folder_paths")}):
    module = importlib.import_module(f"{pkg.__name__}.character_pool")


class CharacterPoolTests(unittest.TestCase):
    def setUp(self):
        self.node = module.CharacterPool()
        self.catalog = [
            {"id": "a", "trigger": "alice_witch, series", "tags": ["1girl", "blue_eyes", "^_^"]},
            {"id": "b", "trigger": "hero_name, series", "tags": ["1boy", "black hair"]},
            {"id": "c", "trigger": "robot", "tags": ["metal body"]},
            {"id": "d", "trigger": "outside", "tags": ["1girl"]},
        ]
        patcher = patch.object(module.artist_data, "load_animadex", return_value=self.catalog)
        self.load = patcher.start()
        self.addCleanup(patcher.stop)

    def test_draw_uses_saved_pool_seed_and_shared_output_options(self):
        saved_pool = json.dumps(["c", "a", "b"])
        kwargs = dict(seed=17, pool_ids=saved_pool, character_sex="Female+Male", character_count=2)
        trigger, = self.node.draw(**kwargs, output_mode="trigger")
        anima, = self.node.draw(**kwargs)
        sd, = self.node.draw(**kwargs, tag_form="SD")
        self.assertCountEqual(trigger.split(", "), ["series", "series", "alice witch", "hero name"])
        self.assertEqual(self.node.draw(**kwargs), (anima,))
        self.assertIn("blue eyes, ^_^", anima)
        self.assertIn("blue_eyes, ^_^", sd)
        self.assertIn("hero_name", sd)
        self.assertNotIn("metal body", anima)
        self.assertNotIn("outside", anima)
        self.load.assert_called_with("character")

    def test_gender_filter_respects_live_tags_even_in_trigger_mode(self):
        ids = json.dumps(["a", "b"])
        self.assertEqual(self.node.draw(0, ids, character_sex="Male", output_mode="trigger"), ("hero name, series",))
        self.catalog[0]["tags"] = ["1boy"]
        output, = self.node.draw(0, ids, character_sex="Male", output_mode="trigger", character_count=2)
        self.assertIn("alice witch", output)

    def test_empty_missing_and_duplicate_ids_cannot_fill_the_pool(self):
        for invalid in ("bad JSON", '{"a": true}', "[7]"):
            with self.subTest(invalid=invalid), self.assertRaisesRegex(ValueError, "Invalid Character Pool"):
                self.node.draw(0, invalid)
        with self.assertRaisesRegex(ValueError, "Character Pool is empty"):
            self.node.draw(0, "[]")
        with self.assertRaisesRegex(ValueError, "1 available"):
            self.node.draw(0, '["a","a","unknown","b"]', character_count=2)
        self.assertEqual(self.node.draw(0, '["unknown","a"]', output_mode="trigger"), ("alice witch, series",))
