from datetime import date, datetime
from decimal import Decimal
from typing import Literal, Self

from pydantic import BaseModel, ConfigDict, Field, computed_field, field_validator, model_validator


GoalStatus = Literal["activa", "completada"]


class GoalCreate(BaseModel):
    name: str = Field(min_length=2, max_length=100)
    description: str = Field(default="", max_length=255)
    target_amount: Decimal = Field(gt=0, max_digits=12, decimal_places=2)
    initial_amount: Decimal = Field(
        default=Decimal("0.00"),
        ge=0,
        max_digits=12,
        decimal_places=2,
    )
    initial_contribution_date: date | None = None
    deadline: date | None = None

    @field_validator("name")
    @classmethod
    def clean_name(cls, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) < 2:
            raise ValueError("El nombre debe tener al menos 2 caracteres")
        return cleaned

    @field_validator("description")
    @classmethod
    def clean_description(cls, value: str) -> str:
        return value.strip()

    @model_validator(mode="after")
    def initial_savings_must_fit_target(self) -> Self:
        if self.initial_amount > self.target_amount:
            raise ValueError("El ahorro inicial no puede superar el objetivo")
        return self


class GoalUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=100)
    description: str | None = Field(default=None, max_length=255)
    target_amount: Decimal | None = Field(default=None, gt=0, max_digits=12, decimal_places=2)
    deadline: date | None = None

    @field_validator("name")
    @classmethod
    def clean_name(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        if len(cleaned) < 2:
            raise ValueError("El nombre debe tener al menos 2 caracteres")
        return cleaned

    @field_validator("description")
    @classmethod
    def clean_description(cls, value: str | None) -> str | None:
        return value.strip() if value is not None else None

    @model_validator(mode="after")
    def require_update_field(self) -> Self:
        if all(value is None for value in (self.name, self.description, self.target_amount, self.deadline)):
            raise ValueError("Debes proporcionar al menos un campo para actualizar")
        return self


class GoalContributionCreate(BaseModel):
    amount: Decimal = Field(gt=0, max_digits=12, decimal_places=2)
    contribution_date: date
    description: str = Field(default="", max_length=255)

    @field_validator("description")
    @classmethod
    def clean_description(cls, value: str) -> str:
        return value.strip()


class GoalContributionRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    goal_id: int
    amount: Decimal
    contribution_date: date
    description: str
    created_at: datetime


class GoalRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    user_id: int
    name: str
    description: str
    target_amount: Decimal
    current_amount: Decimal
    deadline: date | None
    status: GoalStatus
    created_at: datetime
    updated_at: datetime

    @computed_field
    @property
    def progress_percentage(self) -> Decimal:
        if self.target_amount <= 0:
            return Decimal("0.00")
        percentage = (self.current_amount / self.target_amount) * Decimal("100")
        return min(percentage, Decimal("100")).quantize(Decimal("0.01"))

    @computed_field
    @property
    def completed(self) -> bool:
        return self.status == "completada" or self.current_amount >= self.target_amount
