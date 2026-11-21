#!/usr/bin/env python3
"""Validate the pinned CLDR 49 currency precision artifact without activating it."""
from __future__ import annotations

import argparse
import hashlib
import json
import re
import sys
from pathlib import Path
from typing import Any

EXPECTED_CLDR_VERSION = "49"
EXPECTED_UNICODE_VERSION = "16.0.0"
EXPECTED_TAG = "49.0.0"
EXPECTED_COMMIT = "a4b67247b446fd51b475991017a2481911210c60"
EXPECTED_BLOB_SHA1 = "3f66e0733c578ddea370fdcd2829263f31b40dfc"
EXPECTED_SHA256 = "c187138fb1a91508056924caa7e11a63d4d579c2f34176949afa817f7ed63715"
EXPECTED_BYTE_LENGTH = 71167
MAX_ARTIFACT_BYTES = 1024 * 1024
CODE = re.compile(r"^[A-Z]{3}$")


def fail(message: str) -> None:
    raise ValueError(message)


def reject_duplicate_keys(pairs: list[tuple[str, Any]]) -> dict[str, Any]:
    result: dict[str, Any] = {}
    for key, value in pairs:
        if key in result:
            fail(f"duplicate JSON object key: {key}")
        result[key] = value
    return result


def validate_document(document: Any) -> dict[str, Any]:
    if not isinstance(document, dict):
        fail("root must be a JSON object")
    supplemental = document.get("supplemental")
    if not isinstance(supplemental, dict):
        fail("missing supplemental object")
    version = supplemental.get("version")
    if not isinstance(version, dict):
        fail("missing CLDR version object")
    if version.get("_cldrVersion") != EXPECTED_CLDR_VERSION:
        fail("CLDR version does not match pinned release 49")
    if version.get("_unicodeVersion") != EXPECTED_UNICODE_VERSION:
        fail("Unicode version does not match CLDR 49 metadata")

    currency_data = supplemental.get("currencyData")
    if not isinstance(currency_data, dict):
        fail("missing currencyData object")
    fractions = currency_data.get("fractions")
    if not isinstance(fractions, dict) or not fractions:
        fail("currencyData.fractions must be a non-empty object")
    if "DEFAULT" not in fractions:
        fail("currencyData.fractions is missing DEFAULT precision")
    if not isinstance(fractions["DEFAULT"], dict) or fractions["DEFAULT"].get("_digits") != "2":
        fail("CLDR 49 DEFAULT minor-unit digits must be the source value 2")

    entries: list[dict[str, Any]] = []
    for code, metadata in sorted(fractions.items()):
        if code != "DEFAULT" and not CODE.fullmatch(code):
            fail(f"invalid ISO-style currency code key: {code!r}")
        if not isinstance(metadata, dict):
            fail(f"fraction metadata for {code} must be an object")
        digits = metadata.get("_digits")
        rounding = metadata.get("_rounding")
        if not isinstance(digits, str) or not digits.isdigit():
            fail(f"missing or malformed _digits for {code}")
        if int(digits) < 0 or int(digits) > 4:
            fail(f"_digits for {code} is outside SWENETR's 0..4 storage contract")
        if not isinstance(rounding, str) or not rounding.isdigit() or int(rounding) > 100:
            fail(f"missing or malformed _rounding for {code}")
        if "_cashDigits" in metadata:
            cash_digits = metadata["_cashDigits"]
            if not isinstance(cash_digits, str) or not cash_digits.isdigit() or not 0 <= int(cash_digits) <= 4:
                fail(f"malformed _cashDigits for {code}")
        if "_cashRounding" in metadata:
            cash_rounding = metadata["_cashRounding"]
            if not isinstance(cash_rounding, str) or not cash_rounding.isdigit() or int(cash_rounding) > 100:
                fail(f"malformed _cashRounding for {code}")
        if code != "DEFAULT":
            entries.append({"currency_code": code, "display_digits": int(digits)})

    if not isinstance(currency_data.get("region"), dict):
        fail("currencyData.region must remain present in the pinned source artifact")

    return {
        "cldr_version": EXPECTED_CLDR_VERSION,
        "unicode_version": EXPECTED_UNICODE_VERSION,
        "default_display_digits": int(fractions["DEFAULT"]["_digits"]),
        "fraction_entry_count": len(entries),
        "display_precision_entries": entries,
    }


