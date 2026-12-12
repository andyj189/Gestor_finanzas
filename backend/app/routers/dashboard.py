from datetime import date
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.database.connection import get_db
from app.models.user import User
from app.routers.auth import get_current_user
from app.services.dashboard_service import dashboard_summary


router = APIRouter(prefix="/api/dashboard", tags=["dashboard"])
DashboardPeriod = Literal["today", "week", "month", "three-months", "year", "custom"]


def validate_period(date_from: date | None, date_to: date | None) -> None:
    if date_from is not None and date_to is not None and date_from > date_to:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="La fecha inicial no puede ser posterior a la fecha final",
        )


@router.get("/summary")
def get_dashboard_summary(
    date_from: date | None = Query(default=None),
    date_to: date | None = Query(default=None),
    period: DashboardPeriod | None = Query(default=None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> dict:
    validate_period(date_from, date_to)
    return dashboard_summary(
        db,
        current_user.id,
        date_from,
        date_to,
        period_type=period,
    )


@router.get("/charts")
def get_dashboard_charts(
    date_from: date | None = Query(default=None),
    date_to: date | None = Query(default=None),
    period: DashboardPeriod | None = Query(default=None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> dict:
    validate_period(date_from, date_to)
    summary = dashboard_summary(
        db,
        current_user.id,
        date_from,
        date_to,
        period_type=period,
    )
    return {
        "expenses_by_category": summary["expenses_by_category"],
        "income_by_category": summary["income_by_category"],
        "evolution": summary["evolution"],
    }
