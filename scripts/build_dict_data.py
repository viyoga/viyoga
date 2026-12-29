#!/usr/bin/env python3
"""Build static dictionary shards for /dictionary/ from dt's WordNet 2026 data.

Data source: english-wordnet-2026-json.tar.zst shipped by
https://codeberg.org/zacoons/dt (Open English WordNet 2026, https://en-word.net,
CC BY 4.0).

The dt CLI streams the archive and resolves each word's senses from the
entries-*.json and synset JSON files. A browser can't stream a 45 MB zstd tar
on demand, so this script pre-resolves the exact same entry -> sense ->
synset lookup into small per-prefix JSON shards.

Each shard is a JSON object keyed by the original headword:
    {"handy": {"p": "ˈhæn.di", "m": [
        {"p": "adjective", "d": [
            ["easy to reach", ["ready to hand"], "found a handy spot for the can opener"],
            ["useful and convenient", []]
        ]}
    ]}}

- `p` (top level): first pronunciation, when dt's data has one.
- `m`: meanings in dt's POS order (noun, verb, adjective, adverb), capped at
  3 senses per POS to match the dictionary UI's MAX_DEFS_PER_POS.
- `d`: [definition, synonyms (self excluded), example (optional)].
"""

from __future__ import annotations

import argparse
import collections
import glob
import json
import os
import re
import shutil
import subprocess
import tempfile
from pathlib import Path

POS_ORDER = {"n": 0, "v": 1, "a": 2, "s": 2, "r": 3}
POS_LABEL = {"n": "noun", "v": "verb", "a": "adjective", "s": "adjective", "r": "adverb"}
MAX_DEFS_PER_POS = 3
SOURCE_LABEL = "WordNet 2026"
# Rendered into templates/dictionary.html at build time so the page paints its
# first entry without waiting for JS or a shard fetch (walldiff demo parity).
SHOWCASE_WORD = "susurrus"


def shard_key(word: str) -> str | None:
    """Bucket by first two characters, matching entry_file_for's alphabet rule."""
    low = word.lower()
    if not low:
        return None
    first = low[0]
    if first.isascii() and first.isdigit():
        base = "0"
    elif first.isascii() and "a" <= first <= "z":
        base = first
    else:
        return None
    second = low[1] if len(low) > 1 else ""
    if second.isascii() and "a" <= second <= "z":
        return base + second
    return base


def find_yaml_dir(path: Path) -> Path:
    if (path / "entries-a.json").exists():
        return path
    for candidate in path.rglob("entries-a.json"):
        return candidate.parent
    raise SystemExit(f"could not find entries-a.json under {path}")


def extract_archive(archive: Path, dest: Path) -> Path:
    try:
        from compression import zstd  # Python 3.14+
    except ImportError:
        zstd = None
    if zstd is not None:
        try:
            import tarfile

            with zstd.open(archive, "rb") as raw, tarfile.open(fileobj=raw, mode="r|") as tar:
                tar.extractall(dest, filter="data")
            return dest
        except (OSError, AttributeError):
            pass
    tar_bin = shutil.which("tar")
    if not tar_bin:
        raise SystemExit("need Python 3.14+ compression.zstd or a tar binary")
    subprocess.run([tar_bin, "--zstd", "-xf", str(archive), "-C", str(dest)], check=True)
    return dest


def load_dataset(source: Path) -> tuple[dict, dict]:
    tmp = None
    try:
        if source.is_dir():
            yaml_dir = find_yaml_dir(source)
        else:
            tmp = tempfile.mkdtemp(prefix="dt-wordnet-")
            yaml_dir = find_yaml_dir(extract_archive(source, Path(tmp)))

        entries: dict = {}
        for name in sorted(os.listdir(yaml_dir)):
            if name.startswith("entries-") and name.endswith(".json"):
                with open(os.path.join(yaml_dir, name), encoding="utf-8") as fh:
                    entries.update(json.load(fh))

        synsets: dict = {}
        for name in sorted(os.listdir(yaml_dir)):
            if not name.endswith(".json") or name.startswith("entries-") or name == "frames.json":
                continue
            with open(os.path.join(yaml_dir, name), encoding="utf-8") as fh:
                synsets.update(json.load(fh))
        return entries, synsets
    finally:
        if tmp:
            shutil.rmtree(tmp, ignore_errors=True)


def first_pronunciation(pos_map: dict) -> str:
    for pos_entry in pos_map.values():
        if not isinstance(pos_entry, dict):
            continue
        for item in pos_entry.get("pronunciation") or []:
            if isinstance(item, dict) and isinstance(item.get("value"), str) and item["value"].strip():
                return item["value"].strip()
    return ""


def example_text(raw) -> str:
    if isinstance(raw, str):
        return raw
    if isinstance(raw, dict):
        text = raw.get("text")
        if not isinstance(text, str):
            return ""
        source = raw.get("source")
        if isinstance(source, str) and source:
            return f"{text} - {source}"
        return text
    return ""


