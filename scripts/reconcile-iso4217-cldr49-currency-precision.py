#!/usr/bin/env python3
"""Cross-check ISO 4217 minor-unit exponents against CLDR 49 display precision.

This creates a non-operational comparison report only. ISO List One remains the
source for the minor-unit exponent; CLDR differences are surfaced, never applied.
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from typing import Any


def fail(message: str) -> None:
    raise ValueError(message)


def read_json(path: Path) -> dict[str, Any]:
    value = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(value, dict):
        fail(f"{path}: manifest root must be an object")
    return value


def require_review_only(manifest: dict[str, Any], label: str) -> None:
    if manifest.get("manifest_status") != "candidate_review_only_not_operational":
        fail(f"{label}: input manifest is not review-only")
    activation = manifest.get("activation")
    if not isinstance(activation, dict) or any(
        activation.get(key) is not False
        for key in ("active", "release_created", "database_seeded", "commercial_currency_enablement")
    ):
        fail(f"{label}: input manifest contains missing or enabled activation flags")


def reconcile(iso: dict[str, Any], cldr: dict[str, Any]) -> dict[str, Any]:
    require_review_only(iso, "ISO 4217")
    require_review_only(cldr, "CLDR 49")

    iso_rows = iso.get("currency_definitions")
    cldr_rows = cldr.get("display_precision_entries")
    default_digits = cldr.get("default_display_digits")
    if not isinstance(iso_rows, list) or not isinstance(cldr_rows, list):
        fail("missing normalized ISO currency definitions or CLDR precision entries")
    if type(default_digits) is not int or not 0 <= default_digits <= 4:
        fail("CLDR default precision must be an integer in the 0..4 range")

    iso_by_code: dict[str, dict[str, Any]] = {}
    for row in iso_rows:
        if not isinstance(row, dict):
            fail("ISO currency definition must be an object")
        code = row.get("currency_code")
        if not isinstance(code, str) or len(code) != 3 or not code.isascii() or not code.isalpha() or code != code.upper():
            fail(f"malformed ISO currency code: {code!r}")
        if code in iso_by_code:
            fail(f"duplicate ISO currency definition: {code}")
        if row.get("eligible_for_commerce") is not False:
            fail(f"ISO definition {code} must remain ineligible for commerce")
        candidate = row.get("candidate_for_owner_review")
        if not isinstance(candidate, bool):
            fail(f"ISO candidate-review flag for {code} must be boolean")
        if candidate:
            iso_by_code[code] = row

    cldr_by_code: dict[str, int] = {}
    for row in cldr_rows:
        if not isinstance(row, dict):
            fail("CLDR precision entry must be an object")
        code = row.get("currency_code")
        digits = row.get("display_digits")
        if not isinstance(code, str) or len(code) != 3 or not code.isascii() or not code.isalpha() or code != code.upper():
            fail(f"malformed CLDR currency code: {code!r}")
        if type(digits) is not int or not 0 <= digits <= 4:
            fail(f"malformed CLDR precision for {code}")
        if code in cldr_by_code:
            fail(f"duplicate CLDR precision entry: {code}")
        cldr_by_code[code] = digits

    comparisons: list[dict[str, Any]] = []
    for code, row in sorted(iso_by_code.items()):
        iso_digits = row.get("display_digits")
        if type(iso_digits) is not int or not 0 <= iso_digits <= 4:
            fail(f"ISO precision for {code} is not a supported integer")
        explicit = code in cldr_by_code
        cldr_digits = cldr_by_code.get(code, default_digits)
        comparisons.append({
            "currency_code": code,
            "iso4217_minor_digits": iso_digits,
            "cldr49_display_digits": cldr_digits,
            "cldr_precision_source": "explicit_currency_override" if explicit else "CLDR_DEFAULT",
            "comparison": "match" if iso_digits == cldr_digits else "mismatch",
            "eligible_for_commerce": False,
        })

    iso_candidate_codes = set(iso_by_code)
    cldr_only_codes = sorted(set(cldr_by_code) - iso_candidate_codes)
    mismatches = [row for row in comparisons if row["comparison"] == "mismatch"]
    matches = len(comparisons) - len(mismatches)
    return {
        "manifest_schema_version": 1,
        "manifest_status": "review_required_mismatches" if mismatches else "cross_source_precision_match_review_only",
        "operational_effect": "none; ISO exponent remains authoritative; CLDR differences are not applied",
        "sources": {
            "iso4217_publication_date": iso.get("source", {}).get("publication_date"),
            "iso4217_sha256": iso.get("source", {}).get("artifact_sha256"),
            "cldr_version": cldr.get("cldr_version"),
            "cldr_sha256": cldr.get("source", {}).get("artifact_sha256"),
            "cldr_git_blob_sha1": cldr.get("source", {}).get("artifact_git_blob_sha1"),
        },
        "counts": {
            "iso_candidate_currency_count": len(iso_by_code),
            "iso_non_candidate_definition_count": len(iso_rows) - len(iso_by_code),
            "cldr_explicit_precision_code_count": len(cldr_by_code),
            "matching_iso_candidates": matches,
            "mismatching_iso_candidates": len(mismatches),
            "cldr_codes_outside_iso_candidate_set": len(cldr_only_codes),
        },
        "cldr_only_codes_not_admitted": cldr_only_codes,
        "comparisons": comparisons,
        "mismatches": mismatches,
        "activation": {
            "active": False,
            "release_created": False,
            "database_seeded": False,
            "commercial_currency_enablement": False,
        },
        "policy": {
            "minor_unit_authority": "ISO 4217 List One CcyMnrUnts",
            "cldr_role": "display-precision cross-check only; never overrides ISO 4217 minor-unit exponent",
            "commerce_eligibility": "separate owner-approved SWENETR policy; neither source grants eligibility",
        },
    }


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("iso_manifest", type=Path)
    parser.add_argument("cldr_manifest", type=Path)
    parser.add_argument("--output", type=Path)
    args = parser.parse_args()
    try:
        report = reconcile(read_json(args.iso_manifest), read_json(args.cldr_manifest))
    except (OSError, json.JSONDecodeError, ValueError) as exc:
        print(f"reconciliation failed: {exc}", file=sys.stderr)
        return 1
    if args.output:
        args.output.parent.mkdir(parents=True, exist_ok=True)
        args.output.write_text(json.dumps(report, ensure_ascii=False, sort_keys=True, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({
        "manifest_status": report["manifest_status"],
        **report["counts"],
        "mismatches": report["mismatches"],
        "operational_effect": report["operational_effect"],
        "output": str(args.output) if args.output else None,
    }, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
