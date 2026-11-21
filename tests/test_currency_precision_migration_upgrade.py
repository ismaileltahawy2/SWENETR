"""Populated pre-0183 migration fixture for immutable currency precision snapshots."""

from __future__ import annotations

import sqlite3
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
MIGRATIONS = ROOT / "migrations"


def migration_sql(name: str) -> str:
    return (MIGRATIONS / name).read_text(encoding="utf-8")


class CurrencyPrecisionMigrationUpgradeTests(unittest.TestCase):
    def setUp(self) -> None:
        self.db = sqlite3.connect(":memory:")
        self.db.executescript(
            """
            CREATE TABLE products (
              id TEXT PRIMARY KEY,
              currency TEXT NOT NULL,
              price_minor INTEGER NOT NULL,
              stock_qty INTEGER NOT NULL,
              updated_at TEXT NOT NULL
            );
            CREATE TABLE orders (
              id TEXT PRIMARY KEY,
              product_id TEXT NOT NULL,
              currency TEXT NOT NULL,
              amount_minor INTEGER NOT NULL,
              status TEXT NOT NULL,
              created_at TEXT NOT NULL
            );
            CREATE TABLE association_pool_rewards (
              id TEXT PRIMARY KEY,
              allocation_id TEXT NOT NULL,
              order_id TEXT NOT NULL,
              merchant_id TEXT NOT NULL,
              currency TEXT NOT NULL,
              amount_minor INTEGER NOT NULL,
              status TEXT NOT NULL
            );
            CREATE TABLE association_reward_tahawy (
              id TEXT PRIMARY KEY,
              allocation_id TEXT NOT NULL,
              order_id TEXT NOT NULL,
              merchant_id TEXT NOT NULL,
              currency TEXT NOT NULL,
              amount_tahawy TEXT NOT NULL,
              status TEXT NOT NULL
            );
            CREATE TABLE referral_tree_rewards (
              id TEXT PRIMARY KEY,
              beneficiary_user_id TEXT NOT NULL,
              amount_minor INTEGER NOT NULL,
              amount_tahawy TEXT NOT NULL,
              currency TEXT NOT NULL,
              status TEXT NOT NULL
            );
            CREATE TABLE commission_allocations (
              id TEXT PRIMARY KEY,
              order_id TEXT NOT NULL,
              commission_basis_minor INTEGER NOT NULL,
              commission_amount_minor INTEGER NOT NULL,
              commission_rate_basis_points INTEGER NOT NULL,
              commission_rate_version TEXT NOT NULL,
              rule_version TEXT NOT NULL,
              status TEXT NOT NULL
            );
            CREATE TABLE exchange_rate_snapshots (
              id TEXT PRIMARY KEY,
              source_currency TEXT NOT NULL,
              target_currency TEXT NOT NULL,
              rate_scaled INTEGER NOT NULL,
              rate_source TEXT NOT NULL,
              effective_at TEXT NOT NULL,
              captured_at TEXT NOT NULL
            );
            CREATE TABLE currency_conversions (
              id TEXT PRIMARY KEY,
              rate_snapshot_id TEXT NOT NULL,
              purpose TEXT NOT NULL,
              reference_type TEXT NOT NULL,
              reference_id TEXT NOT NULL,
              source_amount_minor INTEGER NOT NULL,
              source_currency TEXT NOT NULL,
              target_amount_minor INTEGER NOT NULL,
              target_currency TEXT NOT NULL,
              source_minor_digits INTEGER NOT NULL,
              target_minor_digits INTEGER NOT NULL,
              rounding_rule TEXT NOT NULL,
              conversion_rule_version TEXT NOT NULL
            );
            CREATE TABLE tahawy_aggregation_book_entries (
              id TEXT PRIMARY KEY,
              account_user_id TEXT NOT NULL,
              entry_kind TEXT NOT NULL,
              route_choice TEXT NOT NULL,
              source_entitlement_type TEXT NOT NULL,
              source_entitlement_id TEXT NOT NULL,
              amount_tahawy TEXT NOT NULL,
              source_amount_minor TEXT,
              source_currency TEXT NOT NULL,
              source_minor_digits INTEGER NOT NULL,
              choice_confirmed_at TEXT NOT NULL,
              choice_policy_version TEXT NOT NULL,
              idempotency_key TEXT NOT NULL,
              created_at TEXT NOT NULL
            );

            INSERT INTO products VALUES
              ('p-egp', 'EGP', 12345, 7, '2026-01-01T00:00:00Z'),
              ('p-usd', 'USD', 999, 4, '2026-01-02T00:00:00Z'),
              ('p-jpy', 'JPY', 12, 8, '2026-01-03T00:00:00Z');

            INSERT INTO orders VALUES
              ('o-egp', 'p-egp', 'EGP', 12345, 'fulfilled', '2026-02-01T00:00:00Z'),
              ('o-usd', 'p-usd', 'USD', 999, 'pending', '2026-02-02T00:00:00Z'),
              ('o-mismatch', 'p-usd', 'EGP', 12345, 'cancelled', '2026-02-03T00:00:00Z');

            INSERT INTO association_pool_rewards VALUES
              ('a-old', 'alloc-a', 'o-egp', 'merchant-a', 'EGP', 125, 'held');
            INSERT INTO association_reward_tahawy VALUES
              ('at-old', 'alloc-a', 'o-egp', 'merchant-a', 'EGP', '12500000000', 'held');
            INSERT INTO referral_tree_rewards VALUES
              ('r-old', 'merchant-b', 50, '5000000000', 'EGP', 'held');
            INSERT INTO commission_allocations VALUES
              ('ca-egp', 'o-egp', 100000, 2500, 250,
               'commission-rate-v2-250bp', 'commission-split-v2-50-20-20-10', 'held');
            INSERT INTO exchange_rate_snapshots VALUES
              ('fx-usd-egp', 'USD', 'EGP', 5000000000, 'test-source', '2026-02-01T00:00:00Z', '2026-02-01T00:01:00Z');
            INSERT INTO currency_conversions VALUES
              ('conv-1', 'fx-usd-egp', 'reporting', 'product', 'p-usd', 100, 'USD', 5000, 'EGP', 2, 2, 'half_up', 'fx-v1');
            INSERT INTO tahawy_aggregation_book_entries VALUES
              ('agg-1', 'user-a', 'claim', 'swenetr_threshold', 'referral_tree_reward',
               'r-old', '5000000000', '50', 'EGP', 2, '2026-02-04T00:00:00Z', 'choice-v1', 'idem-1', '2026-02-04T00:00:00Z');
            """
        )

    def tearDown(self) -> None:
        self.db.close()

    def apply_precision_migrations(self) -> None:
        self.db.executescript(migration_sql("0183_tahawy_source_currency_precision_snapshot.sql"))
        self.db.executescript(migration_sql("0184_product_order_currency_precision_snapshot.sql"))

    def test_existing_money_and_lifecycle_fields_survive_precision_snapshot_upgrade(self) -> None:
        before_products = self.db.execute(
            "SELECT id, currency, price_minor, stock_qty, updated_at FROM products ORDER BY id"
        ).fetchall()
        before_orders = self.db.execute(
            "SELECT id, product_id, currency, amount_minor, status, created_at FROM orders ORDER BY id"
        ).fetchall()

        before_commissions = self.db.execute(
            "SELECT id, order_id, commission_basis_minor, commission_amount_minor, commission_rate_basis_points, commission_rate_version, rule_version, status FROM commission_allocations ORDER BY id"
        ).fetchall()

        before_fx = self.db.execute(
            "SELECT * FROM exchange_rate_snapshots ORDER BY id"
        ).fetchall()
        before_conversions = self.db.execute(
            "SELECT * FROM currency_conversions ORDER BY id"
        ).fetchall()
        before_aggregation = self.db.execute(
            "SELECT * FROM tahawy_aggregation_book_entries ORDER BY id"
        ).fetchall()

        self.apply_precision_migrations()

        after_products = self.db.execute(
            "SELECT id, currency, price_minor, stock_qty, updated_at FROM products ORDER BY id"
        ).fetchall()
        after_orders = self.db.execute(
            "SELECT id, product_id, currency, amount_minor, status, created_at FROM orders ORDER BY id"
        ).fetchall()

        after_commissions = self.db.execute(
            "SELECT id, order_id, commission_basis_minor, commission_amount_minor, commission_rate_basis_points, commission_rate_version, rule_version, status FROM commission_allocations ORDER BY id"
        ).fetchall()

        after_fx = self.db.execute(
            "SELECT * FROM exchange_rate_snapshots ORDER BY id"
        ).fetchall()
        after_conversions = self.db.execute(
            "SELECT * FROM currency_conversions ORDER BY id"
        ).fetchall()
        after_aggregation = self.db.execute(
            "SELECT * FROM tahawy_aggregation_book_entries ORDER BY id"
        ).fetchall()

        self.assertEqual(after_products, before_products)
        self.assertEqual(after_orders, before_orders)
        self.assertEqual(after_commissions, before_commissions)
        self.assertEqual(after_fx, before_fx)
        self.assertEqual(after_conversions, before_conversions)
        self.assertEqual(after_aggregation, before_aggregation)
        self.assertEqual(after_commissions[0][4:7], (
            250,
            "commission-rate-v2-250bp",
            "commission-split-v2-50-20-20-10",
        ))
        self.assertEqual(
            self.db.execute(
                "SELECT id, currency_minor_digits FROM products ORDER BY id"
            ).fetchall(),
            [("p-egp", 2), ("p-jpy", None), ("p-usd", None)],
        )
        self.assertEqual(
            self.db.execute(
                "SELECT id, currency_minor_digits FROM orders ORDER BY id"
            ).fetchall(),
            [("o-egp", 2), ("o-mismatch", None), ("o-usd", None)],
        )

    def test_legacy_reward_precision_remains_unknown_and_new_snapshot_is_immutable(self) -> None:
        self.apply_precision_migrations()

        for table in (
            "association_pool_rewards",
            "association_reward_tahawy",
            "referral_tree_rewards",
        ):
            self.assertIsNone(
                self.db.execute(
                    f"SELECT source_minor_digits FROM {table} WHERE id=?",
                    ({"association_pool_rewards": "a-old",
                      "association_reward_tahawy": "at-old",
                      "referral_tree_rewards": "r-old"}[table],),
                ).fetchone()[0]
            )

        self.db.execute(
            """
            INSERT INTO association_pool_rewards
              (id, allocation_id, order_id, merchant_id, currency, amount_minor, status, source_minor_digits)
            VALUES ('a-new', 'alloc-new', 'o-egp', 'merchant-new', 'EGP', 25, 'held', 0)
            """
        )
        with self.assertRaisesRegex(sqlite3.IntegrityError, "source-time currency precision is immutable"):
            self.db.execute(
                "UPDATE association_pool_rewards SET source_minor_digits=2 WHERE id='a-new'"
            )

    def test_product_and_order_precision_and_currency_snapshots_are_immutable(self) -> None:
        self.apply_precision_migrations()

        with self.assertRaisesRegex(sqlite3.IntegrityError, "precision is immutable"):
            self.db.execute("UPDATE products SET currency_minor_digits=3 WHERE id='p-egp'")
        with self.assertRaisesRegex(sqlite3.IntegrityError, "cannot change after its precision snapshot"):
            self.db.execute("UPDATE products SET currency='USD' WHERE id='p-egp'")
        with self.assertRaisesRegex(sqlite3.IntegrityError, "immutable product-price snapshot"):
            self.db.execute("UPDATE orders SET currency_minor_digits=3 WHERE id='o-egp'")
        with self.assertRaisesRegex(sqlite3.IntegrityError, "cannot be rewritten"):
            self.db.execute("UPDATE orders SET currency='USD' WHERE id='o-egp'")

    def test_non_egp_product_and_order_cannot_receive_an_inferred_precision(self) -> None:
        self.apply_precision_migrations()

        with self.assertRaisesRegex(sqlite3.IntegrityError, "current reviewed EGP-only"):
            self.db.execute(
                """
                INSERT INTO products (id, currency, price_minor, stock_qty, updated_at, currency_minor_digits)
                VALUES ('p-new-usd', 'USD', 100, 1, '2026-03-01T00:00:00Z', 2)
                """
            )

        with self.assertRaisesRegex(sqlite3.IntegrityError, "exact product currency precision snapshot"):
            self.db.execute(
                """
                INSERT INTO orders (id, product_id, currency, amount_minor, status, created_at)
                VALUES ('o-new-usd', 'p-usd', 'USD', 100, 'pending', '2026-03-02T00:00:00Z')
                """
            )


if __name__ == "__main__":
    unittest.main()
