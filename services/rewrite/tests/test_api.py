from fastapi.testclient import TestClient

from flowfree_rewrite.app import create_app
from flowfree_rewrite.config.settings import RewriteServiceSettings


def test_health_endpoint_remains_available_with_expected_shape():
    with TestClient(create_app(RewriteServiceSettings(warmup_on_startup=False))) as client:
        response = client.get("/health")

    assert response.status_code == 200
    body = response.json()
    assert body["service"] == "rewrite"
    assert body["status"] == "warming"
    assert "supportedFormattingModes" in body
    assert body["safeCleanupDefault"] is True


def test_model_status_exposes_backend_and_model_presence():
    with TestClient(create_app()) as client:
        response = client.get("/model/status")

    assert response.status_code == 200
    body = response.json()
    assert body["service"] == "rewrite"
    assert body["backend"] == "local-heuristic"
    assert body["model"]["presence"] == "not-required"
    assert body["passthroughOnly"] is True


def test_warmup_and_restart_endpoints_refresh_runtime_preferences():
    with TestClient(create_app(RewriteServiceSettings(warmup_on_startup=False))) as client:
        warmup_response = client.post(
            "/warmup",
            json={
                "rewriteStrength": "safe-cleanup",
                "formattingMode": "chat",
            },
        )
        restart_response = client.post(
            "/restart",
            json={
                "warm": True,
                "rewriteStrength": "stronger-rewrite",
                "formattingMode": "email",
            },
        )

    assert warmup_response.status_code == 200
    assert warmup_response.json()["selectedFormattingMode"] == "chat"
    assert restart_response.status_code == 200
    restart_body = restart_response.json()
    assert restart_body["warmed"] is True
    assert restart_body["selectedRewriteStrength"] == "stronger-rewrite"
    assert restart_body["selectedFormattingMode"] == "email"
    assert restart_body["restartCount"] == 1


def test_rewrite_endpoint_returns_explicit_contract_for_safe_cleanup():
    with TestClient(create_app()) as client:
        response = client.post(
            "/rewrite",
            json={
                "text": "uh hello   ,world",
                "rewriteStrength": "safe-cleanup",
                "formattingMode": "plain",
                "removeFillers": True,
            },
        )

    assert response.status_code == 200
    body = response.json()
    assert body == {
        "status": "ok",
        "service": "rewrite",
        "rewriteStrength": "safe-cleanup",
        "formattingMode": "plain",
        "originalText": "uh hello   ,world",
        "rewrittenText": "Hello, world",
        "changed": True,
        "passthrough": False,
        "note": "Applied conservative local cleanup heuristics without paraphrasing.",
    }


def test_rewrite_endpoint_supports_off_mode_passthrough():
    with TestClient(create_app()) as client:
        response = client.post(
            "/rewrite",
            json={
                "text": "  keep raw spacing  ",
                "rewriteStrength": "off",
                "formattingMode": "plain",
                "removeFillers": False,
            },
        )

    assert response.status_code == 200
    body = response.json()
    assert body["rewrittenText"] == "  keep raw spacing  "
    assert body["changed"] is False
    assert body["passthrough"] is True
