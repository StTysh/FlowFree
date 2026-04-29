"""Uvicorn entrypoint.

Run locally with:
`python -m uvicorn flowfree_rewrite.main:app --factory --host 127.0.0.1 --port 58081`
"""

from flowfree_rewrite.app import create_app

app = create_app
