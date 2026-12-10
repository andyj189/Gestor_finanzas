from datetime import date
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.database.connection import get_db
from app.models.user import User
from app.routers.auth import get_current_user
from app.schemas.transaction import (
    TransactionCreate,
    TransactionPage,
    TransactionRead,
    TransactionUpdate,
)
from app.services.transaction_service import (
    create_transaction,
    delete_transaction,
    get_transaction,
    list_transactions,
    update_transaction,
)


router = APIRouter(prefix="/api/transactions", tags=["transactions"])


@router.get("", response_model=TransactionPage)
def list_user_transactions(
    date_from: date | None = Query(default=None),
    date_to: date | None = Query(default=None),
    category_id: int | None = Query(default=None, gt=0),
    transaction_type: Literal["ingreso", "gasto"] | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    limit: int = Query(default=20, ge=1, le=100),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> TransactionPage:
    if date_from is not None and date_to is not None and date_from > date_to:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="La fecha inicial no puede ser posterior a la fecha final",
        )

    items, total = list_transactions(
        db=db,
        user_id=current_user.id,
        date_from=date_from,
        date_to=date_to,
        category_id=category_id,
        transaction_type=transaction_type,
        page=page,
        limit=limit,
    )
    pages = (total + limit - 1) // limit
    return TransactionPage(
        items=items,
        total=total,
        page=page,
        limit=limit,
        pages=pages,
    )


@router.post("", response_model=TransactionRead, status_code=status.HTTP_201_CREATED)
def create_user_transaction(
    payload: TransactionCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> object:
    try:
        return create_transaction(db, current_user.id, payload)
    except LookupError as error:
        raise HTTPException(status_code=404, detail=str(error))
    except ValueError as error:
        raise HTTPException(status_code=422, detail=str(error))


@router.get("/{transaction_id}", response_model=TransactionRead)
def get_user_transaction(
    transaction_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> object:
    transaction = get_transaction(db, current_user.id, transaction_id)
    if transaction is None:
        raise HTTPException(status_code=404, detail="Movimiento no encontrado")
    return transaction


@router.put("/{transaction_id}", response_model=TransactionRead)
def update_user_transaction(
    transaction_id: int,
    payload: TransactionUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> object:
    try:
        return update_transaction(db, current_user.id, transaction_id, payload)
    except LookupError as error:
        raise HTTPException(status_code=404, detail=str(error))
    except ValueError as error:
        raise HTTPException(status_code=422, detail=str(error))


@router.delete("/{transaction_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_user_transaction(
    transaction_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> None:
    try:
        delete_transaction(db, current_user.id, transaction_id)
    except LookupError as error:
        raise HTTPException(status_code=404, detail=str(error))
