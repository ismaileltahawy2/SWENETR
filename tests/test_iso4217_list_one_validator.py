"""Offline regression tests for the pinned ISO 4217 List One validator."""

from __future__ import annotations

import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
VALIDATOR = ROOT / "scripts" / "validate-iso4217-list-one.py"


def entry(country: str, name: str, code: str, numeric: str, digits: str, *, fund: bool = False) -> str:
    attr = ' IsFund="true"' if fund else ""
    return (
        "<CcyNtry>"
        f"<CtryNm>{country}</CtryNm>"
        f"<CcyNm{attr}>{name}</CcyNm>"
        f"<Ccy>{code}</Ccy>"
        f"<CcyNbr>{numeric}</CcyNbr>"
        f"<CcyMnrUnts>{digits}</CcyMnrUnts>"
        "</CcyNtry>"
    )


def xml_document(*entries: str) -> bytes:
    body = "".join(entries)
    return (
        '<?xml version="1.0" encoding="UTF-8"?>'
        '<ISO_4217 Pblshd="2026-09-17"><CcyTbl>'
        f"{body}"
        "</CcyTbl></ISO_4217>"
    ).encode("utf-8")


class ListOneValidatorTests(unittest.TestCase):
    def run_validator(self, xml_bytes: bytes, *args: str) -> subprocess.CompletedProcess[str]:
        with tempfile.TemporaryDirectory() as directory:
            source = Path(directory) / "fixture.xml"
            manifest = Path(directory) / "manifest.json"
            source.write_bytes(xml_bytes)
            return subprocess.run(
                [
                    sys.executable,
                    str(VALIDATOR),
                    str(source),
                    "--expected-publication-date",
                    "2026-09-17",
                    "--manifest-output",
                    str(manifest),
                    *args,
                ],
                capture_output=True,
                text=True,
                check=False,
            )

    def test_normalizes_unique_codes_and_keeps_zero_digits_distinct_from_na(self) -> None:
        xml = xml_document(
            entry("EGYPT", "Egyptian Pound", "EGP", "818", "2"),
            entry("JAPAN", "Yen", "JPY", "392", "0"),
            entry("JAPAN", "Yen", "JPY", "392", "0"),
            entry("BAHRAIN", "Bahraini Dinar", "BHD", "048", "3"),
            entry("CHILE", "Unidad de Fomento", "CLF", "990", "4", fund=True),
            entry("WORLD", "Gold", "XAU", "959", "N.A."),
            entry("TEST", "Codes for testing", "XTS", "963", "N.A."),
            "<CcyNtry><CtryNm>ANTARCTICA</CtryNm><CcyNm>No universal currency</CcyNm></CcyNtry>",
        )
        with tempfile.TemporaryDirectory() as directory:
            source = Path(directory) / "fixture.xml"
            manifest_path = Path(directory) / "manifest.json"
            source.write_bytes(xml)
            result = subprocess.run(
                [
                    sys.executable,
                    str(VALIDATOR),
                    str(source),
                    "--expected-publication-date",
                    "2026-09-17",
                    "--manifest-output",
                    str(manifest_path),
                ],
                capture_output=True,
                text=True,
                check=False,
            )
            self.assertEqual(result.returncode, 0, result.stderr)
            summary = json.loads(result.stdout)
            manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
            self.assertEqual(manifest["source"]["artifact_path"], source.as_posix())

        self.assertEqual(summary["row_count"], 8)
        self.assertEqual(summary["distinct_currency_codes"], 6)
        self.assertEqual(summary["candidate_distinct_codes_for_review"], 3)
        self.assertEqual(manifest["manifest_status"], "candidate_review_only_not_operational")
        self.assertEqual(manifest["activation"], {
            "active": False,
            "release_created": False,
            "database_seeded": False,
            "commercial_currency_enablement": False,
        })
        definitions = {row["currency_code"]: row for row in manifest["currency_definitions"]}
        self.assertEqual(definitions["JPY"]["minor_digits"], 0)
        self.assertEqual(definitions["BHD"]["minor_digits"], 3)
        self.assertEqual(definitions["CLF"]["source_classification"], "fund")
        self.assertIsNone(definitions["XAU"]["minor_digits"])
        self.assertEqual(definitions["XAU"]["source_classification"], "precious_metal")
        self.assertEqual(definitions["XTS"]["source_classification"], "special_purpose")
        self.assertEqual(definitions["JPY"]["source_row_count"], 2)
        self.assertTrue(all(row["eligible_for_commerce"] is False for row in definitions.values()))

    def test_rejects_conflicting_repeated_alpha_code_definition(self) -> None:
        result = self.run_validator(xml_document(
            entry("EGYPT", "Egyptian Pound", "EGP", "818", "2"),
            entry("OTHER", "Different Name", "EGP", "818", "2"),
        ))
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("conflicting definitions for a repeated currency code", result.stderr)

    def test_rejects_numeric_code_reused_by_distinct_alpha_codes(self) -> None:
        result = self.run_validator(xml_document(
            entry("EGYPT", "Egyptian Pound", "EGP", "818", "2"),
            entry("OTHER", "Other Currency", "AAA", "818", "2"),
        ))
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("one numeric code maps to multiple alphabetic codes", result.stderr)

    def test_rejects_dtd_and_entity_declarations(self) -> None:
        xml = (
            '<!DOCTYPE ISO_4217 [<!ENTITY name "Egyptian Pound">]>'
            '<ISO_4217 Pblshd="2026-09-17"><CcyTbl>'
            '<CcyNtry><CtryNm>EGYPT</CtryNm><CcyNm>&name;</CcyNm>'
            '<Ccy>EGP</Ccy><CcyNbr>818</CcyNbr><CcyMnrUnts>2</CcyMnrUnts></CcyNtry>'
            '</CcyTbl></ISO_4217>'
        ).encode("utf-8")
        result = self.run_validator(xml)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("DTD/entity declarations are not accepted", result.stderr)

    def test_rejects_unexpected_source_checksum(self) -> None:
        result = self.run_validator(
            xml_document(entry("EGYPT", "Egyptian Pound", "EGP", "818", "2")),
            "--expected-sha256",
            "0" * 64,
        )
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("SHA-256 does not match", result.stderr)


if __name__ == "__main__":
    unittest.main()
