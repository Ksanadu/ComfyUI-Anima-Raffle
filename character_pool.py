import json

from . import artist_data
from .raffle_character import (
    _character_sex,
    _tag_key,
    allowed_character_sexes,
    character_draw_widgets,
    character_tags,
    character_trigger,
    draw_characters,
    format_character_draw,
)


class CharacterPool:
    CATEGORY = "Anima Raffle"
    RETURN_TYPES = ("STRING",)
    RETURN_NAMES = ("output",)
    FUNCTION = "draw"

    @classmethod
    def INPUT_TYPES(cls):
        return {
            "required": {
                "seed": ("INT", {"default": 0, "min": 0, "max": 0xffffffffffffffff, "forceInput": True}),
                "pool_ids": ("ANIMA_CHARACTER_POOL", {"default": "[]"}),
                **character_draw_widgets(),
            },
        }

    @classmethod
    def IS_CHANGED(cls, **_):
        return artist_data.animadex_revision()

    def draw(self, seed, pool_ids, tag_form="Anima", character_sex="Female",
             output_mode="trigger+tags", character_count=1):
        allowed_sexes = allowed_character_sexes(character_sex, tag_form, output_mode, character_count)
        try:
            ids = json.loads(pool_ids)
        except (TypeError, ValueError) as error:
            raise ValueError("Invalid Character Pool. Open Character Pool and add your characters again.") from error
        if not isinstance(ids, list) or any(not isinstance(item_id, str) or not item_id for item_id in ids):
            raise ValueError("Invalid Character Pool. Open Character Pool and add your characters again.")
        if not ids:
            raise ValueError("Character Pool is empty. Open Character Pool and use Add Pool on a character.")

        by_id = {item.get("id"): item for item in artist_data.load_animadex("character")}
        candidates = []
        for item_id in dict.fromkeys(ids):
            character = by_id.get(item_id)
            if character is None:
                continue
            trigger = character_trigger(character)
            if not trigger:
                continue
            tags = character_tags(character, trigger)
            if _character_sex({_tag_key(tag) for tag in tags}) in allowed_sexes:
                candidates.append((character, tags))

        if len(candidates) < character_count:
            raise ValueError(
                f"Character Pool has {len(candidates)} available characters for {character_sex}, "
                f"but character_count is {character_count}. Add characters, change character_sex, or lower character_count."
            )

        selected = draw_characters(candidates, seed, character_count)
        return (format_character_draw(selected, tag_form, output_mode),)
