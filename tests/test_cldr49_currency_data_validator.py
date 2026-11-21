"""Offline regression tests for the pinned CLDR 49 precision validator."""
from __future__ import annotations

import hashlib
import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
VALIDATOR = ROOT / "scripts" / "validate-cldr49-currency-data.py"


def document(*, version: str = "49", default_digits: str = "2", extra: dict | None = None) -> dict:
    fractions = {
        "DEFAULT": {"_digits": default_digits, "_rounding": "0"},
        "EGP": {"_digits": "2", "_rounding": "0"},
        "JPY": {"_digits": "0", "_rounding": "0"},
        "BHD": {"_digits": "3", "_rounding": "0"},
        "CLF": {"_digits": "4", "_rounding": "0"},
        "DKK": {"_digits": "2", "_rounding": "0", "_cashDigits": "2", "_cashRounding": "50"},
    }
    if extra:
        fractions.update(extra)
    return {
        "supplemental": {
            "version": {"_cldrVersion": version, "_unicodeVersion": "16.0.0"},
            "currencyData": {"fractions": fractions, "region": {}},
        }
    }


class ClDR49CurrencyDataValidatorTests(unittest.TestCase):
    def run_validator(self, raw: bytes, *, expected_sha: str | None = None) -> tuple[subprocess.CompletedProcess[str], dict | None]:
        with tempfile.TemporaryDirectory() as directory:
            source = Path(directory) / "currencyData.json"
            manifest_path = Path(directory) / "manifest.json"
            source.write_bytes(raw)
            digest = expected_sha or hashlib.sha256(raw).hexdigest()
            result = subprocess.run(
                [
                    sys.executable,
                    str(VALIDATOR),
                    str(source),
                    "--expected-sha256",
                    digest,
                    "--expected-bytes",
                    str(len(raw)),
                    "--manifest-output",
                    str(manifest_path),
                ],
                capture_output=True,
                text=True,
                check=False,
            )
            manifest = json.loads(manifest_path.read_text(encoding="utf-8")) if manifest_path.exists() else None
            return result, manifest

    def test_emits_non_operational_precision_only_manifest(self) -> None:
        raw = json.dumps(document(), sort_keys=True).encode("utf-8")
        result, manifest = self.run_validator(raw)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(manifest["manifest_status"], "candidate_review_only_not_operational")
        self.assertEqual(manifest["cldr_version"], "49")
        self.assertEqual(manifest["default_minor_digits"], 2)
        entries = {row["currency_code"]: row["minor_digits"] for row in manifest["precision_entries"]}
        self.assertEqual(entries, {"BHD": 3, "CLF": 4, "DKK": 2, "EGP": 2, "JPY": 0})
        self.assertFalse(manifest["activation"]["active"])
        self.assertFalse(manifest["activation"]["release_created"])
        self.assertEqual(manifest["field_scope"], "currencyData.fractions._digits only; _cashDigits and region data do not authorize transaction currencies")

    def test_accepts_cash_rounding_increment_50_without_using_it_as_minor_digits(self) -> None:
        raw = json.dumps(document(), sort_keys=True).encode("utf-8")
        result, manifest = self.run_validator(raw)
        self.assertEqual(result.returncode, 0, result.stderr)
        dkk = next(row for row in manifest["precision_entries"] if row["currency_code"] == "DKK")
        self.assertEqual(dkk["minor_digits"], 2)

    def test_rejects_wrong_cldr_release(self) -> None:
        raw = json.dumps(document(version="50"), sort_keys=True).encode("utf-8")
        result, _ = self.run_validator(raw)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("CLDR version does not match", result.stderr)

    def test_rejects_precision_outside_storage_contract(self) -> None:
        raw = json.dumps(document(extra={"BAD": {"_digits": "5", "_rounding": "0"}}), sort_keys=True).encode("utf-8")
        result, _ = self.run_validator(raw)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("outside SWENETR's 0..4 storage contract", result.stderr)

    def test_rejects_malformed_currency_code_key(self) -> None:
        raw = json.dumps(document(extra={"bad": {"_digits": "2", "_rounding": "0"}}), sort_keys=True).encode("utf-8")
        result, _ = self.run_validator(raw)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("invalid ISO-style currency code key", result.stderr)

    def test_rejects_missing_default_precision(self) -> None:
        value = document()
        del value["supplemental"]["currencyData"]["fractions"]["DEFAULT"]
        raw = json.dumps(value, sort_keys=True).encode("utf-8")
        result, _ = self.run_validator(raw)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("missing DEFAULT precision", result.stderr)

    def test_rejects_wrong_artifact_digest(self) -> None:
        raw = json.dumps(document(), sort_keys=True).encode("utf-8")
        result, _ = self.run_validator(raw, expected_sha="0" * 64)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("SHA-256 does not match", result.stderr)

    def test_rejects_duplicate_json_keys(self) -> None:
        raw = b'{"supplemental":{"version":{"_cldrVersion":"49","_unicodeVersion":"16.0.0"},"currencyData":{"fractions":{"DEFAULT":{"_digits":"2","_digits":"3","_rounding":"0"}},"region":{}}}}'
        result, _ = self.run_validator(raw)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("duplicate JSON object key", result.stderr)


if __name__ == "__main__":
    unittest.main()
