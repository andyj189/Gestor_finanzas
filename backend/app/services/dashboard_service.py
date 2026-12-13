from datetime import date, timedelta
from decimal import Decimal

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.budget import Budget
from app.models.category import Category
from app.models.goal import Goal, GoalContribution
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


def monthly_category_budgets(
    db: Session,
    user_id: int,
    month_start: date,
    month_end: date,
) -> list[dict]:
    categories = db.execute(
        select(Category.id, Category.name, Category.color, Category.is_active)
        .where(
            Category.type == "gasto",
            (Category.user_id.is_(None)) | (Category.user_id == user_id),
        )
        .order_by(Category.name)
    ).all()
    budgets = dict(
        db.execute(
            select(Budget.category_id, Budget.amount).where(
                Budget.user_id == user_id,
                Budget.month_start == month_start,
            )
        ).all()
    )
    expenses = {
        item["category_id"]: Decimal(item["total"])
        for item in grouped_category_totals(
            db, user_id, "gasto", month_start, month_end
        )
    }
    total_expenses = sum(expenses.values(), Decimal("0.00"))

    results = []
    for category_id, name, color, is_active in categories:
        spent = expenses.get(category_id, Decimal("0.00"))
        budget = budgets.get(category_id)
        if not is_active and spent == 0 and budget is None:
            continue

        remaining = budget - spent if budget is not None else None
        used_percentage = (
            spent / budget * Decimal("100") if budget is not None else None
        )
        expense_share = (
            spent / total_expenses * Decimal("100")
            if total_expenses > 0
            else Decimal("0")
        )
        results.append({
            "category_id": category_id,
            "name": name,
            "color": color,
            "spent": decimal_text(spent),
            "budget": decimal_text(budget) if budget is not None else None,
            "remaining": decimal_text(remaining) if remaining is not None else None,
            "used_percentage": (
                decimal_text(used_percentage)
                if used_percentage is not None
                else None
            ),
            "expense_share": decimal_text(expense_share),
        })
    return results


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


def savings_total(
    db: Session,
    user_id: int,
    date_from: date,
    date_to: date,
) -> Decimal:
    value = db.scalar(
        select(func.coalesce(func.sum(GoalContribution.amount), 0))
        .join(Goal, Goal.id == GoalContribution.goal_id)
        .where(
            Goal.user_id == user_id,
            GoalContribution.contribution_date >= date_from,
            GoalContribution.contribution_date < date_to,
        )
    )
    return Decimal(str(value or 0))


def all_time_savings(db: Session, user_id: int) -> Decimal:
    value = db.scalar(
        select(func.coalesce(func.sum(GoalContribution.amount), 0))
        .join(Goal, Goal.id == GoalContribution.goal_id)
        .where(Goal.user_id == user_id)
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
    savings = savings_total(db, user_id, period_start, period_end)
    available = income - expense - savings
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
            - all_time_savings(db, user_id)
        ),
        "allocation": {
            "income": decimal_text(income),
            "expense": decimal_text(expense),
            "savings": decimal_text(savings),
            "available": decimal_text(max(available, Decimal("0.00"))),
        },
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
        "monthly_category_budgets": monthly_category_budgets(
            db, user_id, current_start, current_end
        ),
        "income_by_category": grouped_category_totals(
            db, user_id, "ingreso", period_start, period_end
        ),
        "evolution": monthly_evolution(db, user_id, period_start, period_end),
    }
