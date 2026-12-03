import random

from . import artist_data
from .raffle import Raffle, format_anima_tag


CHARACTER_SEX_OPTIONS = ("Female", "Male", "Others", "Female+Male", "Female+Others", "Female+Male+Others")


def _tag_key(tag):
    return tag.replace("\\(", "(").replace("\\)", ")").casefold()


def _character_sex(tags):
    female = "1girl" in tags
    male = "1boy" in tags
    if female and not male:
        return "female"
    if male and not female:
        return "male"
    return "others"


def character_draw_widgets():
    return {
        "tag_form": (["Anima", "SD"], {"default": "Anima"}),
        "character_sex": (list(CHARACTER_SEX_OPTIONS), {"default": "Female"}),
        "output_mode": (["trigger+tags", "trigger"], {
            "default": "trigger+tags",
            "tooltip": "Output the complete trigger + tags or only the trigger. Filtering always uses the complete tags.",
        }),
        "character_count": ("INT", {
            "default": 1, "min": 1, "max": 0x7fffffff,
            "tooltip": "Number of distinct characters to draw after filtering. Must not exceed the final draw pool size.",
        }),
    }


def allowed_character_sexes(character_sex, tag_form, output_mode, character_count):
    sex = character_sex.strip().lower()
    if sex not in (option.lower() for option in CHARACTER_SEX_OPTIONS):
        raise ValueError(f"Unknown Character Sex: {character_sex}")
    if tag_form not in ("Anima", "SD"):
        raise ValueError(f"Unknown tag form: {tag_form}")
    if output_mode not in ("trigger+tags", "trigger"):
        raise ValueError(f"Unknown character output mode: {output_mode}")
    if type(character_count) is not int or character_count < 1:
        raise ValueError("character_count must be a positive integer.")
    return set(sex.split("+"))


def character_trigger(character):
    return character.get("trigger") or character.get("tag") or ""


def character_tags(character, trigger):
    descriptions = character.get("tags") or []
    if isinstance(descriptions, str):
        descriptions = [descriptions]
    return Raffle.normalize_tags(", ".join([trigger, *descriptions]))


def draw_characters(candidates, seed, count):
    rng = random.Random(seed)
    # Keep the existing seeded result for single-character draws.
    return [rng.choice(candidates)] if count == 1 else rng.sample(candidates, count)


def format_character_draw(selected, tag_form, output_mode):
    tags = []
    for character, full_tags in selected:
        if output_mode == "trigger":
            tags.extend(Raffle.normalize_tags(character_trigger(character)))
        else:
            tags.extend(full_tags)
    if tag_form == "Anima":
        tags = [format_anima_tag(tag) for tag in tags]
    return ", ".join(tags)


class RaffleCharacter(Raffle):
    @classmethod
    def INPUT_TYPES(cls):
        draw_widgets = character_draw_widgets()
        count_widget = draw_widgets.pop("character_count")
        return {
            "required": {
                "seed": ("INT", {"default": 0, "min": 0, "max": 0xffffffffffffffff}),
                "taglists_must_include": ("STRING", {
                    "multiline": True,
                    "default": "",
                    "tooltip": "Only draw characters containing ALL these tags in trigger + tags. Use commas or newlines, e.g. touhou, blue eyes. Spaces and underscores both work.",
                }),
                "filter_out_tags": ("STRING", {
                    "multiline": True,
                    "default": "",
                    "tooltip": "Exclude characters containing ANY of these tags. This filters the character pool, not the selected character's output tags.",
                }),
                **draw_widgets,
                "top_n": ("INT", {
                    "default": 0, "min": 0, "max": 0x7fffffff,
                    "tooltip": "After sex and tag filtering, randomly draw from the top N characters by popularity (work count). 0 uses all matching characters.",
                }),
                "character_count": count_widget,
            },
            "optional": {
                "taglist_coexist_include": ("STRING", {
                    "multiline": True,
                    "default": "",
                    "tooltip": "Match at least one of these tags. For example, blue hair, red hair allows either hair color. Leave blank to skip this filter.",
                }),
            },
        }

    OUTPUT_TOOLTIPS = (
        "The selected characters' trigger + tags or trigger only, joined with commas in the chosen tag format",
        "The same selected text; exclusions filter characters before drawing",
        "Data source, matching pool size, seed, filters, count and selected characters",
    )

    def process_tags(self, taglists_must_include="", filter_out_tags="", seed=0,
                     tag_form="Anima", character_sex="Female", output_mode="trigger+tags", top_n=0,
                     character_count=1, taglist_coexist_include=""):
        allowed_sexes = allowed_character_sexes(character_sex, tag_form, output_mode, character_count)
        if type(top_n) is not int or top_n < 0:
            raise ValueError("top_n must be a non-negative integer; 0 uses all matching characters.")

        required = {_tag_key(tag) for tag in self.normalize_tags(taglists_must_include)}
        any_of = {_tag_key(tag) for tag in self.normalize_tags(taglist_coexist_include)}
        excluded = {_tag_key(tag) for tag in self.normalize_tags(filter_out_tags)}
        characters = artist_data.load_animadex("character")
        candidates = []
        for character in characters:
            trigger = character_trigger(character)
            if not trigger:
                continue
            tags = character_tags(character, trigger)
            keys = {_tag_key(tag) for tag in tags}
            if _character_sex(keys) not in allowed_sexes:
                continue
            if not required.issubset(keys) or not excluded.isdisjoint(keys):
                continue
            if any_of and any_of.isdisjoint(keys):
                continue
            candidates.append((character, tags))

        if not candidates:
            raise ValueError(
                f"No matching {character_sex} characters. Relax the tag filters or change Character Sex; "
                "if the character index is empty, update it from Anima Style Explorer's Characters tab."
            )

        matching_count = len(candidates)
        if top_n:
            candidates = sorted(candidates, key=lambda entry: artist_data._safe_int(entry[0].get("works", 0)),
                                reverse=True)[:top_n]
        if character_count > len(candidates):
            raise ValueError(
                f"Draw pool size is {len(candidates)} after sex/tag filtering and top_n; "
                f"cannot draw {character_count} distinct characters. Reduce character_count or relax the filters/top_n."
            )
        selected = draw_characters(candidates, seed, character_count)
        output = format_character_draw(selected, tag_form, output_mode)
        selection_debug = "\n".join(f"Selected character: {character_trigger(character)}" for character, _ in selected)
        debug = (
            "Source: Anima Style Explorer / Animadex characters\n"
            f"Character index size: {len(characters)}\n"
            f"Matching character pool size: {matching_count}\n"
            f"Top N: {top_n} (0 = all)\n"
            f"Draw pool size: {len(candidates)}\n"
            f"Character Sex: {character_sex}\n"
            f"Output mode: {output_mode}\n"
            f"Seed: {seed}\n"
            f"Character count: {character_count}\n"
            f"{selection_debug}\n"
            f"Must include: {taglists_must_include or '(none)'}\n"
            f"Match any: {taglist_coexist_include or '(none)'}\n"
            f"Exclude: {filter_out_tags or '(none)'}"
        )
        return output, output, debug


NODE_CLASS_MAPPINGS = {"RaffleCharacter": RaffleCharacter}
NODE_DISPLAY_NAME_MAPPINGS = {"RaffleCharacter": "Raffle Character"}
