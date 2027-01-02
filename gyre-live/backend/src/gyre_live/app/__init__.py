"""Public ASGI application and application-factory API."""

from .service import create_app

app = create_app()

__all__ = ["app", "create_app"]
