"""Shared immutable base for value-only boundary models.

The boundary contract previously lived in one monolithic models.py; this module
owns the base shared by the per-entity model modules.
"""

from pydantic import BaseModel, ConfigDict


class ValueModel(BaseModel):
    """Immutable, finite values suitable for JSON boundaries."""

    model_config = ConfigDict(frozen=True, allow_inf_nan=False)


__all__ = ["ValueModel"]
