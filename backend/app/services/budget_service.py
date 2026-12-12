from datetime import date
from decimal import Decimal

from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models.budget import Budget
from app.models.category import Category
from app.models.transaction import Transaction
from app.schemas.budget import BudgetCreate, BudgetUpdate


class BudgetConflictError(ValueError):
    pass


def _validate_expense_category(
    db: Session,
    user_id: int,
    category_id: int,
    allow_inactive: bool = False,
) -> None:
    statement = select(Category).where(
        Category.id == category_id,
        Category.type == "gasto",
        (Category.user_id.is_(None)) | (Category.user_id == user_id),
    )
    if not allow_inactive:
        statement = statement.where(Category.is_active.is_(True))
    category = db.scalar(statement)
    if category is None:
        raise LookupError("Selecciona una categoría de gasto activa")


def _next_month(month_start: date) -> date:
    if month_start.month == 12:
        return month_start.replace(year=month_start.year + 1, month=1)
    return month_start.replace(month=month_start.month + 1)


def _to_budget_read(db: Session, user_id: int, budget: Budget) -> dict:
    month_end = _next_month(budget.month_start)
    spent = db.scalar(
        select(func.coalesce(func.sum(Transaction.amount), 0)).where(
            Transaction.user_id == user_id,
            Transaction.category_id == budget.category_id,
            Transaction.type == "gasto",
            Transaction.transaction_date >= budget.month_start,
            Transaction.transaction_date < month_end,
        )
    )
    spent_amount = Decimal(str(spent or 0))
    return {
        "id": budget.id,
        "user_id": budget.user_id,
        "category_id": budget.category_id,
        "month_start": budget.month_start,
        "amount": budget.amount,
        "spent_amount": spent_amount,
        "remaining_amount": budget.amount - spent_amount,
        "created_at": budget.created_at,
        "updated_at": budget.updated_at,
    }


def list_budgets(
    db: Session,
    user_id: int,
    month_start: date | None,
) -> list[dict]:
    statement = select(Budget).where(Budget.user_id == user_id)
    if month_start is not None:
        statement = statement.where(Budget.month_start == month_start)
    budgets = db.scalars(
        statement.order_by(Budget.month_start.desc(), Budget.category_id)
    ).all()
    return [_to_budget_read(db, user_id, budget) for budget in budgets]


def get_budget(db: Session, user_id: int, budget_id: int) -> Budget | None:
    return db.scalar(
        select(Budget).where(
            Budget.id == budget_id,
            Budget.user_id == user_id,
        )
    )


def create_budget(db: Session, user_id: int, payload: BudgetCreate) -> dict:
    _validate_expense_category(db, user_id, payload.category_id)
    duplicate = db.scalar(
        select(Budget.id).where(
            Budget.user_id == user_id,
            Budget.category_id == payload.category_id,
            Budget.month_start == payload.month_start,
        )
    )
    if duplicate is not None:
        raise BudgetConflictError("Ya existe un presupuesto para esa categoría y mes")

    budget = Budget(
        user_id=user_id,
        category_id=payload.category_id,
        month_start=payload.month_start,
        amount=payload.amount,
    )
    db.add(budget)
    try:
        db.commit()
    except IntegrityError as error:
        db.rollback()
        raise BudgetConflictError(
            "Ya existe un presupuesto para esa categoría y mes"
        ) from error
    db.refresh(budget)
    return _to_budget_read(db, user_id, budget)


def update_budget(
    db: Session,
    user_id: int,
    budget_id: int,
    payload: BudgetUpdate,
) -> dict:
    budget = get_budget(db, user_id, budget_id)
    if budget is None:
        raise LookupError("Presupuesto no encontrado")

    category_id = payload.category_id or budget.category_id
    month_start = payload.month_start or budget.month_start
    _validate_expense_category(
        db,
        user_id,
        category_id,
        allow_inactive=category_id == budget.category_id,
    )

    duplicate = db.scalar(
        select(Budget.id).where(
            Budget.id != budget_id,
            Budget.user_id == user_id,
            Budget.category_id == category_id,
            Budget.month_start == month_start,
        )
    )
    if duplicate is not None:
        raise BudgetConflictError("Ya existe un presupuesto para esa categoría y mes")

    if payload.category_id is not None:
        budget.category_id = payload.category_id
    if payload.month_start is not None:
        budget.month_start = payload.month_start
    if payload.amount is not None:
        budget.amount = payload.amount

    try:
        db.commit()
    except IntegrityError as error:
        db.rollback()
        raise BudgetConflictError(
            "Ya existe un presupuesto para esa categoría y mes"
        ) from error
    db.refresh(budget)
    return _to_budget_read(db, user_id, budget)


def delete_budget(db: Session, user_id: int, budget_id: int) -> None:
    budget = get_budget(db, user_id, budget_id)
    if budget is None:
        raise LookupError("Presupuesto no encontrado")
    db.delete(budget)
    db.commit()
