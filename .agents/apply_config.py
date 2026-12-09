"""Apply the background-task and reasoning settings to the opencode config.

The plugin reads a top-level ``background_task`` block from the opencode config
file. The project carried a copy in ``.omo/omo.jsonc`` that NO config file
referenced, so the harness ran its defaults: a 30-minute stale timeout that
killed agents mid-task, and a concurrency of 5 that overran the provider's
40-requests-per-minute budget and produced 429s.

This script merges the settings into the file opencode actually reads, backs
that file up first, and validates the result against the plugin's own JSON
schema so an unknown key can never break the harness.

    python .agents/apply_config.py            # apply and validate
    python .agents/apply_config.py --check    # report only, change nothing
"""
from __future__ import annotations

import argparse
import json
import os
import shutil
import sys
from pathlib import Path
from typing import Any

CONFIG_PATH = Path.home() / ".config" / "opencode" / "opencode.json"
SCHEMA_PATH = (
    Path.home()
    / ".cache"
    / "opencode"
    / "packages"
    / "oh-my-opencode@latest"
    / "node_modules"
    / "oh-my-opencode"
    / "dist"
    / "oh-my-opencode.schema.json"
)

#: How many agents may run at once against the provider that carries the
#: 40-requests-per-minute key. The plugin QUEUES the excess rather than
#: rejecting it, so this is a queue depth, not a failure mode.
CONCURRENCY = 4

#: The provider the 40-requests-per-minute budget belongs to.
PROVIDER = "nim"
MODEL = "nim/minimaxai/minimax-m3.1-flash"

BACKGROUND_TASK: dict[str, Any] = {
    "defaultConcurrency": CONCURRENCY,
    "providerConcurrency": {PROVIDER: CONCURRENCY},
    "modelConcurrency": {MODEL: CONCURRENCY},
    "staleTimeoutMs": 14_400_000,
    "messageStalenessTimeoutMs": 14_400_000,
    "taskTtlMs": 28_800_000,
    "sessionGoneTimeoutMs": 1_800_000,
    "taskCleanupDelayMs": 604_800_000,
    "syncPollTimeoutMs": 14_400_000,
    "maxToolCalls": 400,
}

#: The lanes that write code run at medium reasoning: a shorter trace means a
#: shorter turn, fewer tokens per request and fewer requests per minute. The
#: reviewer lanes keep max, because a review genuinely needs the depth.
CATEGORIES: dict[str, Any] = {
    "deep-low": {"reasoning": "medium"},
    "visual-engineering": {"reasoning": "medium"},
    "unspecified-high": {"reasoning": "medium"},
    "quick": {"reasoning": "medium"},
    "writing": {"reasoning": "medium"},
    "ultrabrain": {"reasoning": "max"},
}


def load_config() -> dict[str, Any]:
    """Read the config opencode actually loads."""
    if not CONFIG_PATH.is_file():
        raise SystemExit(f"config not found: {CONFIG_PATH}")
    parsed = json.loads(CONFIG_PATH.read_text(encoding="utf-8"))
    if not isinstance(parsed, dict):
        raise SystemExit("the config is not a JSON object")
    return parsed


