from concurrent.futures import ThreadPoolExecutor
import importlib
import json
import os
from pathlib import Path
import sys
import tempfile
import types
import unittest
from unittest.mock import patch

from aiohttp import web
from aiohttp.test_utils import TestClient, TestServer


pkg = types.ModuleType("character_pool_tests")
pkg.__path__ = [str(Path(__file__).resolve().parents[1])]
preview_stub = types.ModuleType(f"{pkg.__name__}.preview_history")
preview_stub.PreviewHistory = object()
with patch.dict(sys.modules, {
    pkg.__name__: pkg,
    "folder_paths": types.ModuleType("folder_paths"),
    preview_stub.__name__: preview_stub,
}):
    module = importlib.import_module(f"{pkg.__name__}.character_pool")
    routes = importlib.import_module(f"{pkg.__name__}.routes_core")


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


class CustomCharacterFixture:
    def setUp(self):
        workspace = tempfile.TemporaryDirectory()
        self.addCleanup(workspace.cleanup)
        self.root = Path(workspace.name)
        self.data_path = self.root / "data" / "custom_character.json"
        self.registry = module.custom_character
        patcher = patch.object(self.registry, "_DATA_PATH", self.data_path)
        patcher.start()
        self.addCleanup(patcher.stop)

    def pool_ids(self, *characters):
        return json.dumps([character["id"] for character in characters])


class CustomCharacterPoolTests(CustomCharacterFixture, unittest.TestCase):
    def test_custom_and_catalog_characters_draw_from_ids_in_the_same_pool(self):
        custom = self.registry.add("", "new_heroine，1girl\nred_hair, ^_^")
        saved = json.loads(self.data_path.read_text(encoding="utf-8"))
        self.assertEqual(saved, [custom])
        self.assertEqual(custom["trigger"], "new_heroine")
        self.assertEqual(custom["tags"], ["1girl", "red_hair", "^_^"])
        catalog = {"id": "a", "trigger": "original_heroine", "tags": ["1girl", "blue_eyes"]}
        node = module.CharacterPool()
        with patch.object(module.artist_data, "load_animadex", return_value=[catalog]):
            mixed = node.draw(7, self.pool_ids(custom, catalog), output_mode="trigger", character_count=2)[0]
            self.assertCountEqual(mixed.split(", "), ["new heroine", "original heroine"])
        with patch.object(module.artist_data, "load_animadex") as load_catalog:
            self.assertEqual(node.draw(7, self.pool_ids(custom)), ("new heroine, 1girl, red hair, ^_^",))
            self.assertEqual(
                node.draw(7, self.pool_ids(custom), tag_form="SD"), ("new_heroine, 1girl, red_hair, ^_^",),
            )
            load_catalog.assert_not_called()

    def test_file_edit_changes_filter_and_output_for_the_same_saved_id(self):
        custom = self.registry.add("new hero", "1girl, red hair")
        node = module.CharacterPool()
        ids = self.pool_ids(custom)
        before_revision = node.IS_CHANGED()
        self.assertEqual(node.draw(5, ids), ("new hero, 1girl, red hair",))
        custom["tags"] = ["1boy", "short hair"]
        self.data_path.write_text(json.dumps([custom]), encoding="utf-8")
        mtime = before_revision[1] + 1_000_000_000
        os.utime(self.data_path, ns=(mtime, mtime))
        self.assertNotEqual(node.IS_CHANGED(), before_revision)
        self.assertEqual(node.draw(5, ids, character_sex="Male"), ("new hero, 1boy, short hair",))
        with self.assertRaisesRegex(ValueError, "0 available"):
            node.draw(5, ids)

    def test_concurrent_saves_preserve_each_character(self):
        triggers = [f"custom character {index}" for index in range(5)]
        with ThreadPoolExecutor(max_workers=3) as pool:
            created = list(pool.map(lambda trigger: self.registry.add(trigger, "1girl"), triggers))
        self.assertCountEqual(self.registry.load(), created)
        self.assertEqual(len({character["id"] for character in created}), len(triggers))

    def test_bad_existing_json_is_kept_on_save_failure(self):
        self.data_path.parent.mkdir()
        self.data_path.write_text("incomplete", encoding="utf-8")
        with self.assertRaisesRegex(OSError, "invalid JSON"):
            self.registry.add("new hero", "1boy")
        self.assertEqual(self.data_path.read_text(encoding="utf-8"), "incomplete")


class CustomCharacterRouteTests(CustomCharacterFixture, unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        app = web.Application()
        server = types.SimpleNamespace(instance=types.SimpleNamespace(app=app, routes=web.RouteTableDef()))
        with patch.object(routes, "__file__", str(self.root / "routes_core.py")):
            routes.register_core_routes(server, routes.require_local_token)
        app.add_routes(server.instance.routes)
        self.client = TestClient(TestServer(app))
        await self.client.start_server()
        self.addAsyncCleanup(self.client.close)

    async def test_pool_registry_routes_require_local_token_and_persist_valid_tags(self):
        route = "/anima/custom_characters"
        response = await self.client.post(route, json={"tags": "new mage, 1girl"})
        self.assertEqual(response.status, 403)
        self.assertFalse(self.data_path.exists())

        token_response = await self.client.get("/anima/local_token")
        token = (await token_response.json())["localToken"]
        headers = {"x-anima-local-token": token}
        empty = await self.client.post(route, json={"tags": ",\n"}, headers=headers)
        self.assertEqual(empty.status, 400)
        self.assertFalse(self.data_path.exists())
        added = await self.client.post(route, json={"tags": "new mage, 1girl"}, headers=headers)
        self.assertEqual(added.status, 201)
        character = await added.json()
        listed = await self.client.get(route)
        self.assertEqual(listed.headers["Cache-Control"], "no-store")
        self.assertEqual(await listed.json(), [character])
        self.assertEqual(self.registry.load(), [character])
