from datetime import date, datetime
from decimal import Decimal
from typing import Self

from pydantic import BaseModel, ConfigDict, Field, model_validator


class BudgetCreate(BaseModel):
    category_id: int = Field(gt=0)
    month_start: date
    amount: Decimal = Field(gt=0, max_digits=12, decimal_places=2)

    @model_validator(mode="after")
    def require_first_day_of_month(self) -> Self:
        if self.month_start.day != 1:
            raise ValueError("El periodo del presupuesto debe comenzar el primer día del mes")
        return self


class BudgetUpdate(BaseModel):
    category_id: int | None = Field(default=None, gt=0)
    month_start: date | None = None
    amount: Decimal | None = Field(default=None, gt=0, max_digits=12, decimal_places=2)

    @model_validator(mode="after")
    def validate_update(self) -> Self:
        if all(value is None for value in (self.category_id, self.month_start, self.amount)):
            raise ValueError("Debes proporcionar al menos un campo para actualizar")
        if self.month_start is not None and self.month_start.day != 1:
            raise ValueError("El periodo del presupuesto debe comenzar el primer día del mes")
        return self


class BudgetRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    user_id: int
    category_id: int
    month_start: date
    amount: Decimal
    spent_amount: Decimal
    remaining_amount: Decimal
    created_at: datetime
    updated_at: datetime
