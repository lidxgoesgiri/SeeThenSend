"""ASGI entrypoint. Vercel finds app/main.py by itself; locally: uv run uvicorn app.main:app --reload"""

from app.bootstrap import create_app

app = create_app()
