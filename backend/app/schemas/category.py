from datetime import datetime
from typing import Literal, Self

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator


CategoryType = Literal["ingreso", "gasto"]


class CategoryCreate(BaseModel):
    name: str = Field(min_length=2, max_length=100)
    type: CategoryType
    color: str = Field(default="#0f9f92", pattern=r"^#[0-9A-Fa-f]{6}$")
    icon: str = Field(
        default="bi-tag",
        min_length=4,
        max_length=50,
        pattern=r"^bi-[a-z0-9]+(?:-[a-z0-9]+)*$",
    )

    @field_validator("name")
    @classmethod
    def validate_name(cls, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) < 2:
            raise ValueError("El nombre debe tener al menos 2 caracteres")
        return cleaned

    @field_validator("icon")
    @classmethod
    def clean_icon(cls, value: str) -> str:
        return value.strip()


class CategoryUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=100)
    type: CategoryType | None = None
    color: str | None = Field(default=None, pattern=r"^#[0-9A-Fa-f]{6}$")
    icon: str | None = Field(
        default=None,
        min_length=4,
        max_length=50,
        pattern=r"^bi-[a-z0-9]+(?:-[a-z0-9]+)*$",
    )
    is_active: bool | None = None

    @field_validator("name")
    @classmethod
    def validate_name(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        if len(cleaned) < 2:
            raise ValueError("El nombre debe tener al menos 2 caracteres")
        return cleaned

    @field_validator("icon")
    @classmethod
    def clean_icon(cls, value: str | None) -> str | None:
        return value.strip() if value is not None else None

    @model_validator(mode="after")
    def require_update_field(self) -> Self:
        if all(
            value is None
            for value in (self.name, self.type, self.color, self.icon, self.is_active)
        ):
            raise ValueError("Debes proporcionar al menos un campo para actualizar")
        return self


class CategoryRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    user_id: int | None
    name: str
    type: CategoryType
    color: str
    icon: str
    is_active: bool
    created_at: datetime