def build_entry(word: str, pos_map: dict, synsets: dict) -> dict | None:
    # dt's stable sort: POS order first, original entry order within a POS.
    senses = []
    order = 0
    for pos, pos_entry in pos_map.items():
        if not isinstance(pos_entry, dict):
            continue
        for sense in pos_entry.get("sense") or []:
            senses.append((pos, order, sense))
            order += 1
    senses.sort(key=lambda item: (POS_ORDER.get(item[0][:1], 4), item[1]))

    meanings: dict[str, list] = {}
    for pos, _, sense in senses:
        label = POS_LABEL.get(pos[:1])
        synset = synsets.get(sense.get("synset"))
        if not label or not synset:
            continue
        definitions = synset.get("definition") or []
        if not definitions:
            continue
        definition = " ".join(str(d) for d in definitions).strip()
        if not definition:
            continue

        definition_list = meanings.setdefault(label, [])
        if len(definition_list) >= MAX_DEFS_PER_POS:
            continue

        synonyms = []
        seen = set()
        for member in synset.get("members") or []:
            if not isinstance(member, str) or member.lower() == word.lower():
                continue
            key = member.lower()
            if key not in seen:
                seen.add(key)
                synonyms.append(member)

        record = [definition, synonyms]
        examples = synset.get("example") or []
        for raw_example in examples:
            text = example_text(raw_example).strip()
            if text:
                record.append(text)
                break
        definition_list.append(record)

    if not meanings:
        return None
    out = {"m": [{"p": label, "d": defs} for label, defs in meanings.items()]}
    pronunciation = first_pronunciation(pos_map)
    if pronunciation:
        out = {"p": pronunciation, **out}
    return out


def client_entry(word: str, raw: dict) -> dict:
    """Mirror dt-dict.js parseEntry so the pre-rendered seed matches JS output."""
    meanings = []
    for raw_meaning in raw.get("m") or []:
        definitions = []
        synonyms = []
        seen: set[str] = set()
        for row in raw_meaning.get("d") or []:
            if not row or not row[0]:
                continue
            row_syns = row[1] if len(row) > 1 and isinstance(row[1], list) else []
            item = {"definition": row[0], "synonyms": row_syns, "antonyms": []}
            if len(row) > 2 and row[2]:
                item["example"] = row[2]
            definitions.append(item)
            for syn in row_syns:
                syn = str(syn).strip()
                key = syn.lower()
                if syn and key != word.lower() and key not in seen:
                    seen.add(key)
                    synonyms.append(syn)
        if not definitions:
            continue
        meanings.append(
            {
                "partOfSpeech": raw_meaning.get("p") or "",
                "definitions": definitions,
                "synonyms": synonyms,
                "antonyms": [],
            }
        )
    pronunciation = raw.get("p") or ""
    return {
        "word": word,
        "phonetic": f"/{pronunciation}/" if pronunciation else "",
        "audioUrl": "",
        "source": SOURCE_LABEL,
        "meanings": meanings,
    }


def is_suggestion_word(word: str) -> bool:
    word = word.lower()
    return 2 <= len(word) <= 30 and re.fullmatch(r"[a-z][a-z'-]*", word) is not None


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument(
        "source",
        type=Path,
        help="english-wordnet-2026-json.tar.zst or an extracted directory containing entries-a.json",
    )
    parser.add_argument("--out", type=Path, default=Path("static/data/dict"))
    args = parser.parse_args()

    entries, synsets = load_dataset(args.source)
    if not entries or not synsets:
        raise SystemExit("loaded empty WordNet dataset")

    shards: dict[str, dict] = collections.defaultdict(dict)
    suggestions: set[str] = set()

    for word, pos_map in entries.items():
        key = shard_key(word)
        if key is None or not isinstance(pos_map, dict):
            continue
        built = build_entry(word, pos_map, synsets)
        if built is not None:
            shards[key][word] = built
        if " " not in word and is_suggestion_word(word):
            suggestions.add(word.lower())

    if args.out.exists():
        shutil.rmtree(args.out)
    args.out.mkdir(parents=True)

    raw_total = 0
    for key, words in sorted(shards.items()):
        payload = json.dumps(words, ensure_ascii=False, separators=(",", ":"))
        raw_total += len(payload.encode("utf-8"))
        (args.out / f"{key}.json").write_text(payload, encoding="utf-8")

    suggestion_payload = json.dumps(sorted(suggestions), separators=(",", ":"))
    (args.out / "suggest.json").write_text(suggestion_payload, encoding="utf-8")

    seed_key = shard_key(SHOWCASE_WORD)
    seed_raw = shards.get(seed_key, {}).get(SHOWCASE_WORD) if seed_key else None
    if seed_raw is not None:
        seed = {"word": SHOWCASE_WORD, "entry": client_entry(SHOWCASE_WORD, seed_raw)}
        (args.out / "seed.json").write_text(
            json.dumps(seed, ensure_ascii=False, separators=(",", ":")), encoding="utf-8"
        )

    word_count = sum(len(words) for words in shards.values())
    print(
        f"Wrote {word_count} entries across {len(shards)} shards "
        f"({raw_total / 1048576:.2f} MB) + {len(suggestions)} suggestion words to {args.out}"
    )


if __name__ == "__main__":
    main()
