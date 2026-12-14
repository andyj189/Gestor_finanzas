from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import inspect, or_, select, text
from sqlalchemy.orm import Session

from app.database.connection import get_db
from app.models.budget import Budget
from app.models.category import Category
from app.models.transaction import Transaction
from app.models.user import User
from app.routers.auth import get_current_user
from app.schemas.category import CategoryCreate, CategoryRead, CategoryUpdate


router = APIRouter(prefix="/api/categories", tags=["categories"])


def _has_linked_budget(db: Session, category_id: int) -> bool:
    if not inspect(db.get_bind()).has_table("budgets"):
        return False
    result = db.execute(
        text("SELECT 1 FROM budgets WHERE category_id = :category_id LIMIT 1"),
        {"category_id": category_id},
    )
    return result.first() is not None


DEFAULT_CATEGORIES = (
    ("Salario", "ingreso", "#0f9f92", "bi-cash-stack"),
    ("Sueldo", "ingreso", "#0f9f92", "bi-cash-stack"),
    ("Trabajo independiente", "ingreso", "#1976a5", "bi-briefcase"),
    ("Negocios", "ingreso", "#7453a6", "bi-shop"),
    ("Bonificaciones", "ingreso", "#c58a1c", "bi-gift"),
    ("Ventas", "ingreso", "#1976a5", "bi-bag"),
    ("Inversiones", "ingreso", "#7453a6", "bi-graph-up-arrow"),
    ("Otros ingresos", "ingreso", "#607d8b", "bi-plus-circle"),
    ("Alimentación", "gasto", "#dd8a27", "bi-basket2"),
    ("Comida y restaurantes", "gasto", "#cf654b", "bi-cup-hot"),
    ("Alquiler de habitación", "gasto", "#6674b8", "bi-house-door"),
    ("Servicios básicos", "gasto", "#3687a6", "bi-lightning-charge"),
    ("Agua", "gasto", "#2786bd", "bi-droplet"),
    ("Electricidad", "gasto", "#c58a1c", "bi-lightning"),
    ("Internet", "gasto", "#7453a6", "bi-wifi"),
    ("Transporte", "gasto", "#358b79", "bi-bus-front"),
    ("Combustible", "gasto", "#a87130", "bi-fuel-pump"),
    ("Salud", "gasto", "#c65362", "bi-heart-pulse"),
    ("Educación", "gasto", "#4d70a5", "bi-book"),
    ("Entretenimiento", "gasto", "#925ba2", "bi-controller"),
    ("Ropa y accesorios", "gasto", "#b35e87", "bi-handbag"),
    ("Compras personales", "gasto", "#bf704b", "bi-bag"),
    ("Suscripciones", "gasto", "#597a9b", "bi-repeat"),
    ("Deudas y préstamos", "gasto", "#b94f58", "bi-credit-card"),
    ("Mascotas", "gasto", "#8b704b", "bi-paw"),
    ("Otros gastos", "gasto", "#607d8b", "bi-three-dots"),
    ("Vivienda", "gasto", "#6674b8", "bi-house-door"),
    ("Servicios", "gasto", "#3687a6", "bi-lightning-charge"),
)


def ensure_default_categories(db: Session) -> None:
    existing = set(
        db.execute(
            select(Category.name, Category.type).where(Category.user_id.is_(None))
        ).all()
    )
    missing = [
        Category(
            name=name,
            type=category_type,
            color=color,
            icon=icon,
            user_id=None,
        )
        for name, category_type, color, icon in DEFAULT_CATEGORIES
        if (name, category_type) not in existing
    ]
    if missing:
        db.add_all(missing)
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

    if new_type != category.type:
        linked_transaction = db.scalar(
            select(Transaction.id)
            .where(Transaction.category_id == category_id)
            .limit(1)
        )
        if linked_transaction is not None or _has_linked_budget(db, category_id):
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="No se puede cambiar el tipo de una categoría con movimientos o presupuestos asociados",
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
    if linked_transaction is not None or _has_linked_budget(db, category_id):
        category.is_active = False
    else:
        db.delete(category)
    db.commit()
