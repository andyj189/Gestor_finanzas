import unittest
from datetime import date
from decimal import Decimal

from fastapi import HTTPException
from sqlalchemy import create_engine, text
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.database.base import Base
from app.models.category import Category
from app.models.transaction import Transaction
from app.models.user import User
from app.routers.categories import (
    create_category,
    delete_category,
    list_categories,
    update_category,
)
from app.schemas.category import CategoryCreate, CategoryUpdate
from app.schemas.transaction import TransactionCreate, TransactionUpdate
from app.services.dashboard_service import period_total
from app.services.transaction_service import (
    create_transaction,
    delete_transaction,
    get_transaction,
    list_transactions,
    update_transaction,
)


class CategoryAndExpenseTests(unittest.TestCase):
    def setUp(self) -> None:
        self.engine = create_engine(
            "sqlite://",
            connect_args={"check_same_thread": False},
            poolclass=StaticPool,
        )
        Base.metadata.create_all(self.engine)
        self.session_factory = sessionmaker(bind=self.engine, expire_on_commit=False)
        self.db: Session = self.session_factory()
        self.user = self.create_user("owner@example.com")
        self.other_user = self.create_user("other@example.com")

    def tearDown(self) -> None:
        self.db.close()
        Base.metadata.drop_all(self.engine)
        self.engine.dispose()

    def create_user(self, email: str) -> User:
        user = User(name="Test User", email=email, password_hash="test-hash")
        self.db.add(user)
        self.db.commit()
        self.db.refresh(user)
        return user

    def create_custom_category(self, name: str = "Café") -> Category:
        return create_category(
            CategoryCreate(
                name=name,
                type="gasto",
                color="#aabbcc",
                icon="bi-cup-hot",
            ),
            self.db,
            self.user,
        )

    def test_default_categories_are_seeded_once(self) -> None:
        first = list_categories(None, False, self.db, self.user)
        second = list_categories(None, False, self.db, self.user)
        names = {category.name for category in second if category.type == "gasto"}
        income_names = {category.name for category in second if category.type == "ingreso"}

        self.assertEqual(len(first), len(second))
        self.assertTrue({
            "Alimentación",
            "Comida y restaurantes",
            "Alquiler de habitación",
            "Servicios básicos",
            "Agua",
            "Electricidad",
            "Internet",
            "Transporte",
            "Combustible",
            "Salud",
            "Educación",
            "Entretenimiento",
            "Ropa y accesorios",
            "Compras personales",
            "Suscripciones",
            "Deudas y préstamos",
            "Mascotas",
            "Otros gastos",
        }.issubset(names))
        self.assertTrue({
            "Sueldo",
            "Trabajo independiente",
            "Negocios",
            "Bonificaciones",
            "Otros ingresos",
        }.issubset(income_names))

    def test_category_edit_deactivation_and_safe_delete(self) -> None:
        category = self.create_custom_category()
        updated = update_category(
            category.id,
            CategoryUpdate(name="Cafetería", color="#123456", icon="bi-cup-hot"),
            self.db,
            self.user,
        )
        self.assertEqual(updated.name, "Cafetería")
        self.assertEqual(updated.color, "#123456")

        expense = create_transaction(
            self.db,
            self.user.id,
            TransactionCreate(
                category_id=category.id,
                type="gasto",
                amount=Decimal("12.34"),
                description="Café",
                transaction_date=date(2026, 12, 1),
            ),
        )
        delete_category(category.id, self.db, self.user)
        self.db.refresh(category)

        active = list_categories("gasto", False, self.db, self.user)
        including_inactive = list_categories("gasto", True, self.db, self.user)
        self.assertFalse(category.is_active)
        self.assertNotIn(category.id, {item.id for item in active})
        self.assertIn(category.id, {item.id for item in including_inactive})
        self.assertIsNotNone(self.db.get(Transaction, expense.id))

        with self.assertRaises(HTTPException) as error:
            update_category(
                category.id,
                CategoryUpdate(type="ingreso"),
                self.db,
                self.user,
            )
        self.assertEqual(error.exception.status_code, 409)

    def test_unlinked_custom_category_can_be_deleted(self) -> None:
        category = self.create_custom_category()
        delete_category(category.id, self.db, self.user)
        self.assertIsNone(self.db.get(Category, category.id))

    def test_category_with_budget_is_deactivated_and_cannot_change_type(self) -> None:
        category = self.create_custom_category()
        self.db.execute(
            text("CREATE TABLE budgets (id INTEGER PRIMARY KEY, category_id INTEGER)")
        )
        self.db.execute(
            text("INSERT INTO budgets (category_id) VALUES (:category_id)"),
            {"category_id": category.id},
        )
        self.db.commit()

        with self.assertRaises(HTTPException) as error:
            update_category(
                category.id,
                CategoryUpdate(type="ingreso"),
                self.db,
                self.user,
            )
        self.assertEqual(error.exception.status_code, 409)

        delete_category(category.id, self.db, self.user)
        self.db.refresh(category)
        self.assertFalse(category.is_active)

    def test_category_operations_are_scoped_to_owner(self) -> None:
        category = self.create_custom_category()

        with self.assertRaises(HTTPException) as update_error:
            update_category(
                category.id,
                CategoryUpdate(name="Acceso ajeno"),
                self.db,
                self.other_user,
            )
        self.assertEqual(update_error.exception.status_code, 404)

        with self.assertRaises(HTTPException) as delete_error:
            delete_category(category.id, self.db, self.other_user)
        self.assertEqual(delete_error.exception.status_code, 404)
        self.assertIsNotNone(self.db.get(Category, category.id))

    def test_expense_crud_preserves_decimal_and_scopes_user(self) -> None:
        category = self.create_custom_category()
        expense = create_transaction(
            self.db,
            self.user.id,
            TransactionCreate(
                category_id=category.id,
                type="gasto",
                amount=Decimal("123.45"),
                description="Compra",
                transaction_date=date(2026, 12, 2),
                payment_method="tarjeta_debito",
                notes="Primera nota",
            ),
        )
        self.assertEqual(expense.amount, Decimal("123.45"))
        self.assertEqual(expense.payment_method, "tarjeta_debito")
        self.assertEqual(expense.notes, "Primera nota")

        changed = update_transaction(
            self.db,
            self.user.id,
            expense.id,
            TransactionUpdate(
                amount=Decimal("123.40"),
                description="Compra editada",
                payment_method="efectivo",
                notes="Nota actualizada",
            ),
        )
        self.assertEqual(changed.amount, Decimal("123.40"))
        self.assertEqual(changed.description, "Compra editada")
        self.assertEqual(changed.payment_method, "efectivo")
        self.assertEqual(changed.notes, "Nota actualizada")

        self.assertIsNone(get_transaction(self.db, self.other_user.id, expense.id))
        with self.assertRaises(LookupError):
            update_transaction(
                self.db,
                self.other_user.id,
                expense.id,
                TransactionUpdate(description="Acceso ajeno"),
            )
        with self.assertRaises(LookupError):
            delete_transaction(self.db, self.other_user.id, expense.id)

        delete_transaction(self.db, self.user.id, expense.id)
        self.assertIsNone(get_transaction(self.db, self.user.id, expense.id))

    def test_custom_income_category_and_income_crud(self) -> None:
        category = create_category(
            CategoryCreate(
                name="Consultoría",
                type="ingreso",
                color="#168a77",
                icon="bi-briefcase",
            ),
            self.db,
            self.user,
        )
        income = create_transaction(
            self.db,
            self.user.id,
            TransactionCreate(
                category_id=category.id,
                type="ingreso",
                amount=Decimal("2500.10"),
                description="Servicio profesional",
                transaction_date=date(2026, 12, 11),
            ),
        )
        self.assertEqual(income.amount, Decimal("2500.10"))
        self.assertEqual(income.type, "ingreso")
        period_start = date(2026, 1, 1)
        period_end = date(2027, 1, 1)
        self.assertEqual(
            period_total(self.db, self.user.id, "ingreso", period_start, period_end),
            Decimal("2500.10"),
        )

        updated = update_transaction(
            self.db,
            self.user.id,
            income.id,
            TransactionUpdate(
                amount=Decimal("2600.25"),
                description="Servicio actualizado",
            ),
        )
        self.assertEqual(updated.amount, Decimal("2600.25"))
        self.assertEqual(
            period_total(self.db, self.user.id, "ingreso", period_start, period_end),
            Decimal("2600.25"),
        )

        items, total = list_transactions(
            self.db,
            self.user.id,
            date_from=None,
            date_to=None,
            category_id=category.id,
            transaction_type="ingreso",
            page=1,
            limit=100,
        )
        self.assertEqual(total, 1)
        self.assertEqual(items[0].id, income.id)

        delete_transaction(self.db, self.user.id, income.id)
        self.assertIsNone(get_transaction(self.db, self.user.id, income.id))
        self.assertEqual(
            period_total(self.db, self.user.id, "ingreso", period_start, period_end),
            Decimal("0"),
        )

    def test_inactive_category_rejects_new_expense_but_allows_editing_history(self) -> None:
        category = self.create_custom_category()
        expense = create_transaction(
            self.db,
            self.user.id,
            TransactionCreate(
                category_id=category.id,
                type="gasto",
                amount=Decimal("20.00"),
                description="Movimiento anterior",
                transaction_date=date(2026, 12, 3),
            ),
        )
        category.is_active = False
        self.db.commit()

        with self.assertRaises(ValueError):
            create_transaction(
                self.db,
                self.user.id,
                TransactionCreate(
                    category_id=category.id,
                    type="gasto",
                    amount=Decimal("5.00"),
                    description="Nuevo movimiento",
                    transaction_date=date(2026, 12, 4),
                ),
            )

        updated = update_transaction(
            self.db,
            self.user.id,
            expense.id,
            TransactionUpdate(notes="Se conserva el historial"),
        )
        self.assertEqual(updated.notes, "Se conserva el historial")


if __name__ == "__main__":
    unittest.main()
