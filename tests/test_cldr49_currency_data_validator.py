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
    def run_validator(
        self,
        raw: bytes,
        *,
        expected_sha: str | None = None,
        expected_blob_sha1: str | None = None,
    ) -> tuple[subprocess.CompletedProcess[str], dict | None]:
        with tempfile.TemporaryDirectory() as directory:
            source = Path(directory) / "currencyData.json"
            manifest_path = Path(directory) / "manifest.json"
            source.write_bytes(raw)
            digest = expected_sha or hashlib.sha256(raw).hexdigest()
            blob_header = f"blob {len(raw)}\0".encode("ascii")
            blob_sha1 = expected_blob_sha1 or hashlib.sha1(blob_header + raw).hexdigest()
            result = subprocess.run(
                [
                    sys.executable,
                    str(VALIDATOR),
                    str(source),
                    "--expected-sha256",
                    digest,
                    "--expected-bytes",
                    str(len(raw)),
                    "--expected-blob-sha1",
                    blob_sha1,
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
        self.assertEqual(manifest["default_display_digits"], 2)
        entries = {row["currency_code"]: row["display_digits"] for row in manifest["display_precision_entries"]}
        self.assertEqual(entries, {"BHD": 3, "CLF": 4, "DKK": 2, "EGP": 2, "JPY": 0})
        self.assertFalse(manifest["activation"]["active"])
        self.assertFalse(manifest["activation"]["release_created"])
        self.assertEqual(manifest["field_scope"], "currencyData.fractions._digits only as CLDR display digits; ISO 4217 CcyMnrUnts remains authoritative for stored minor-unit exponents")

    def test_accepts_cash_rounding_increment_50_without_using_it_as_minor_digits(self) -> None:
        raw = json.dumps(document(), sort_keys=True).encode("utf-8")
        result, manifest = self.run_validator(raw)
        self.assertEqual(result.returncode, 0, result.stderr)
        dkk = next(row for row in manifest["display_precision_entries"] if row["currency_code"] == "DKK")
        self.assertEqual(dkk["display_digits"], 2)

    def test_rejects_wrong_cldr_release(self) -> None:
        raw = json.dumps(document(version="50"), sort_keys=True).encode("utf-8")
        result, _ = self.run_validator(raw)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("CLDR version does not match", result.stderr)

    def test_rejects_precision_outside_storage_contract(self) -> None:
        raw = json.dumps(document(extra={"BAD": {"_digits": "5", "_rounding": "0"}}), sort_keys=True).encode("utf-8")
        result, _ = self.run_validator(raw)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("outside the supported 0..4 display range", result.stderr)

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

    def test_rejects_wrong_upstream_git_blob_fingerprint(self) -> None:
        raw = json.dumps(document(), sort_keys=True).encode("utf-8")
        result, _ = self.run_validator(raw, expected_blob_sha1="0" * 40)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("Git blob SHA-1 does not match", result.stderr)

    def test_validates_checked_in_upstream_artifact_with_pinned_defaults(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            manifest_path = Path(directory) / "manifest.json"
            result = subprocess.run(
                [
                    sys.executable,
                    str(VALIDATOR),
                    str(ROOT / "data" / "reference" / "cldr-49" / "currencyData.json"),
                    "--manifest-output",
                    str(manifest_path),
                ],
                capture_output=True,
                text=True,
                check=False,
            )
            self.assertEqual(result.returncode, 0, result.stderr)
            manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
            self.assertEqual(manifest["source"]["artifact_git_blob_sha1"], "3f66e0733c578ddea370fdcd2829263f31b40dfc")
            self.assertEqual(manifest["source"]["artifact_sha256"], "c187138fb1a91508056924caa7e11a63d4d579c2f34176949afa817f7ed63715")

    def test_rejects_duplicate_json_keys(self) -> None:
        raw = b'{"supplemental":{"version":{"_cldrVersion":"49","_unicodeVersion":"16.0.0"},"currencyData":{"fractions":{"DEFAULT":{"_digits":"2","_digits":"3","_rounding":"0"}},"region":{}}}}'
        result, _ = self.run_validator(raw)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("duplicate JSON object key", result.stderr)


if __name__ == "__main__":
    unittest.main()
