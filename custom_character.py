from contextlib import contextmanager
import json
import os
from pathlib import Path
import re
import tempfile
from uuid import uuid4

if os.name == "nt":
    import msvcrt
else:
    import fcntl


ID_PREFIX = "pool-custom-"
_DATA_PATH = Path(__file__).resolve().parent / "data" / "custom_character.json"


def revision():
    try:
        return _DATA_PATH.stat().st_mtime_ns
    except FileNotFoundError:
        return None


def _split_tags(text):
    return [part.strip() for part in re.split(r"[,，\r\n]+", text) if part.strip()]


def load():
    try:
        rows = json.loads(_DATA_PATH.read_text(encoding="utf-8-sig"))
    except FileNotFoundError:
        return []
    except ValueError as error:
        raise OSError("custom_character.json contains invalid JSON.") from error
    if not isinstance(rows, list):
        raise OSError("custom_character.json must contain a JSON array of characters.")

    characters = {}
    for row in rows:
        if not isinstance(row, dict):
            raise OSError("custom_character.json contains an invalid character.")
        item_id, trigger, tags = row.get("id"), row.get("trigger"), row.get("tags")
        if isinstance(tags, str):
            tags = _split_tags(tags)
        if (
            not isinstance(item_id, str) or not item_id.startswith(ID_PREFIX) or item_id in characters
            or not isinstance(trigger, str) or not _split_tags(trigger)
            or not isinstance(tags, list) or not all(isinstance(tag, str) for tag in tags)
        ):
            raise OSError("custom_character.json contains an invalid or duplicate character.")
        characters[item_id] = {**row, "tags": tags}
    return list(characters.values())


@contextmanager
def _write_lock():
    _DATA_PATH.parent.mkdir(parents=True, exist_ok=True)
    with _DATA_PATH.with_suffix(".json.lock").open("a+b") as lock:
        lock.seek(0)
        if os.name == "nt":
            msvcrt.locking(lock.fileno(), msvcrt.LK_LOCK, 1)
        else:
            fcntl.flock(lock.fileno(), fcntl.LOCK_EX)
        yield


def _save(characters):
    fd, filename = tempfile.mkstemp(dir=_DATA_PATH.parent, prefix=".custom_character-", suffix=".tmp")
    pending = Path(filename)
    try:
        with os.fdopen(fd, "w", encoding="utf-8", newline="\n") as stream:
            json.dump(characters, stream, ensure_ascii=False, indent=2)
            stream.write("\n")
            stream.flush()
            os.fsync(stream.fileno())
        pending.replace(_DATA_PATH)
    finally:
        pending.unlink(missing_ok=True)


def add(trigger, tags):
    if not isinstance(trigger, str) or not isinstance(tags, str):
        raise ValueError("Trigger and tags must be text.")
    tag_list = _split_tags(tags)
    if not tag_list:
        raise ValueError("Enter at least one tag.")
    trigger_tags = _split_tags(trigger)
    character = {
        "id": ID_PREFIX + uuid4().hex,
        "trigger": ", ".join(trigger_tags) if trigger_tags else tag_list.pop(0),
        "tags": tag_list,
    }
    with _write_lock():
        characters = load()
        characters.append(character)
        _save(characters)
    return character