def git_blob_sha1(raw: bytes) -> str:
    header = f"blob {len(raw)}\0".encode("ascii")
    return hashlib.sha1(header + raw).hexdigest()


def validate_artifact(
    path: Path,
    expected_sha256: str,
    expected_bytes: int,
    expected_blob_sha1: str = EXPECTED_BLOB_SHA1,
) -> dict[str, Any]:
    raw = path.read_bytes()
    if not raw or len(raw) > MAX_ARTIFACT_BYTES:
        fail(f"artifact size must be between 1 and {MAX_ARTIFACT_BYTES} bytes")
    if len(raw) != expected_bytes:
        fail("artifact byte length does not match the pinned CLDR 49 artifact")
    digest = hashlib.sha256(raw).hexdigest()
    if digest != expected_sha256.lower():
        fail("artifact SHA-256 does not match the pinned CLDR 49 artifact")
    blob_sha1 = git_blob_sha1(raw)
    if blob_sha1 != expected_blob_sha1.lower():
        fail("artifact Git blob SHA-1 does not match the pinned upstream CLDR 49 blob")
    try:
        document = json.loads(raw.decode("utf-8"), object_pairs_hook=reject_duplicate_keys)
    except (UnicodeDecodeError, json.JSONDecodeError) as exc:
        fail(f"invalid UTF-8 JSON artifact: {exc}")
    normalized = validate_document(document)
    return {
        "manifest_schema_version": 1,
        "manifest_status": "candidate_review_only_not_operational",
        "source": {
            "source_project": "Unicode CLDR",
            "source_release_tag": EXPECTED_TAG,
            "source_commit": EXPECTED_COMMIT,
            "source_path": "cldr-json/cldr-core/supplemental/currencyData.json",
            "artifact_path": path.as_posix(),
            "artifact_sha256": digest,
            "artifact_git_blob_sha1": blob_sha1,
            "artifact_byte_length": len(raw),
            "license_spdx": "Unicode-3.0",
            "license_path": "data/reference/cldr-49/LICENSE",
        },
        **normalized,
        "field_scope": "currencyData.fractions._digits only as CLDR display digits; ISO 4217 CcyMnrUnts remains authoritative for stored minor-unit exponents",
        "activation": {
            "active": False,
            "release_created": False,
            "database_seeded": False,
            "commercial_currency_enablement": False,
        },
    }


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("json_file", type=Path)
    parser.add_argument("--expected-sha256", default=EXPECTED_SHA256)
    parser.add_argument("--expected-bytes", type=int, default=EXPECTED_BYTE_LENGTH)
    parser.add_argument("--expected-blob-sha1", default=EXPECTED_BLOB_SHA1)
    parser.add_argument("--manifest-output", type=Path)
    args = parser.parse_args()
    try:
        manifest = validate_artifact(
            args.json_file,
            args.expected_sha256,
            args.expected_bytes,
            args.expected_blob_sha1,
        )
    except (OSError, ValueError) as exc:
        print(f"validation failed: {exc}", file=sys.stderr)
        return 1
    if args.manifest_output:
        args.manifest_output.parent.mkdir(parents=True, exist_ok=True)
        args.manifest_output.write_text(
            json.dumps(manifest, ensure_ascii=False, sort_keys=True, indent=2) + "\n",
            encoding="utf-8",
        )
    print(json.dumps({
        "artifact": str(args.json_file),
        "sha256": manifest["source"]["artifact_sha256"],
        "git_blob_sha1": manifest["source"]["artifact_git_blob_sha1"],
        "byte_length": manifest["source"]["artifact_byte_length"],
        "cldr_version": manifest["cldr_version"],
        "fraction_entry_count": manifest["fraction_entry_count"],
        "default_display_digits": manifest["default_display_digits"],
        "manifest_status": manifest["manifest_status"],
        "operational_effect": "none; candidate manifest only",
        "manifest_output": str(args.manifest_output) if args.manifest_output else None,
    }, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
