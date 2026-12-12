from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.database.connection import get_db
from app.models.budget import Budget
from app.models.category import Category
from app.models.transaction import Transaction
from app.models.user import User
from app.routers.auth import get_current_user
from app.schemas.category import CategoryCreate, CategoryRead, CategoryUpdate


router = APIRouter(prefix="/api/categories", tags=["categories"])

DEFAULT_CATEGORIES = (
    ("Sueldo", "ingreso", "#0f9f92", "bi-cash-stack"),
    ("Trabajo independiente", "ingreso", "#168aad", "bi-laptop"),
    ("Negocios", "ingreso", "#4d908e", "bi-shop"),
    ("Bonificaciones", "ingreso", "#43aa8b", "bi-gift"),
    ("Ventas", "ingreso", "#577590", "bi-bag"),
    ("Inversiones", "ingreso", "#277da1", "bi-graph-up-arrow"),
    ("Otros ingresos", "ingreso", "#64748b", "bi-plus-circle"),
    ("Alimentación", "gasto", "#f9844a", "bi-basket"),
    ("Comida y restaurantes", "gasto", "#f3722c", "bi-cup-hot"),
    ("Alquiler de habitación", "gasto", "#577590", "bi-house"),
    ("Servicios básicos", "gasto", "#277da1", "bi-lightning"),
    ("Agua", "gasto", "#43aa8b", "bi-droplet"),
    ("Electricidad", "gasto", "#f9c74f", "bi-lightning-charge"),
    ("Internet", "gasto", "#4d908e", "bi-wifi"),
    ("Transporte", "gasto", "#90be6d", "bi-bus-front"),
    ("Combustible", "gasto", "#f8961e", "bi-fuel-pump"),
    ("Salud", "gasto", "#f94144", "bi-heart-pulse"),
    ("Educación", "gasto", "#577590", "bi-book"),
    ("Entretenimiento", "gasto", "#9b5de5", "bi-controller"),
    ("Ropa y accesorios", "gasto", "#f15bb5", "bi-handbag"),
    ("Compras personales", "gasto", "#e76f51", "bi-bag-heart"),
    ("Suscripciones", "gasto", "#6c63ff", "bi-repeat"),
    ("Deudas y préstamos", "gasto", "#d62828", "bi-credit-card"),
    ("Mascotas", "gasto", "#90be6d", "bi-heart"),
    ("Otros gastos", "gasto", "#64748b", "bi-three-dots"),
    ("Vivienda", "gasto", "#577590", "bi-house-door"),
    ("Servicios", "gasto", "#277da1", "bi-plug"),
)


def ensure_default_categories(db: Session) -> None:
    changed = False
    for name, category_type, color, icon in DEFAULT_CATEGORIES:
        existing = db.scalar(
            select(Category).where(
                Category.user_id.is_(None),
                Category.name == name,
                Category.type == category_type,
            )
        )
        if existing is None:
            db.add(
                Category(
                    name=name,
                    type=category_type,
                    color=color,
                    icon=icon,
                    user_id=None,
                )
            )
            changed = True
        elif existing.color != color or existing.icon != icon or not existing.is_active:
            existing.color = color
            existing.icon = icon
            existing.is_active = True
            changed = True
    if changed:
        db.commit()


@router.get("", response_model=list[CategoryRead])
def list_categories(
    category_type: Literal["ingreso", "gasto"] | None = Query(default=None),
    include_inactive: bool = Query(default=False),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> list[Category]:
    ensure_default_categories(db)
    statement = select(Category).where(
        or_(Category.user_id.is_(None), Category.user_id == current_user.id)
    )
    if category_type is not None:
        statement = statement.where(Category.type == category_type)
    if not include_inactive:
        statement = statement.where(Category.is_active.is_(True))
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
        color=payload.color,
        icon=payload.icon,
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
    if new_type != category.type:
        linked_transaction = db.scalar(
            select(Transaction.id).where(Transaction.category_id == category_id).limit(1)
        )
        linked_budget = db.scalar(
            select(Budget.id).where(Budget.category_id == category_id).limit(1)
        )
        if linked_transaction is not None or linked_budget is not None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="No se puede cambiar el tipo de una categoría con movimientos o presupuestos asociados",
            )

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
    if payload.color is not None:
        category.color = payload.color
    if payload.icon is not None:
        category.icon = payload.icon
    if payload.is_active is not None:
        category.is_active = payload.is_active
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
        select(Transaction.id).where(Transaction.category_id == category_id).limit(1)
    )
    linked_budget = db.scalar(
        select(Budget.id).where(Budget.category_id == category_id).limit(1)
    )
    if linked_transaction is not None or linked_budget is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="La categoría no puede eliminarse porque tiene movimientos o presupuestos asociados; puedes desactivarla",
        )

    db.delete(category)
    db.commit()
