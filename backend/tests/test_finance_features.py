import unittest
from datetime import date
from decimal import Decimal
import tempfile
from pathlib import Path

from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from app.database.base import Base
from app.models.budget import Budget
from app.models.category import Category
from app.models.goal import Goal, GoalContribution
from app.models.transaction import Transaction
from app.models.user import User
from app.schemas.budget import BudgetCreate
from app.schemas.category import CategoryCreate, CategoryUpdate
from app.schemas.transaction import TransactionCreate, TransactionUpdate
from app.routers.categories import (
    create_category,
    delete_category,
    update_category,
)
from app.services.budget_service import (
    BudgetConflictError,
    create_budget,
    list_budgets,
)
from app.services.dashboard_service import dashboard_summary
from app.services.transaction_service import (
    create_transaction,
    delete_transaction,
    get_transaction,
    update_transaction,
)


class FinanceFeatureTests(unittest.TestCase):
    def setUp(self) -> None:
        self.engine = create_engine("sqlite:///:memory:")
        Base.metadata.create_all(self.engine)
        self.session = Session(self.engine)
        self.owner = User(
            name="Owner",
            email="owner@example.test",
            password_hash="not-a-real-password-hash",
        )
        self.other_user = User(
            name="Other",
            email="other@example.test",
            password_hash="not-a-real-password-hash",
        )
        self.category = Category(
            user_id=1,
            name="Alimentación",
            type="gasto",
            color="#0f9f92",
            icon="bi-basket",
        )
        self.session.add_all((self.owner, self.other_user))
        self.session.flush()
        self.category.user_id = self.owner.id
        self.session.add(self.category)
        self.session.commit()

    def tearDown(self) -> None:
        self.session.close()
        self.engine.dispose()

    def test_budget_totals_use_decimal_transactions_and_are_user_scoped(self) -> None:
        transaction = Transaction(
            user_id=self.owner.id,
            category_id=self.category.id,
            type="gasto",
            amount=Decimal("12.34"),
            description="Mercado",
            payment_method="efectivo",
            notes="Compra semanal",
            transaction_date=date(2026, 4, 12),
        )
        self.session.add(transaction)
        self.session.commit()

        payload = BudgetCreate(
            category_id=self.category.id,
            month_start=date(2026, 4, 1),
            amount=Decimal("100.00"),
        )
        result = create_budget(self.session, self.owner.id, payload)

        self.assertEqual(result["spent_amount"], Decimal("12.34"))
        self.assertEqual(result["remaining_amount"], Decimal("87.66"))
        self.assertEqual(list_budgets(self.session, self.other_user.id, date(2026, 4, 1)), [])

    def test_budget_rejects_duplicate_category_and_month(self) -> None:
        payload = BudgetCreate(
            category_id=self.category.id,
            month_start=date(2026, 4, 1),
            amount=Decimal("100.00"),
        )
        create_budget(self.session, self.owner.id, payload)

        with self.assertRaises(BudgetConflictError):
            create_budget(self.session, self.owner.id, payload)

    def test_budget_cannot_reference_another_users_category(self) -> None:
        payload = BudgetCreate(
            category_id=self.category.id,
            month_start=date(2026, 4, 1),
            amount=Decimal("100.00"),
        )

        with self.assertRaises(LookupError):
            create_budget(self.session, self.other_user.id, payload)

    def test_inactive_category_cannot_receive_new_transactions(self) -> None:
        self.category.is_active = False
        self.session.commit()
        payload = TransactionCreate(
            category_id=self.category.id,
            type="gasto",
            amount=Decimal("1.00"),
            transaction_date=date(2026, 4, 12),
        )

        with self.assertRaises(ValueError):
            create_transaction(self.session, self.owner.id, payload)

    def test_new_transaction_details_are_validated_and_normalized(self) -> None:
        payload = TransactionCreate(
            category_id=self.category.id,
            type="gasto",
            amount=Decimal("1.25"),
            description="   Almuerzo   ",
            payment_method="tarjeta_debito",
            notes="   Compra del día   ",
            transaction_date=date(2026, 4, 12),
        )

        transaction = create_transaction(self.session, self.owner.id, payload)

        self.assertEqual(transaction.description, "Almuerzo")
        self.assertEqual(transaction.payment_method, "tarjeta_debito")
        self.assertEqual(transaction.notes, "Compra del día")

    def test_income_can_be_created_updated_and_deleted_only_by_its_owner(self) -> None:
        category = Category(
            user_id=self.owner.id,
            name="Sueldo",
            type="ingreso",
            color="#0f9f92",
            icon="bi-cash-stack",
        )
        self.session.add(category)
        self.session.commit()
        payload = TransactionCreate(
            category_id=category.id,
            type="ingreso",
            amount=Decimal("2500.00"),
            description="Pago mensual",
            payment_method="transferencia",
            transaction_date=date(2026, 4, 30),
        )

        income = create_transaction(self.session, self.owner.id, payload)
        updated = update_transaction(
            self.session,
            self.owner.id,
            income.id,
            TransactionUpdate(amount=Decimal("2600.00")),
        )

        self.assertEqual(updated.type, "ingreso")
        self.assertEqual(updated.amount, Decimal("2600.00"))
        with self.assertRaises(LookupError):
            update_transaction(
                self.session,
                self.other_user.id,
                income.id,
                TransactionUpdate(amount=Decimal("1.00")),
            )
        with self.assertRaises(LookupError):
            delete_transaction(self.session, self.other_user.id, income.id)

        delete_transaction(self.session, self.owner.id, income.id)
        self.assertIsNone(get_transaction(self.session, self.owner.id, income.id))

    def test_dashboard_uses_user_scoped_totals_and_period_comparison(self) -> None:
        income_category = Category(
            user_id=self.owner.id,
            name="Sueldo",
            type="ingreso",
            color="#0f9f92",
            icon="bi-cash-stack",
        )
        self.session.add(income_category)
        self.session.flush()
        self.session.add_all(
            (
                Transaction(
                    user_id=self.owner.id,
                    category_id=income_category.id,
                    type="ingreso",
                    amount=Decimal("100.00"),
                    transaction_date=date(2026, 3, 10),
                ),
                Transaction(
                    user_id=self.owner.id,
                    category_id=self.category.id,
                    type="gasto",
                    amount=Decimal("40.00"),
                    transaction_date=date(2026, 3, 10),
                ),
                Transaction(
                    user_id=self.owner.id,
                    category_id=income_category.id,
                    type="ingreso",
                    amount=Decimal("200.00"),
                    transaction_date=date(2026, 4, 10),
                ),
                Transaction(
                    user_id=self.owner.id,
                    category_id=self.category.id,
                    type="gasto",
                    amount=Decimal("50.00"),
                    transaction_date=date(2026, 4, 10),
                ),
                Transaction(
                    user_id=self.other_user.id,
                    category_id=income_category.id,
                    type="ingreso",
                    amount=Decimal("999.00"),
                    transaction_date=date(2026, 4, 10),
                ),
            )
        )
        self.session.commit()

        result = dashboard_summary(
            self.session,
            self.owner.id,
            date_from=date(2026, 4, 1),
            date_to=date(2026, 4, 30),
        )

        self.assertEqual(result["totals"]["income"], "200.00")
        self.assertEqual(result["totals"]["expense"], "50.00")
        self.assertEqual(result["totals"]["balance"], "150.00")
        self.assertEqual(result["available_balance"], "210.00")
        self.assertEqual(result["comparison"]["previous"]["balance"], "60.00")
        self.assertEqual(result["comparison"]["change"]["balance"], "90.00")
        self.assertEqual(
            result["evolution"],
            [{
                "period": "2026-04",
                "ingreso": "200.00",
                "gasto": "50.00",
                "balance": "150.00",
            }],
        )
        self.assertEqual(
            result["expenses_by_category"][0]["color"],
            self.category.color,
        )

    def test_dashboard_month_filter_compares_with_the_previous_calendar_month(self) -> None:
        income_category = Category(
            user_id=self.owner.id,
            name="Sueldo",
            type="ingreso",
            color="#0f9f92",
            icon="bi-cash-stack",
        )
        self.session.add(income_category)
        self.session.flush()
        self.session.add_all(
            (
                Transaction(
                    user_id=self.owner.id,
                    category_id=income_category.id,
                    type="ingreso",
                    amount=Decimal("100.00"),
                    transaction_date=date(2026, 3, 1),
                ),
                Transaction(
                    user_id=self.owner.id,
                    category_id=income_category.id,
                    type="ingreso",
                    amount=Decimal("200.00"),
                    transaction_date=date(2026, 4, 10),
                ),
            )
        )
        self.session.commit()

        result = dashboard_summary(
            self.session,
            self.owner.id,
            date_from=date(2026, 4, 1),
            date_to=date(2026, 4, 30),
            period_type="month",
        )

        self.assertEqual(result["comparison"]["previous"]["income"], "100.00")
        self.assertEqual(
            result["comparison"]["period"],
            {"from": "2026-03-01", "to": "2026-03-31"},
        )

    def test_expense_income_category_flow_persists_across_sessions(self) -> None:
        with tempfile.TemporaryDirectory() as temp_dir:
            database_path = Path(temp_dir) / "financeflow-stage7.sqlite"
            engine = create_engine(
                f"sqlite:///{database_path}",
                connect_args={"check_same_thread": False},
            )
            Base.metadata.create_all(engine)

            session = Session(engine)
            owner = User(
                name="Persistence Owner",
                email="persistence@example.test",
                password_hash="not-a-real-password-hash",
            )
            session.add(owner)
            session.commit()
            session.refresh(owner)

            category = create_category(
                CategoryCreate(
                    name="QA Categoría",
                    type="gasto",
                    color="#123456",
                    icon="bi-cup-hot",
                ),
                session,
                owner,
            )
            expense = create_transaction(
                session,
                owner.id,
                TransactionCreate(
                    category_id=category.id,
                    type="gasto",
                    amount=Decimal("75.25"),
                    description="Gasto QA",
                    payment_method="tarjeta_debito",
                    notes="Prueba de persistencia",
                    transaction_date=date(2026, 4, 12),
                ),
            )
            expense = update_transaction(
                session,
                owner.id,
                expense.id,
                TransactionUpdate(
                    amount=Decimal("80.25"),
                    description="Gasto QA editado",
                ),
            )

            income_category = create_category(
                CategoryCreate(
                    name="QA Ingreso",
                    type="ingreso",
                    color="#abcdef",
                    icon="bi-cash-stack",
                ),
                session,
                owner,
            )
            income = create_transaction(
                session,
                owner.id,
                TransactionCreate(
                    category_id=income_category.id,
                    type="ingreso",
                    amount=Decimal("500.00"),
                    description="Ingreso QA",
                    payment_method="transferencia",
                    transaction_date=date(2026, 4, 15),
                ),
            )

            updated_category = update_category(
                category.id,
                CategoryUpdate(name="QA Categoría Editada"),
                session,
                owner,
            )
            self.assertEqual(updated_category.name, "QA Categoría Editada")
            owner_id = owner.id
            expense_id = expense.id
            income_id = income.id
            category_id = category.id
            income_category_id = income_category.id

            dashboard = dashboard_summary(
                session,
                owner.id,
                date_from=date(2026, 4, 1),
                date_to=date(2026, 4, 30),
            )
            self.assertEqual(dashboard["totals"]["income"], "500.00")
            self.assertEqual(dashboard["totals"]["expense"], "80.25")
            self.assertEqual(dashboard["totals"]["balance"], "419.75")

            session.close()

            reopened = Session(engine)
            persisted_expense = get_transaction(reopened, owner_id, expense_id)
            persisted_income = get_transaction(reopened, owner_id, income_id)
            persisted_category = reopened.get(Category, category_id)

            self.assertIsNotNone(persisted_expense)
            self.assertEqual(persisted_expense.amount, Decimal("80.25"))
            self.assertEqual(persisted_expense.description, "Gasto QA editado")
            self.assertIsNotNone(persisted_income)
            self.assertEqual(persisted_income.amount, Decimal("500.00"))
            self.assertEqual(persisted_category.name, "QA Categoría Editada")

            reopened_owner = reopened.get(User, owner_id)
            delete_transaction(reopened, owner_id, expense_id)
            delete_transaction(reopened, owner_id, income_id)
            delete_category(category_id, reopened, reopened_owner)
            delete_category(income_category_id, reopened, reopened_owner)
            reopened.commit()
            reopened.close()
            engine.dispose()
