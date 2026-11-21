#!/usr/bin/env python3
"""Validate a pinned ISO 4217 List One XML artifact without importing it.

This is an offline evidence/inspection utility only. It does not create a
registry release, seed a database, or decide which currencies SWENETR enables.
"""
from __future__ import annotations

import argparse
from datetime import date
import hashlib
import json
import re
import sys
import xml.etree.ElementTree as ET
from collections import defaultdict
from pathlib import Path

MAX_ARTIFACT_BYTES = 5 * 1024 * 1024
CURRENCY_CODE = re.compile(r"^[A-Z]{3}$")
NUMERIC_CODE = re.compile(r"^[0-9]{3}$")
EXCLUDED_NON_CURRENCY_CODES = {"XAU", "XPD", "XPT", "XAG", "XTS", "XXX"}


def fail(message: str) -> None:
    raise SystemExit(f"validation failed: {message}")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("xml_file", type=Path)
    parser.add_argument("--expected-sha256")
    parser.add_argument("--expected-publication-date")
    parser.add_argument("--manifest-output", type=Path)
    args = parser.parse_args()

    raw = args.xml_file.read_bytes()
    if not raw or len(raw) > MAX_ARTIFACT_BYTES:
        fail(f"artifact size must be between 1 and {MAX_ARTIFACT_BYTES} bytes")
    digest = hashlib.sha256(raw).hexdigest()
    if args.expected_sha256 and digest != args.expected_sha256.lower():
        fail("SHA-256 does not match the expected artifact digest")
    if b"<!DOCTYPE" in raw.upper() or b"<!ENTITY" in raw.upper():
        fail("DTD/entity declarations are not accepted in source artifacts")

    try:
        root = ET.fromstring(raw)
    except ET.ParseError as exc:
        fail(f"XML parse error: {exc}")

    if root.tag != "ISO_4217":
        fail(f"unexpected root element: {root.tag!r}")
    publication_date = root.attrib.get("Pblshd")
    if not publication_date or not re.fullmatch(r"\d{4}-\d{2}-\d{2}", publication_date):
        fail("missing or malformed ISO_4217 publication date")
    try:
        date.fromisoformat(publication_date)
    except ValueError:
        fail("publication date is not a valid calendar date")
    if args.expected_publication_date and publication_date != args.expected_publication_date:
        fail("publication date does not match the expected value")

    tables = [child for child in root if child.tag == "CcyTbl"]
    if len(tables) != 1:
        fail("expected exactly one CcyTbl element")
    table = tables[0]
    if any(child.tag != "CcyNtry" for child in table):
        fail("unexpected element inside CcyTbl")

    rows = []
    definitions: dict[str, set[tuple[str, str, str, bool]]] = defaultdict(set)
    numeric_to_codes: dict[str, set[str]] = defaultdict(set)
    candidate_codes: set[str] = set()
    excluded_counts: dict[str, int] = defaultdict(int)

    for index, entry in enumerate(table, start=1):
        fields: dict[str, str] = {}
        allowed_fields = {"CtryNm", "CcyNm", "Ccy", "CcyNbr", "CcyMnrUnts"}
        for child in entry:
            if child.tag not in allowed_fields:
                fail(f"row {index} contains unexpected field {child.tag}")
            if child.tag in fields:
                fail(f"row {index} repeats field {child.tag}")
            fields[child.tag] = (child.text or "").strip()

        country = fields.get("CtryNm", "")
        currency_name_element = entry.find("CcyNm")
        currency_name = fields.get("CcyNm", "")
        code = fields.get("Ccy", "")
        numeric = fields.get("CcyNbr", "")
        minor_units = fields.get("CcyMnrUnts", "")
        if currency_name_element is not None and set(currency_name_element.attrib) - {"IsFund"}:
            fail(f"row {index} contains an unexpected CcyNm attribute")
        is_fund = currency_name_element is not None and currency_name_element.attrib.get("IsFund") == "true"
        if currency_name_element is not None and currency_name_element.attrib.get("IsFund") not in (None, "true"):
            fail(f"row {index} has an unsupported IsFund value")

        if not country:
            fail(f"row {index} has no country/territory name")
        if not currency_name:
            excluded_counts["missing_currency_name"] += 1
        if code:
            if not CURRENCY_CODE.fullmatch(code):
                fail(f"row {index} has malformed currency code {code!r}")
            if not currency_name:
                fail(f"row {index} has a currency code but no currency name")
            definitions[code].add((currency_name, numeric, minor_units, is_fund))
        if numeric and not NUMERIC_CODE.fullmatch(numeric):
            fail(f"row {index} has malformed numeric code {numeric!r}")
        if numeric and code:
            numeric_to_codes[numeric].add(code)
        if minor_units and minor_units != "N.A." and not re.fullmatch(r"\d+", minor_units):
            fail(f"row {index} has malformed minor-unit value {minor_units!r}")

        reason = None
        if not currency_name:
            reason = "missing_currency_name"
        elif not code or not numeric:
            reason = "missing_currency_or_numeric_code"
        elif is_fund:
            reason = "fund"
        elif code in EXCLUDED_NON_CURRENCY_CODES:
            reason = "special_or_precious_metal_code"
        elif minor_units == "N.A.":
            reason = "not_applicable_minor_units"
        elif not minor_units:
            reason = "missing_minor_units"
        elif int(minor_units) > 4:
            reason = "outside_storage_precision_policy"
        else:
            candidate_codes.add(code)

        if reason:
            excluded_counts[reason] += 1
        rows.append({
            "row": index,
            "country_or_territory": country,
            "currency_name": currency_name,
            "currency_code": code or None,
            "numeric_code": numeric or None,
            "minor_units": minor_units or None,
            "is_fund": is_fund,
            "candidate_for_review": reason is None,
            "exclusion_reason": reason,
        })

    conflicts = {
        code: sorted([list(item) for item in values])
        for code, values in definitions.items()
        if len(values) > 1
    }
    if conflicts:
        fail("conflicting definitions for a repeated currency code: " + json.dumps(conflicts, ensure_ascii=False))
    numeric_conflicts = {
        numeric: sorted(codes)
        for numeric, codes in numeric_to_codes.items()
        if len(codes) > 1
    }
    if numeric_conflicts:
        fail("one numeric code maps to multiple alphabetic codes: " + json.dumps(numeric_conflicts))

    egp_rows = [row for row in rows if row["currency_code"] == "EGP"]
    if len(egp_rows) != 1 or egp_rows[0]["numeric_code"] != "818" or egp_rows[0]["minor_units"] != "2":
        fail("expected exactly one EGP definition with numeric code 818 and minor-unit exponent 2")

    country_names_by_code: dict[str, set[str]] = defaultdict(set)
    source_row_count_by_code: dict[str, int] = defaultdict(int)
    for row in rows:
        if row["currency_code"]:
            country_names_by_code[row["currency_code"]].add(row["country_or_territory"])
            source_row_count_by_code[row["currency_code"]] += 1

    precious_metal_codes = {"XAU", "XPD", "XPT", "XAG"}
    special_purpose_codes = {"XTS", "XXX"}
    normalized_definitions = []
    for code in sorted(definitions):
        currency_name, numeric, minor_units, is_fund = next(iter(definitions[code]))
        if is_fund:
            classification = "fund"
        elif code in precious_metal_codes:
            classification = "precious_metal"
        elif code in special_purpose_codes:
            classification = "special_purpose"
        elif minor_units == "N.A.":
            classification = "precision_not_applicable"
        elif not minor_units:
            classification = "precision_missing"
        elif int(minor_units) > 4:
            classification = "precision_out_of_policy"
        else:
            classification = "ordinary_currency_candidate"

        normalized_definitions.append({
            "currency_code": code,
            "numeric_code": numeric or None,
            "currency_name": currency_name,
            "minor_digits": int(minor_units) if minor_units and minor_units != "N.A." else None,
            "source_classification": classification,
            "candidate_for_owner_review": classification == "ordinary_currency_candidate",
            "eligible_for_commerce": False,
            "source_row_count": source_row_count_by_code[code],
            "source_country_or_territory_names": sorted(country_names_by_code[code]),
        })

    review_manifest = {
        "manifest_schema_version": 1,
        "manifest_status": "candidate_review_only_not_operational",
        "source": {
            "registry_key": "ISO4217_LIST_ONE",
            "artifact_path": "data/reference/iso-4217/list-one.xml",
            "artifact_sha256": digest,
            "artifact_byte_length": len(raw),
            "publication_date": publication_date,
        },
        "normalization_policy_version": "iso4217-list-one-review-v1",
        "row_count": len(rows),
        "distinct_currency_code_count": len(normalized_definitions),
        "unassigned_country_rows": [row for row in rows if not row["currency_code"]],
        "currency_definitions": normalized_definitions,
        "activation": {
            "active": False,
            "release_created": False,
            "database_seeded": False,
            "commercial_currency_enablement": False,
        },
    }
    if args.manifest_output:
        args.manifest_output.parent.mkdir(parents=True, exist_ok=True)
        args.manifest_output.write_text(
            json.dumps(review_manifest, ensure_ascii=False, sort_keys=True, indent=2) + "\n",
            encoding="utf-8",
        )

    result = {
        "artifact": str(args.xml_file),
        "byte_length": len(raw),
        "sha256": digest,
        "publication_date": publication_date,
        "row_count": len(rows),
        "rows_with_currency_code": sum(bool(row["currency_code"]) for row in rows),
        "distinct_currency_codes": len(definitions),
        "candidate_distinct_codes_for_review": len(candidate_codes),
        "excluded_row_counts": dict(sorted(excluded_counts.items())),
        "egp": egp_rows[0],
        "definition_conflicts": 0,
        "manifest_output": str(args.manifest_output) if args.manifest_output else None,
        "operational_effect": "none; validation and candidate manifest only, no registry release or activation",
    }
    print(json.dumps(result, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
