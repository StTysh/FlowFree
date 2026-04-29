"""Uvicorn entrypoint.

Run locally with:
`python -m uvicorn flowfree_asr.main:app --factory --host 127.0.0.1 --port 58080`
"""

from flowfree_asr.app import create_app

app = create_app
