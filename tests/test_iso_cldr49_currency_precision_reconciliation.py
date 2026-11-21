"""Offline tests for the ISO 4217 / CLDR 49 precision cross-check."""
from __future__ import annotations

import importlib.util
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SCRIPT = ROOT / "scripts" / "reconcile-iso4217-cldr49-currency-precision.py"
SPEC = importlib.util.spec_from_file_location("currency_precision_reconciliation", SCRIPT)
MODULE = importlib.util.module_from_spec(SPEC)
assert SPEC and SPEC.loader
SPEC.loader.exec_module(MODULE)


def activation() -> dict:
    return {
        "active": False,
        "release_created": False,
        "database_seeded": False,
        "commercial_currency_enablement": False,
    }


def manifests() -> tuple[dict, dict]:
    iso = {
        "manifest_status": "candidate_review_only_not_operational",
        "source": {"publication_date": "2026-09-17", "artifact_sha256": "a" * 64},
        "currency_definitions": [
            {"currency_code": "EGP", "display_digits": 2, "candidate_for_owner_review": True, "eligible_for_commerce": False},
            {"currency_code": "JPY", "display_digits": 0, "candidate_for_owner_review": True, "eligible_for_commerce": False},
            {"currency_code": "AFN", "display_digits": 2, "candidate_for_owner_review": True, "eligible_for_commerce": False},
            {"currency_code": "XAU", "minor_digits": None, "candidate_for_owner_review": False, "eligible_for_commerce": False},
        ],
        "activation": activation(),
    }
    cldr = {
        "manifest_status": "candidate_review_only_not_operational",
        "source": {"artifact_sha256": "b" * 64, "artifact_git_blob_sha1": "c" * 40},
        "cldr_version": "49",
        "default_display_digits": 2,
        "display_precision_entries": [
            {"currency_code": "JPY", "display_digits": 0},
            {"currency_code": "AFN", "display_digits": 0},
            {"currency_code": "XAU", "display_digits": 2},
        ],
        "activation": activation(),
    }
    return iso, cldr


class IsoCldrPrecisionReconciliationTests(unittest.TestCase):
    def test_surfaces_mismatch_without_overriding_iso_or_activating_currency(self) -> None:
        iso, cldr = manifests()
        report = MODULE.reconcile(iso, cldr)
        self.assertEqual(report["manifest_status"], "review_required_mismatches")
        self.assertEqual(report["counts"]["iso_candidate_currency_count"], 3)
        self.assertEqual(report["counts"]["matching_iso_candidates"], 2)
        self.assertEqual(report["counts"]["mismatching_iso_candidates"], 1)
        self.assertEqual(report["mismatches"][0]["currency_code"], "AFN")
        self.assertEqual(report["mismatches"][0]["iso4217_minor_digits"], 2)
        self.assertEqual(report["mismatches"][0]["cldr49_display_digits"], 0)
        self.assertEqual(report["policy"]["minor_unit_authority"], "ISO 4217 List One CcyMnrUnts")
        self.assertEqual(report["cldr_only_codes_not_admitted"], ["XAU"])
        self.assertFalse(report["activation"]["active"])

    def test_uses_cldr_default_only_for_cross_check_when_no_override_exists(self) -> None:
        iso, cldr = manifests()
        report = MODULE.reconcile(iso, cldr)
        egp = next(row for row in report["comparisons"] if row["currency_code"] == "EGP")
        self.assertEqual(egp["cldr49_display_digits"], 2)
        self.assertEqual(egp["cldr_precision_source"], "CLDR_DEFAULT")

    def test_rejects_non_review_only_input(self) -> None:
        iso, cldr = manifests()
        iso["activation"]["active"] = True
        with self.assertRaisesRegex(ValueError, "activation flags"):
            MODULE.reconcile(iso, cldr)

    def test_rejects_duplicate_iso_currency_codes(self) -> None:
        iso, cldr = manifests()
        iso["currency_definitions"].append(dict(iso["currency_definitions"][0]))
        with self.assertRaisesRegex(ValueError, "duplicate ISO"):
            MODULE.reconcile(iso, cldr)

    def test_rejects_commerce_eligible_iso_input(self) -> None:
        iso, cldr = manifests()
        iso["currency_definitions"][0]["eligible_for_commerce"] = True
        with self.assertRaisesRegex(ValueError, "remain ineligible"):
            MODULE.reconcile(iso, cldr)


if __name__ == "__main__":
    unittest.main()
