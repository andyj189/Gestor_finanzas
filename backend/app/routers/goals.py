from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.database.connection import get_db
from app.models.user import User
from app.routers.auth import get_current_user
from app.schemas.goal import (
    GoalContributionCreate,
    GoalContributionRead,
    GoalCreate,
    GoalRead,
    GoalUpdate,
)
from app.services.goal_service import (
    add_goal_contribution,
    create_goal,
    delete_goal,
    get_goal,
    list_goals,
    update_goal,
)


router = APIRouter(prefix="/api/goals", tags=["goals"])


@router.get("", response_model=list[GoalRead])
def list_user_goals(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> list:
    return list_goals(db, current_user.id)


@router.post("", response_model=GoalRead, status_code=status.HTTP_201_CREATED)
def create_user_goal(
    payload: GoalCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> object:
    return create_goal(db, current_user.id, payload)


@router.get("/{goal_id}", response_model=GoalRead)
def get_user_goal(
    goal_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> object:
    goal = get_goal(db, current_user.id, goal_id)
    if goal is None:
        raise HTTPException(status_code=404, detail="Meta no encontrada")
    return goal


@router.put("/{goal_id}", response_model=GoalRead)
def update_user_goal(
    goal_id: int,
    payload: GoalUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> object:
    try:
        return update_goal(db, current_user.id, goal_id, payload)
    except LookupError as error:
        raise HTTPException(status_code=404, detail=str(error))
    except ValueError as error:
        raise HTTPException(status_code=422, detail=str(error))


@router.delete("/{goal_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_user_goal(
    goal_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> None:
    try:
        delete_goal(db, current_user.id, goal_id)
    except LookupError as error:
        raise HTTPException(status_code=404, detail=str(error))
    except ValueError as error:
        raise HTTPException(status_code=422, detail=str(error))


@router.post("/{goal_id}/contributions", response_model=dict)
def add_user_goal_contribution(
    goal_id: int,
    payload: GoalContributionCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> dict:
    try:
        goal, contribution = add_goal_contribution(
            db,
            current_user.id,
            goal_id,
            payload,
        )
    except LookupError as error:
        raise HTTPException(status_code=404, detail=str(error))

    return {
        "goal": GoalRead.model_validate(goal),
        "contribution": GoalContributionRead.model_validate(contribution),
    }
