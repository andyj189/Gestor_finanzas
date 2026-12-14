from datetime import date, datetime
from decimal import Decimal
from typing import Literal, Self

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator


TransactionType = Literal["ingreso", "gasto"]
PaymentMethod = Literal[
    "efectivo",
    "tarjeta_debito",
    "tarjeta_credito",
    "transferencia",
    "billetera_digital",
    "otro",
]


class TransactionCreate(BaseModel):
    category_id: int = Field(gt=0)
    type: TransactionType
    amount: Decimal = Field(gt=0, max_digits=12, decimal_places=2)
    description: str = Field(default="", max_length=255)
    payment_method: PaymentMethod = "otro"
    notes: str = Field(default="", max_length=500)
    transaction_date: date

    @field_validator("description")
    @classmethod
    def clean_description(cls, value: str) -> str:
        return value.strip()

    @field_validator("notes")
    @classmethod
    def clean_notes(cls, value: str) -> str:
        return value.strip()


class TransactionUpdate(BaseModel):
    category_id: int | None = Field(default=None, gt=0)
    type: TransactionType | None = None
    amount: Decimal | None = Field(default=None, gt=0, max_digits=12, decimal_places=2)
    description: str | None = Field(default=None, max_length=255)
    payment_method: PaymentMethod | None = None
    notes: str | None = Field(default=None, max_length=500)
    transaction_date: date | None = None

    @field_validator("description")
    @classmethod
    def clean_description(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("La descripción no puede estar vacía")
        return cleaned

    @field_validator("notes")
    @classmethod
    def clean_notes(cls, value: str | None) -> str | None:
        return value.strip() if value is not None else None

    @model_validator(mode="after")
    def require_update_field(self) -> Self:
        if all(
            value is None
            for value in (
                self.category_id,
                self.type,
                self.amount,
                self.description,
                self.payment_method,
                self.notes,
                self.transaction_date,
            )
        ):
            raise ValueError("Debes proporcionar al menos un campo para actualizar")
        return self


class TransactionRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    user_id: int
    category_id: int
    type: TransactionType
    amount: Decimal
    description: str
    payment_method: PaymentMethod
    notes: str
    transaction_date: date
    created_at: datetime
    updated_at: datetime


class TransactionPage(BaseModel):
    items: list[TransactionRead]
    total: int
    page: int
    limit: int
    pages: int
