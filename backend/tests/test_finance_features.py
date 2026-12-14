import unittest
from datetime import date
from decimal import Decimal
from io import BytesIO
import tempfile
from pathlib import Path

from openpyxl import load_workbook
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
from app.schemas.goal import GoalCreate, GoalContributionCreate, GoalUpdate
from app.schemas.user import PasswordUpdate, UserUpdate
from app.schemas.transaction import TransactionCreate, TransactionUpdate
from app.core.security import get_password_hash, verify_password
from app.routers.auth import change_password, update_profile
from app.routers.dashboard import export_excel_report, export_pdf_report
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
from app.services.goal_service import (
    add_goal_contribution,
    create_goal,
    delete_goal,
    update_goal,
)
from app.services.report_export_service import build_excel_report, build_pdf_report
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

    def test_goal_create_contribution_edit_and_delete(self) -> None:
        goal = create_goal(
            self.session,
            self.owner.id,
            GoalCreate(
                name="Viaje",
                description="Fondo de viaje",
                target_amount=Decimal("1000.00"),
                deadline=date(2026, 12, 31),
            ),
        )

        goal, contribution = add_goal_contribution(
            self.session,
            self.owner.id,
            goal.id,
            GoalContributionCreate(
                amount=Decimal("250.00"),
                contribution_date=date(2026, 4, 10),
                description="Ahorro inicial",
            ),
        )
        self.assertEqual(contribution.amount, Decimal("250.00"))
        self.assertEqual(goal.current_amount, Decimal("250.00"))

        updated = update_goal(
            self.session,
            self.owner.id,
            goal.id,
            GoalUpdate(name="Viaje familiar", target_amount=Decimal("800.00")),
        )
        self.assertEqual(updated.name, "Viaje familiar")
        self.assertEqual(updated.status, "activa")

        with self.assertRaises(ValueError):
            add_goal_contribution(
                self.session,
                self.owner.id,
                goal.id,
                GoalContributionCreate(
                    amount=Decimal("800.00"),
                    contribution_date=date(2026, 4, 11),
                ),
            )

        delete_goal(self.session, self.owner.id, goal.id)
        self.assertIsNone(self.session.get(Goal, goal.id))

    def test_goal_initial_savings_is_recorded_for_period_reports(self) -> None:
        goal = create_goal(
            self.session,
            self.owner.id,
            GoalCreate(
                name="Fondo de emergencia",
                target_amount=Decimal("500.00"),
                initial_amount=Decimal("125.00"),
                initial_contribution_date=date(2026, 4, 10),
            ),
        )

        self.assertEqual(goal.current_amount, Decimal("125.00"))
        self.assertEqual(goal.status, "activa")
        result = dashboard_summary(
            self.session,
            self.owner.id,
            date_from=date(2026, 4, 1),
            date_to=date(2026, 4, 30),
        )
        outside_period = dashboard_summary(
            self.session,
            self.owner.id,
            date_from=date(2026, 5, 1),
            date_to=date(2026, 5, 31),
        )
        self.assertEqual(result["allocation"]["savings"], "125.00")
        self.assertEqual(outside_period["allocation"]["savings"], "0.00")

    def test_goal_initial_savings_cannot_exceed_target(self) -> None:
        with self.assertRaises(ValueError):
            GoalCreate(
                name="Fondo de emergencia",
                target_amount=Decimal("100.00"),
                initial_amount=Decimal("100.01"),
            )

    def test_report_exports_include_period_totals_and_savings_goals(self) -> None:
        goal = create_goal(
            self.session,
            self.owner.id,
            GoalCreate(
                name="Viaje",
                target_amount=Decimal("1000.00"),
                initial_amount=Decimal("250.00"),
                initial_contribution_date=date(2026, 4, 10),
            ),
        )
        summary = dashboard_summary(
            self.session,
            self.owner.id,
            date_from=date(2026, 4, 1),
            date_to=date(2026, 4, 30),
        )

        excel = build_excel_report(summary, [goal])
        workbook = load_workbook(BytesIO(excel), read_only=True, data_only=True)
        self.assertEqual(
            workbook.sheetnames,
            ["Resumen", "Gastos por categoría", "Evolución", "Metas de ahorro"],
        )
        self.assertEqual(workbook["Resumen"]["B7"].value, Decimal("250.00"))
        self.assertEqual(workbook["Metas de ahorro"]["A2"].value, "Viaje")
        workbook.close()

        pdf = build_pdf_report(summary, [goal])
        self.assertTrue(pdf.startswith(b"%PDF-"))
        self.assertGreater(len(pdf), 1000)

        excel_response = export_excel_report(
            date_from=date(2026, 4, 1),
            date_to=date(2026, 4, 30),
            period="custom",
            db=self.session,
            current_user=self.owner,
        )
        pdf_response = export_pdf_report(
            date_from=date(2026, 4, 1),
            date_to=date(2026, 4, 30),
            period="custom",
            db=self.session,
            current_user=self.owner,
        )
        self.assertIn(".xlsx", excel_response.headers["content-disposition"])
        self.assertEqual(pdf_response.media_type, "application/pdf")

    def test_dashboard_allocation_counts_expenses_savings_and_available(self) -> None:
        income_category = Category(
            user_id=self.owner.id,
            name="Sueldo",
            type="ingreso",
            color="#0f9f92",
            icon="bi-cash-stack",
        )
        self.session.add(income_category)
        self.session.flush()
        goal = Goal(
            user_id=self.owner.id,
            name="Emergencia",
            description="Fondo",
            target_amount=Decimal("300.00"),
            current_amount=Decimal("100.00"),
            status="activa",
        )
        self.session.add(goal)
        self.session.flush()
        self.session.add_all((
            Transaction(
                user_id=self.owner.id,
                category_id=income_category.id,
                type="ingreso",
                amount=Decimal("1000.00"),
                description="Pago",
                transaction_date=date(2026, 4, 5),
            ),
            Transaction(
                user_id=self.owner.id,
                category_id=self.category.id,
                type="gasto",
                amount=Decimal("300.00"),
                description="Servicios",
                transaction_date=date(2026, 4, 6),
            ),
            GoalContribution(
                goal_id=goal.id,
                amount=Decimal("100.00"),
                contribution_date=date(2026, 4, 7),
                description="Ahorro mensual",
            ),
            GoalContribution(
                goal_id=goal.id,
                amount=Decimal("50.00"),
                contribution_date=date(2026, 3, 7),
                description="Ahorro anterior",
            ),
        ))
        goal.current_amount = Decimal("150.00")
        self.session.commit()

        result = dashboard_summary(
            self.session,
            self.owner.id,
            date_from=date(2026, 4, 1),
            date_to=date(2026, 4, 30),
        )

        self.assertEqual(result["allocation"], {
            "income": "1000.00",
            "expense": "300.00",
            "savings": "100.00",
            "available": "600.00",
        })
        self.assertEqual(result["available_balance"], "550.00")

    def test_dashboard_shows_monthly_category_budget_percentage_and_remaining(self) -> None:
        today = date.today()
        month_start = today.replace(day=1)
        transport = Category(
            user_id=self.owner.id,
            name="Transporte",
            type="gasto",
            color="#2563eb",
            icon="bi-bus-front",
        )
        self.session.add(transport)
        self.session.flush()
        self.session.add_all((
            Budget(
                user_id=self.owner.id,
                category_id=self.category.id,
                month_start=month_start,
                amount=Decimal("100.00"),
            ),
            Transaction(
                user_id=self.owner.id,
                category_id=self.category.id,
                type="gasto",
                amount=Decimal("40.00"),
                description="Compra de alimentos",
                transaction_date=today,
            ),
            Transaction(
                user_id=self.owner.id,
                category_id=transport.id,
                type="gasto",
                amount=Decimal("15.00"),
                description="Pasaje",
                transaction_date=today,
            ),
        ))
        self.session.commit()

        result = dashboard_summary(self.session, self.owner.id)
        categories = {
            item["category_id"]: item
            for item in result["monthly_category_budgets"]
        }

        self.assertEqual(categories[self.category.id]["spent"], "40.00")
        self.assertEqual(categories[self.category.id]["budget"], "100.00")
        self.assertEqual(categories[self.category.id]["remaining"], "60.00")
        self.assertEqual(categories[self.category.id]["used_percentage"], "40.00")
        self.assertEqual(categories[self.category.id]["expense_share"], "72.73")
        self.assertEqual(categories[transport.id]["spent"], "15.00")
        self.assertIsNone(categories[transport.id]["budget"])
        self.assertIsNone(categories[transport.id]["remaining"])

    def test_profile_and_password_updates_are_persisted(self) -> None:
        self.owner.password_hash = get_password_hash("Password123!")
        self.session.commit()

        updated = update_profile(
            UserUpdate(name="Nueva Persona", email="nueva@example.com"),
            self.session,
            self.owner,
        )
        self.assertEqual(updated.name, "Nueva Persona")
        self.assertEqual(updated.email, "nueva@example.com")

        change_password(
            PasswordUpdate(
                current_password="Password123!",
                new_password="NuevaClave123!",
            ),
            self.session,
            self.owner,
        )
        self.session.refresh(self.owner)
        self.assertTrue(verify_password("NuevaClave123!", self.owner.password_hash))

    def test_linked_category_is_deactivated_instead_of_deleted(self) -> None:
        transaction = Transaction(
            user_id=self.owner.id,
            category_id=self.category.id,
            type="gasto",
            amount=Decimal("10.00"),
            description="Compra",
            transaction_date=date(2026, 4, 10),
        )
        self.session.add(transaction)
        self.session.commit()

        delete_category(self.category.id, self.session, self.owner)
        self.session.refresh(self.category)

        self.assertFalse(self.category.is_active)
        self.assertIsNotNone(self.session.get(Category, self.category.id))
