"""FastAPI application factory for the FlowFree rewrite service."""

import logging
from time import monotonic
import traceback
from uuid import uuid4

from fastapi import FastAPI
from fastapi import Request
from fastapi.responses import JSONResponse

from flowfree_rewrite.api.routes import router
from flowfree_rewrite.config.settings import RewriteServiceSettings
from flowfree_rewrite.logging_utils import configure_logging, log_event
from flowfree_rewrite.runtime import initialize_runtime


def create_app(settings: RewriteServiceSettings | None = None) -> FastAPI:
    resolved_settings = settings or RewriteServiceSettings()
    configure_logging("flowfree.rewrite", resolved_settings.log_level, resolved_settings.log_file_path)
    logger = logging.getLogger("flowfree.rewrite")
    app = FastAPI(
        title="FlowFree Rewrite Service",
        version="0.1.0",
        summary="Local-only transcript cleanup scaffold.",
    )
    # Seed state in the factory so the contract behaves the same in tests and app startup.
    app.state.settings = resolved_settings
    app.state.runtime = initialize_runtime(resolved_settings)
    app.state.logger = logger

    @app.middleware("http")
    async def request_logging_middleware(request: Request, call_next):
        request_id = request.headers.get("x-request-id") or str(uuid4())
        request.state.request_id = request_id
        started = monotonic()
        log_event(
            logger,
            logging.INFO,
            "http.request.started",
            request_id=request_id,
            method=request.method,
            path=request.url.path,
            query=str(request.url.query),
        )

        try:
            response = await call_next(request)
        except Exception as exc:  # pragma: no cover - exercised during manual debugging
            log_event(
                logger,
                logging.ERROR,
                "http.request.unhandled_exception",
                request_id=request_id,
                method=request.method,
                path=request.url.path,
                error=str(exc),
                traceback=traceback.format_exc(),
            )
            response = JSONResponse(
                status_code=500,
                content={
                    "detail": "Internal server error. Check service logs.",
                    "requestId": request_id,
                },
            )

        elapsed_ms = int((monotonic() - started) * 1000)
        log_event(
            logger,
            logging.WARNING if response.status_code >= 400 else logging.INFO,
            "http.request.completed",
            request_id=request_id,
            method=request.method,
            path=request.url.path,
            status_code=response.status_code,
            elapsed_ms=elapsed_ms,
        )
        response.headers["x-flowfree-request-id"] = request_id
        return response

    log_event(
        logger,
        logging.INFO,
        "service.startup",
        host=resolved_settings.host,
        port=resolved_settings.port,
        backend=resolved_settings.model_backend,
        warmup_on_startup=resolved_settings.warmup_on_startup,
        model_path=resolved_settings.model_path,
        runtime_warmed=app.state.runtime.warmed,
        passthrough_only=app.state.runtime.passthrough_only,
    )
    app.include_router(router)
    return app