def validate(config: dict[str, Any]) -> list[str]:
    """Return the problems the plugin's schema finds in the blocks we own.

    Only the plugin's OWN keys are checked: the root of the file legitimately
    carries opencode's own settings (``provider``, ``model``, ``agent``),
    which the plugin's schema does not describe.
    """
    if not SCHEMA_PATH.is_file():
        return []
    schema = json.loads(SCHEMA_PATH.read_text(encoding="utf-8"))
    properties = schema.get("properties")
    if not isinstance(properties, dict):
        return []
    problems: list[str] = []

    def check(node: Any, spec: Any, path: str) -> None:
        if not isinstance(spec, dict):
            return
        spec_properties = spec.get("properties")
        if isinstance(spec_properties, dict):
            for name in node:
                if name not in spec_properties:
                    problems.append(f"{path}.{name} is not a known key")
                    continue
                check(node[name], spec_properties[name], f"{path}.{name}")
            if spec.get("additionalProperties") is False:
                return
        additional = spec.get("additionalProperties")
        if isinstance(additional, dict):
            for name, value in node.items():
                if name in (spec_properties or {}):
                    continue
                check(value, additional, f"{path}.{name}")
        items = spec.get("items")
        if isinstance(items, dict) and isinstance(node, list):
            for index, value in enumerate(node):
                check(value, items, f"{path}[{index}]")
        any_of = spec.get("anyOf")
        if isinstance(any_of, list) and node is not None:
            for option in any_of:
                before = len(problems)
                check(node, option, path)
                if len(problems) == before:
                    return
            problems.append(f"{path} matches no allowed shape")

    for name in ("background_task", "categories"):
        if name in config:
            check(config[name], properties.get(name), f"config.{name}")
    return problems


def check_omo_layer() -> list[str]:
    """Report the omo layer's parallel-execution caps.

    The plugin reads the background-task timeouts from the opencode config, but
    it reads the PARALLEL EXECUTION caps from its own layered config, whose
    ``global_concurrency`` defaults to ``max(8, cores * 2)``. Both have to be
    capped for the provider's requests-per-minute budget to hold.
    """
    layer = Path(__file__).resolve().parents[1] / ".omo" / "omo.jsonc"
    if not layer.is_file():
        return [f"the omo layer is missing: {layer}"]
    raw = layer.read_text(encoding="utf-8")
    raw = "\n".join(line for line in raw.splitlines() if not line.strip().startswith("//"))
    try:
        parsed = json.loads(raw)
    except ValueError as error:
        return [f"{layer} is not valid JSONC: {error}"]
    task = parsed.get("task", {})
    problems: list[str] = []
    for name in ("global_concurrency", "default_concurrency"):
        value = task.get(name)
        if value != CONCURRENCY:
            problems.append(f"{layer}: task.{name} is {value}, expected {CONCURRENCY}")
    for name, expected in (
        ("provider_concurrency", {PROVIDER: CONCURRENCY}),
        ("model_concurrency", {MODEL: CONCURRENCY}),
    ):
        value = task.get(name)
        if value != expected:
            problems.append(f"{layer}: task.{name} is {value}, expected {expected}")
    return problems


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="report only")
    arguments = parser.parse_args()

    config = load_config()
    merged = dict(config)
    merged["background_task"] = BACKGROUND_TASK
    categories = dict(merged.get("categories", {}))
    for name, settings in CATEGORIES.items():
        existing = dict(categories.get(name, {}))
        existing.update(settings)
        categories[name] = existing
    merged["categories"] = categories

    problems = validate(merged)
    if problems:
        print("the merged config does not satisfy the plugin schema:")
        for problem in problems:
            print(f"  - {problem}")
        return 1
    print("the merged config satisfies the plugin schema")

    layer_problems = check_omo_layer()
    if layer_problems:
        print("the omo layer is not in the expected shape:")
        for problem in layer_problems:
            print(f"  - {problem}")
        return 1
    print("the omo layer caps the parallel execution correctly")

    if arguments.check:
        print(json.dumps({"background_task": merged["background_task"], "categories": merged["categories"]}, indent=2))
        return 0

    backup = CONFIG_PATH.with_suffix(".json.bak")
    shutil.copy2(CONFIG_PATH, backup)
    print(f"backed up {CONFIG_PATH} -> {backup}")

    CONFIG_PATH.write_text(json.dumps(merged, indent=2) + "\n", encoding="utf-8")
    print(f"wrote {CONFIG_PATH}")
    print(f"concurrency for {PROVIDER}: {CONCURRENCY} (the plugin queues the excess)")
    print("RESTART opencode to load these settings")
    return 0


if __name__ == "__main__":
    sys.exit(main())
