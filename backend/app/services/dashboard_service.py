from datetime import date, timedelta
from decimal import Decimal

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.category import Category
from app.models.transaction import Transaction


def decimal_text(value: object) -> str:
    if value is None:
        return "0.00"
    return format(Decimal(str(value)), ".2f")


def first_day_of_month(value: date) -> date:
    return value.replace(day=1)


def first_day_of_next_month(value: date) -> date:
    if value.month == 12:
        return value.replace(year=value.year + 1, month=1, day=1)
    return value.replace(month=value.month + 1, day=1)


def first_day_of_previous_month(value: date) -> date:
    if value.month == 1:
        return value.replace(year=value.year - 1, month=12, day=1)
    return value.replace(month=value.month - 1, day=1)


def shift_month(value: date, months: int) -> date:
    month_index = value.year * 12 + value.month - 1 + months
    return date(month_index // 12, month_index % 12 + 1, 1)


def period_total(
    db: Session,
    user_id: int,
    transaction_type: str,
    date_from: date,
    date_to: date,
) -> Decimal:
    value = db.scalar(
        select(func.coalesce(func.sum(Transaction.amount), 0)).where(
            Transaction.user_id == user_id,
            Transaction.type == transaction_type,
            Transaction.transaction_date >= date_from,
            Transaction.transaction_date < date_to,
        )
    )
    return Decimal(str(value or 0))


def grouped_category_totals(
    db: Session,
    user_id: int,
    transaction_type: str,
    date_from: date,
    date_to: date,
) -> list[dict]:
    statement = (
        select(
            Category.id,
            Category.name,
            Category.color,
            func.sum(Transaction.amount),
        )
        .join(Category, Category.id == Transaction.category_id)
        .where(
            Transaction.user_id == user_id,
            Transaction.type == transaction_type,
            Transaction.transaction_date >= date_from,
            Transaction.transaction_date < date_to,
        )
        .group_by(Category.id, Category.name)
        .order_by(func.sum(Transaction.amount).desc())
    )
    return [
        {
            "category_id": category_id,
            "name": name,
            "color": color,
            "total": decimal_text(total),
        }
        for category_id, name, color, total in db.execute(statement).all()
    ]


def monthly_evolution(
    db: Session,
    user_id: int,
    date_from: date,
    date_to: date,
) -> list[dict]:
    statement = (
        select(
            Transaction.transaction_date,
            Transaction.type,
            func.sum(Transaction.amount),
        )
        .where(
            Transaction.user_id == user_id,
            Transaction.transaction_date >= date_from,
            Transaction.transaction_date < date_to,
        )
        .group_by(Transaction.transaction_date, Transaction.type)
        .order_by(Transaction.transaction_date)
    )

    evolution: dict[str, dict] = {}
    current_month = first_day_of_month(date_from)
    while current_month < date_to:
        period = current_month.strftime("%Y-%m")
        evolution[period] = {
            "period": period,
            "ingreso": "0.00",
            "gasto": "0.00",
            "balance": "0.00",
        }
        current_month = first_day_of_next_month(current_month)

    for transaction_date, transaction_type, total in db.execute(statement).all():
        row = evolution[transaction_date.strftime("%Y-%m")]
        row[transaction_type] = decimal_text(total)

    for row in evolution.values():
        row["balance"] = decimal_text(
            Decimal(row["ingreso"]) - Decimal(row["gasto"])
        )
    return list(evolution.values())


def all_time_total(db: Session, user_id: int, transaction_type: str) -> Decimal:
    value = db.scalar(
        select(func.coalesce(func.sum(Transaction.amount), 0)).where(
            Transaction.user_id == user_id,
            Transaction.type == transaction_type,
        )
    )
    return Decimal(str(value or 0))


def dashboard_summary(
    db: Session,
    user_id: int,
    date_from: date | None = None,
    date_to: date | None = None,
    period_type: str | None = None,
) -> dict:
    today = date.today()
    current_start = first_day_of_month(today)
    current_end = first_day_of_next_month(today)

    previous_start = first_day_of_previous_month(current_start)
    previous_end = current_start

    period_start = date_from or current_start
    period_end = (date_to + timedelta(days=1)) if date_to is not None else current_end

    income = period_total(db, user_id, "ingreso", period_start, period_end)
    expense = period_total(db, user_id, "gasto", period_start, period_end)
    if period_type == "month":
        comparison_end = first_day_of_month(period_start)
        comparison_start = first_day_of_previous_month(comparison_end)
    elif period_type is None and date_from is None and date_to is None:
        comparison_start = previous_start
        comparison_end = previous_end
    elif period_type == "three-months":
        comparison_start = shift_month(period_start, -3)
        comparison_end = period_start
    elif period_type == "year":
        comparison_start = date(period_start.year - 1, 1, 1)
        comparison_end = period_start
    else:
        period_length = period_end - period_start
        comparison_start = period_start - period_length
        comparison_end = period_start

    previous_period_income = period_total(
        db, user_id, "ingreso", comparison_start, comparison_end
    )
    previous_period_expense = period_total(
        db, user_id, "gasto", comparison_start, comparison_end
    )
    previous_period_balance = previous_period_income - previous_period_expense

    current_income = period_total(db, user_id, "ingreso", current_start, current_end)
    current_expense = period_total(db, user_id, "gasto", current_start, current_end)
    previous_income = period_total(db, user_id, "ingreso", previous_start, previous_end)
    previous_expense = period_total(db, user_id, "gasto", previous_start, previous_end)

    return {
        "period": {
            "from": period_start.isoformat(),
            "to": (period_end - timedelta(days=1)).isoformat(),
        },
        "totals": {
            "income": decimal_text(income),
            "expense": decimal_text(expense),
            "balance": decimal_text(income - expense),
        },
        "available_balance": decimal_text(
            all_time_total(db, user_id, "ingreso")
            - all_time_total(db, user_id, "gasto")
        ),
        "comparison": {
            "period": {
                "from": comparison_start.isoformat(),
                "to": (comparison_end - timedelta(days=1)).isoformat(),
            },
            "previous": {
                "income": decimal_text(previous_period_income),
                "expense": decimal_text(previous_period_expense),
                "balance": decimal_text(previous_period_balance),
            },
            "change": {
                "income": decimal_text(income - previous_period_income),
                "expense": decimal_text(expense - previous_period_expense),
                "balance": decimal_text(
                    (income - expense) - previous_period_balance
                ),
            },
        },
        "current_month": {
            "income": decimal_text(current_income),
            "expense": decimal_text(current_expense),
            "balance": decimal_text(current_income - current_expense),
        },
        "previous_month": {
            "income": decimal_text(previous_income),
            "expense": decimal_text(previous_expense),
            "balance": decimal_text(previous_income - previous_expense),
        },
        "expenses_by_category": grouped_category_totals(
            db, user_id, "gasto", period_start, period_end
        ),
        "income_by_category": grouped_category_totals(
            db, user_id, "ingreso", period_start, period_end
        ),
        "evolution": monthly_evolution(db, user_id, period_start, period_end),
    }
