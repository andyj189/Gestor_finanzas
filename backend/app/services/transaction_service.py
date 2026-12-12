from datetime import date

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.category import Category
from app.models.transaction import Transaction
from app.schemas.transaction import TransactionCreate, TransactionUpdate


def validate_category(
    db: Session,
    user_id: int,
    category_id: int,
    transaction_type: str,
    allow_inactive: bool = False,
) -> Category:
    category = db.scalar(
        select(Category).where(
            Category.id == category_id,
            (Category.user_id.is_(None)) | (Category.user_id == user_id),
        )
    )
    if category is None:
        raise LookupError("Categoría no encontrada")
    if category.type != transaction_type:
        raise ValueError("El tipo no coincide con la categoría")
    if not category.is_active and not allow_inactive:
        raise ValueError("La categoría está desactivada")
    return category


def create_transaction(
    db: Session,
    user_id: int,
    payload: TransactionCreate,
) -> Transaction:
    validate_category(db, user_id, payload.category_id, payload.type)
    transaction = Transaction(
        user_id=user_id,
        category_id=payload.category_id,
        type=payload.type,
        amount=payload.amount,
        description=payload.description,
        payment_method=payload.payment_method,
        notes=payload.notes,
        transaction_date=payload.transaction_date,
    )
    db.add(transaction)
    db.commit()
    db.refresh(transaction)
    return transaction


def get_transaction(db: Session, user_id: int, transaction_id: int) -> Transaction | None:
    return db.scalar(
        select(Transaction).where(
            Transaction.id == transaction_id,
            Transaction.user_id == user_id,
        )
    )


def list_transactions(
    db: Session,
    user_id: int,
    date_from: date | None,
    date_to: date | None,
    category_id: int | None,
    transaction_type: str | None,
    page: int,
    limit: int,
) -> tuple[list[Transaction], int]:
    statement = select(Transaction).where(Transaction.user_id == user_id)
    count_statement = select(func.count()).select_from(Transaction).where(
        Transaction.user_id == user_id
    )

    if date_from is not None:
        statement = statement.where(Transaction.transaction_date >= date_from)
        count_statement = count_statement.where(Transaction.transaction_date >= date_from)
    if date_to is not None:
        statement = statement.where(Transaction.transaction_date <= date_to)
        count_statement = count_statement.where(Transaction.transaction_date <= date_to)
    if category_id is not None:
        statement = statement.where(Transaction.category_id == category_id)
        count_statement = count_statement.where(Transaction.category_id == category_id)
    if transaction_type is not None:
        statement = statement.where(Transaction.type == transaction_type)
        count_statement = count_statement.where(Transaction.type == transaction_type)

    total = db.scalar(count_statement) or 0
    statement = statement.order_by(
        Transaction.transaction_date.desc(),
        Transaction.id.desc(),
    ).offset((page - 1) * limit).limit(limit)
    return list(db.scalars(statement).all()), total


def update_transaction(
    db: Session,
    user_id: int,
    transaction_id: int,
    payload: TransactionUpdate,
) -> Transaction:
    transaction = get_transaction(db, user_id, transaction_id)
    if transaction is None:
        raise LookupError("Movimiento no encontrado")

    new_category_id = (
        payload.category_id
        if payload.category_id is not None
        else transaction.category_id
    )
    new_type = payload.type if payload.type is not None else transaction.type
    validate_category(
        db,
        user_id,
        new_category_id,
        new_type,
        allow_inactive=new_category_id == transaction.category_id,
    )

    if payload.category_id is not None:
        transaction.category_id = payload.category_id
    if payload.type is not None:
        transaction.type = payload.type
    if payload.amount is not None:
        transaction.amount = payload.amount
    if payload.description is not None:
        transaction.description = payload.description
    if payload.payment_method is not None:
        transaction.payment_method = payload.payment_method
    if payload.notes is not None:
        transaction.notes = payload.notes
    if payload.transaction_date is not None:
        transaction.transaction_date = payload.transaction_date

    db.commit()
    db.refresh(transaction)
    return transaction


def delete_transaction(db: Session, user_id: int, transaction_id: int) -> None:
    transaction = get_transaction(db, user_id, transaction_id)
    if transaction is None:
        raise LookupError("Movimiento no encontrado")
    db.delete(transaction)
    db.commit()
