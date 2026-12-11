"""Add category metadata, transaction details, and monthly budgets.

Revision ID: 20261210_01
Revises:
Create Date: 2026-12-10
"""
from alembic import op
import sqlalchemy as sa


revision = "20261210_01"
down_revision = None
branch_labels = None
depends_on = None


def _has_table(bind, table_name: str) -> bool:
    return sa.inspect(bind).has_table(table_name)


def _has_column(bind, table_name: str, column_name: str) -> bool:
    return any(
        column["name"] == column_name
        for column in sa.inspect(bind).get_columns(table_name)
    )


def _create_core_tables(bind) -> None:
    if not _has_table(bind, "users"):
        op.create_table(
            "users",
            sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
            sa.Column("name", sa.String(length=100), nullable=False),
            sa.Column("email", sa.String(length=255), nullable=False),
            sa.Column("password_hash", sa.String(length=255), nullable=False),
            sa.Column("is_active", sa.Boolean(), server_default=sa.text("1"), nullable=False),
            sa.Column("created_at", sa.DateTime(), server_default=sa.text("CURRENT_TIMESTAMP"), nullable=False),
            sa.Column("updated_at", sa.DateTime(), server_default=sa.text("CURRENT_TIMESTAMP"), nullable=False),
            sa.PrimaryKeyConstraint("id"),
        )
        op.create_index("ix_users_email", "users", ["email"], unique=True)

    if not _has_table(bind, "categories"):
        op.create_table(
            "categories",
            sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
            sa.Column("user_id", sa.Integer(), nullable=True),
            sa.Column("name", sa.String(length=100), nullable=False),
            sa.Column("type", sa.String(length=10), nullable=False),
            sa.Column("color", sa.String(length=7), server_default=sa.text("'#0f9f92'"), nullable=False),
            sa.Column("icon", sa.String(length=50), server_default=sa.text("'bi-tag'"), nullable=False),
            sa.Column("is_active", sa.Boolean(), server_default=sa.text("1"), nullable=False),
            sa.Column("created_at", sa.DateTime(), server_default=sa.text("CURRENT_TIMESTAMP"), nullable=False),
            sa.CheckConstraint("type IN ('ingreso', 'gasto')", name="ck_categories_type"),
            sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
            sa.PrimaryKeyConstraint("id"),
        )
        op.create_index("ix_categories_user_id", "categories", ["user_id"])
        op.create_index("ix_categories_user_type", "categories", ["user_id", "type"])

    if not _has_table(bind, "transactions"):
        op.create_table(
            "transactions",
            sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
            sa.Column("user_id", sa.Integer(), nullable=False),
            sa.Column("category_id", sa.Integer(), nullable=False),
            sa.Column("type", sa.String(length=10), nullable=False),
            sa.Column("amount", sa.Numeric(12, 2, asdecimal=True), nullable=False),
            sa.Column("description", sa.String(length=255), server_default="", nullable=False),
            sa.Column("payment_method", sa.String(length=30), server_default="otro", nullable=False),
            sa.Column("notes", sa.String(length=500), server_default="", nullable=False),
            sa.Column("transaction_date", sa.Date(), nullable=False),
            sa.Column("created_at", sa.DateTime(), server_default=sa.text("CURRENT_TIMESTAMP"), nullable=False),
            sa.Column("updated_at", sa.DateTime(), server_default=sa.text("CURRENT_TIMESTAMP"), nullable=False),
            sa.CheckConstraint("type IN ('ingreso', 'gasto')", name="ck_transactions_type"),
            sa.CheckConstraint("amount > 0", name="ck_transactions_amount_positive"),
            sa.ForeignKeyConstraint(["category_id"], ["categories.id"], ondelete="RESTRICT"),
            sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
            sa.PrimaryKeyConstraint("id"),
        )
        op.create_index("ix_transactions_user_id", "transactions", ["user_id"])
        op.create_index("ix_transactions_category_id", "transactions", ["category_id"])
        op.create_index("ix_transactions_user_date", "transactions", ["user_id", "transaction_date"])
        op.create_index("ix_transactions_user_type", "transactions", ["user_id", "type"])
        op.create_index("ix_transactions_category", "transactions", ["category_id"])

    if not _has_table(bind, "goals"):
        op.create_table(
            "goals",
            sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
            sa.Column("user_id", sa.Integer(), nullable=False),
            sa.Column("name", sa.String(length=100), nullable=False),
            sa.Column("description", sa.String(length=255), server_default="", nullable=False),
            sa.Column("target_amount", sa.Numeric(12, 2, asdecimal=True), nullable=False),
            sa.Column("current_amount", sa.Numeric(12, 2, asdecimal=True), server_default="0.00", nullable=False),
            sa.Column("deadline", sa.Date(), nullable=True),
            sa.Column("status", sa.String(length=10), server_default="activa", nullable=False),
            sa.Column("created_at", sa.DateTime(), server_default=sa.text("CURRENT_TIMESTAMP"), nullable=False),
            sa.Column("updated_at", sa.DateTime(), server_default=sa.text("CURRENT_TIMESTAMP"), nullable=False),
            sa.CheckConstraint("target_amount > 0", name="ck_goals_target_positive"),
            sa.CheckConstraint("current_amount >= 0", name="ck_goals_current_non_negative"),
            sa.CheckConstraint("status IN ('activa', 'completada')", name="ck_goals_status"),
            sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
            sa.PrimaryKeyConstraint("id"),
        )
        op.create_index("ix_goals_user_id", "goals", ["user_id"])
        op.create_index("ix_goals_user_status", "goals", ["user_id", "status"])

    if not _has_table(bind, "goal_contributions"):
        op.create_table(
            "goal_contributions",
            sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
            sa.Column("goal_id", sa.Integer(), nullable=False),
            sa.Column("amount", sa.Numeric(12, 2, asdecimal=True), nullable=False),
            sa.Column("contribution_date", sa.Date(), nullable=False),
            sa.Column("description", sa.String(length=255), server_default="", nullable=False),
            sa.Column("created_at", sa.DateTime(), server_default=sa.text("CURRENT_TIMESTAMP"), nullable=False),
            sa.CheckConstraint("amount > 0", name="ck_goal_contributions_amount_positive"),
            sa.ForeignKeyConstraint(["goal_id"], ["goals.id"], ondelete="CASCADE"),
            sa.PrimaryKeyConstraint("id"),
        )
        op.create_index("ix_goal_contributions_goal_id", "goal_contributions", ["goal_id"])
        op.create_index("ix_goal_contributions_goal_date", "goal_contributions", ["goal_id", "contribution_date"])


