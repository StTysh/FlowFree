"""FastAPI application factory for the FlowFree ASR service."""

import logging
from time import monotonic
import traceback
from uuid import uuid4

from fastapi import FastAPI
from fastapi import Request
from fastapi.responses import JSONResponse

from flowfree_asr.api.routes import router
from flowfree_asr.config.settings import ASRServiceSettings
from flowfree_asr.logging_utils import configure_logging, log_event
from flowfree_asr.runtime import initialize_runtime


def create_app(settings: ASRServiceSettings | None = None) -> FastAPI:
    resolved_settings = settings or ASRServiceSettings()
    configure_logging("flowfree.asr", resolved_settings.log_level, resolved_settings.log_file_path)
    logger = logging.getLogger("flowfree.asr")
    backend, runtime = initialize_runtime(resolved_settings)
    app = FastAPI(
        title="FlowFree ASR Service",
        version="0.1.0",
        summary="Local-only ASR and VAD process.",
    )
    # Seed state in the factory so health checks also work in tests and embedded launches.
    app.state.settings = resolved_settings
    app.state.backend = backend
    app.state.runtime = runtime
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
        requested_backend=resolved_settings.model_backend,
        active_backend=backend.name,
        warmup_on_startup=resolved_settings.warmup_on_startup,
        runtime_warmed=runtime.warmed,
        backend_warning=runtime.backend_warning,
        backend_warning_detail=runtime.backend_warning_detail,
    )
    app.include_router(router)
    return app
