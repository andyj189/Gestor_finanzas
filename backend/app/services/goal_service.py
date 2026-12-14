from datetime import date

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.goal import Goal, GoalContribution
from app.schemas.goal import (
    GoalContributionCreate,
    GoalCreate,
    GoalUpdate,
)


def create_goal(db: Session, user_id: int, payload: GoalCreate) -> Goal:
    goal = Goal(
        user_id=user_id,
        name=payload.name.strip(),
        description=payload.description.strip(),
        target_amount=payload.target_amount,
        current_amount=payload.initial_amount,
        deadline=payload.deadline,
        status=(
            "completada"
            if payload.initial_amount == payload.target_amount
            else "activa"
        ),
    )
    db.add(goal)
    if payload.initial_amount > 0:
        db.flush()
        db.add(
            GoalContribution(
                goal_id=goal.id,
                amount=payload.initial_amount,
                contribution_date=payload.initial_contribution_date or date.today(),
                description="Ahorro inicial",
            )
        )
    db.commit()
    db.refresh(goal)
    return goal


def list_goals(db: Session, user_id: int) -> list[Goal]:
    statement = (
        select(Goal)
        .where(Goal.user_id == user_id)
        .order_by(Goal.status, Goal.deadline.asc(), Goal.id.desc())
    )
    return list(db.scalars(statement).all())


def get_goal(db: Session, user_id: int, goal_id: int) -> Goal | None:
    return db.scalar(
        select(Goal).where(
            Goal.id == goal_id,
            Goal.user_id == user_id,
        )
    )


def update_goal(
    db: Session,
    user_id: int,
    goal_id: int,
    payload: GoalUpdate,
) -> Goal:
    goal = get_goal(db, user_id, goal_id)
    if goal is None:
        raise LookupError("Meta no encontrada")

    if payload.name is not None:
        goal.name = payload.name
    if payload.description is not None:
        goal.description = payload.description
    if payload.target_amount is not None:
        if payload.target_amount < goal.current_amount:
            raise ValueError(
                "El objetivo no puede ser menor que el ahorro acumulado"
            )
        goal.target_amount = payload.target_amount
    if payload.deadline is not None:
        goal.deadline = payload.deadline

    goal.status = (
        "completada"
        if goal.current_amount >= goal.target_amount
        else "activa"
    )
    db.commit()
    db.refresh(goal)
    return goal


def delete_goal(db: Session, user_id: int, goal_id: int) -> None:
    goal = get_goal(db, user_id, goal_id)
    if goal is None:
        raise LookupError("Meta no encontrada")
    db.delete(goal)
    db.commit()


def add_goal_contribution(
    db: Session,
    user_id: int,
    goal_id: int,
    payload: GoalContributionCreate,
) -> tuple[Goal, GoalContribution]:
    goal = get_goal(db, user_id, goal_id)
    if goal is None:
        raise LookupError("Meta no encontrada")

    remaining = goal.target_amount - goal.current_amount
    if remaining <= 0:
        raise ValueError("Esta meta ya fue completada")
    if payload.amount > remaining:
        raise ValueError(
            f"El aporte excede el objetivo; faltan {remaining:.2f}"
        )

    contribution = GoalContribution(
        goal_id=goal.id,
        amount=payload.amount,
        contribution_date=payload.contribution_date,
        description=payload.description.strip(),
    )
    db.add(contribution)
    goal.current_amount = goal.current_amount + payload.amount
    goal.status = (
        "completada"
        if goal.current_amount >= goal.target_amount
        else "activa"
    )

    try:
        db.commit()
    except Exception:
        db.rollback()
        raise
    db.refresh(goal)
    db.refresh(contribution)
    return goal, contribution