def upgrade() -> None:
    bind = op.get_bind()
    _create_core_tables(bind)

    if not _has_column(bind, "categories", "color"):
        op.add_column(
            "categories",
            sa.Column("color", sa.String(length=7), server_default=sa.text("'#0f9f92'"), nullable=False),
        )
    if not _has_column(bind, "categories", "icon"):
        op.add_column(
            "categories",
            sa.Column("icon", sa.String(length=50), server_default=sa.text("'bi-tag'"), nullable=False),
        )
    if not _has_column(bind, "categories", "is_active"):
        op.add_column(
            "categories",
            sa.Column("is_active", sa.Boolean(), server_default=sa.text("1"), nullable=False),
        )
    if not _has_column(bind, "transactions", "payment_method"):
        op.add_column(
            "transactions",
            sa.Column("payment_method", sa.String(length=30), server_default="otro", nullable=False),
        )
    if not _has_column(bind, "transactions", "notes"):
        op.add_column(
            "transactions",
            sa.Column("notes", sa.String(length=500), server_default="", nullable=False),
        )

    if not _has_table(bind, "budgets"):
        op.create_table(
            "budgets",
            sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
            sa.Column("user_id", sa.Integer(), nullable=False),
            sa.Column("category_id", sa.Integer(), nullable=False),
            sa.Column("month_start", sa.Date(), nullable=False),
            sa.Column("amount", sa.Numeric(12, 2, asdecimal=True), nullable=False),
            sa.Column("created_at", sa.DateTime(), server_default=sa.text("CURRENT_TIMESTAMP"), nullable=False),
            sa.Column("updated_at", sa.DateTime(), server_default=sa.text("CURRENT_TIMESTAMP"), nullable=False),
            sa.CheckConstraint("amount > 0", name="ck_budgets_amount_positive"),
            sa.ForeignKeyConstraint(["category_id"], ["categories.id"], ondelete="RESTRICT"),
            sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
            sa.PrimaryKeyConstraint("id"),
            sa.UniqueConstraint("user_id", "category_id", "month_start", name="uq_budgets_user_category_month"),
        )
        op.create_index("ix_budgets_user_id", "budgets", ["user_id"])
        op.create_index("ix_budgets_category_id", "budgets", ["category_id"])
        op.create_index("ix_budgets_user_month", "budgets", ["user_id", "month_start"])


def downgrade() -> None:
    bind = op.get_bind()
    if _has_table(bind, "budgets"):
        op.drop_table("budgets")

    for table_name, column_name in (
        ("transactions", "notes"),
        ("transactions", "payment_method"),
        ("categories", "is_active"),
        ("categories", "icon"),
        ("categories", "color"),
    ):
        if _has_table(bind, table_name) and _has_column(bind, table_name, column_name):
            op.drop_column(table_name, column_name)
