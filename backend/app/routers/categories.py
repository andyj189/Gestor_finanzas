from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.database.connection import get_db
from app.models.category import Category
from app.models.transaction import Transaction
from app.models.user import User
from app.routers.auth import get_current_user
from app.schemas.category import CategoryCreate, CategoryRead, CategoryUpdate


router = APIRouter(prefix="/api/categories", tags=["categories"])

DEFAULT_CATEGORIES = (
    ("Salario", "ingreso"),
    ("Ventas", "ingreso"),
    ("Inversiones", "ingreso"),
    ("Otros ingresos", "ingreso"),
    ("Alimentación", "gasto"),
    ("Vivienda", "gasto"),
    ("Transporte", "gasto"),
    ("Servicios", "gasto"),
    ("Salud", "gasto"),
    ("Entretenimiento", "gasto"),
)


def ensure_default_categories(db: Session) -> None:
    for name, category_type in DEFAULT_CATEGORIES:
        existing = db.scalar(
            select(Category).where(
                Category.user_id.is_(None),
                Category.name == name,
                Category.type == category_type,
            )
        )
        if existing is None:
            db.add(Category(name=name, type=category_type, user_id=None))
    db.commit()


@router.get("", response_model=list[CategoryRead])
def list_categories(
    category_type: Literal["ingreso", "gasto"] | None = Query(default=None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> list[Category]:
    ensure_default_categories(db)
    statement = select(Category).where(
        or_(Category.user_id.is_(None), Category.user_id == current_user.id)
    )
    if category_type is not None:
        statement = statement.where(Category.type == category_type)
    statement = statement.order_by(Category.type, Category.name)
    return list(db.scalars(statement).all())


@router.post("", response_model=CategoryRead, status_code=status.HTTP_201_CREATED)
def create_category(
    payload: CategoryCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> Category:
    duplicate = db.scalar(
        select(Category).where(
            Category.name.ilike(payload.name),
            Category.type == payload.type,
            or_(Category.user_id.is_(None), Category.user_id == current_user.id),
        )
    )
    if duplicate:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Ya existe una categoría con ese nombre y tipo",
        )

    category = Category(
        name=payload.name,
        type=payload.type,
        user_id=current_user.id,
    )
    db.add(category)
    db.commit()
    db.refresh(category)
    return category


@router.put("/{category_id}", response_model=CategoryRead)
def update_category(
    category_id: int,
    payload: CategoryUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> Category:
    category = db.scalar(
        select(Category).where(
            Category.id == category_id,
            Category.user_id == current_user.id,
        )
    )
    if category is None:
        raise HTTPException(status_code=404, detail="Categoría no encontrada")

    new_name = payload.name if payload.name is not None else category.name
    new_type = payload.type if payload.type is not None else category.type
    duplicate = db.scalar(
        select(Category).where(
            Category.id != category_id,
            Category.name.ilike(new_name),
            Category.type == new_type,
            or_(Category.user_id.is_(None), Category.user_id == current_user.id),
        )
    )
    if duplicate:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Ya existe una categoría con ese nombre y tipo",
        )

    category.name = new_name
    category.type = new_type
    db.commit()
    db.refresh(category)
    return category


@router.delete("/{category_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_category(
    category_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> None:
    category = db.scalar(
        select(Category).where(
            Category.id == category_id,
            Category.user_id == current_user.id,
        )
    )
    if category is None:
        raise HTTPException(status_code=404, detail="Categoría no encontrada")

    linked_transaction = db.scalar(
        select(Transaction).where(Transaction.category_id == category_id).limit(1)
    )
    if linked_transaction is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="La categoría no puede eliminarse porque tiene movimientos asociados",
        )

    db.delete(category)
    db.commit()
