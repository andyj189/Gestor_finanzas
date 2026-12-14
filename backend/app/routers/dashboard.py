from datetime import date
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.responses import Response
from sqlalchemy.orm import Session

from app.database.connection import get_db
from app.models.user import User
from app.routers.auth import get_current_user
from app.services.dashboard_service import dashboard_summary
from app.services.goal_service import list_goals
from app.services.report_export_service import build_excel_report, build_pdf_report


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


def _report_export(
    file_format: Literal["excel", "pdf"],
    date_from: date | None,
    date_to: date | None,
    period: DashboardPeriod | None,
    db: Session,
    user: User,
) -> Response:
    validate_period(date_from, date_to)
    summary = dashboard_summary(
        db,
        user.id,
        date_from,
        date_to,
        period_type=period,
    )
    goals = list_goals(db, user.id)
    if file_format == "excel":
        content = build_excel_report(summary, goals)
        media_type = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        extension = "xlsx"
    else:
        content = build_pdf_report(summary, goals)
        media_type = "application/pdf"
        extension = "pdf"

    start = summary["period"]["from"]
    end = summary["period"]["to"]
    filename = f"financeflow_reporte_{start}_{end}.{extension}"
    return Response(
        content=content,
        media_type=media_type,
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.get("/reports/excel", response_class=Response)
def export_excel_report(
    date_from: date | None = Query(default=None),
    date_to: date | None = Query(default=None),
    period: DashboardPeriod | None = Query(default=None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> Response:
    return _report_export("excel", date_from, date_to, period, db, current_user)


@router.get("/reports/pdf", response_class=Response)
def export_pdf_report(
    date_from: date | None = Query(default=None),
    date_to: date | None = Query(default=None),
    period: DashboardPeriod | None = Query(default=None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> Response:
    return _report_export("pdf", date_from, date_to, period, db, current_user)
