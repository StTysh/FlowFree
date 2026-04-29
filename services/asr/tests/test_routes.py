from io import BytesIO
import wave

from fastapi.testclient import TestClient

from flowfree_asr.app import create_app
from flowfree_asr.config.settings import ASRServiceSettings


def _build_wav_bytes(duration_ms: int = 250, sample_rate_hz: int = 16000) -> bytes:
    frame_count = int(sample_rate_hz * (duration_ms / 1000))
    buffer = BytesIO()
    with wave.open(buffer, "wb") as wav_file:
        wav_file.setnchannels(1)
        wav_file.setsampwidth(2)
        wav_file.setframerate(sample_rate_hz)
        wav_file.writeframes(b"\x00\x00" * frame_count)
    return buffer.getvalue()


def test_health_and_warmup_still_work() -> None:
    app = create_app(ASRServiceSettings(model_backend="stub", warmup_on_startup=False))
    client = TestClient(app)

    health_response = client.get("/health")
    assert health_response.status_code == 200
    assert health_response.json()["service"] == "asr"
    assert health_response.json()["partialTranscripts"] is True

    warmup_response = client.post("/warmup", json={"modelPreset": "balanced"})
    assert warmup_response.status_code == 200
    assert warmup_response.json()["selectedPreset"] == "balanced"
    assert warmup_response.json()["modelName"] == "stub-balanced"


def test_model_status_surfaces_local_backend_and_lifecycle() -> None:
    app = create_app(ASRServiceSettings(model_backend="stub", warmup_on_startup=False))
    client = TestClient(app)

    response = client.get("/model/status")

    assert response.status_code == 200
    body = response.json()
    assert body["service"] == "asr"
    assert body["requestedBackend"] == "stub"
    assert body["activeBackend"] == "stub"
    assert body["availablePresets"] == ["fast", "balanced", "best-quality"]
    assert body["model"]["presence"] == "not-required"
    assert body["model"]["loaded"] is False
    assert body["lifecycle"]["restartCount"] == 0


def test_restart_can_warm_runtime_with_selected_preset() -> None:
    app = create_app(ASRServiceSettings(model_backend="stub", warmup_on_startup=False))
    client = TestClient(app)

    response = client.post("/restart", json={"warm": True, "modelPreset": "fast"})

    assert response.status_code == 200
    body = response.json()
    assert body["service"] == "asr"
    assert body["activeBackend"] == "stub"
    assert body["warmed"] is True
    assert body["selectedPreset"] == "fast"
    assert body["restartCount"] == 1


def test_transcribe_returns_shared_milestone_2_shape() -> None:
    app = create_app(ASRServiceSettings(model_backend="stub", default_model_preset="balanced"))
    client = TestClient(app)
    audio_payload = _build_wav_bytes(duration_ms=500)

    response = client.post(
        "/transcribe",
        files={"audio": ("ptt-sample.wav", audio_payload, "audio/wav")},
        data={
            "utteranceId": "utt-123",
            "correlationId": "corr-123",
            "source": "push-to-talk",
            "modelPreset": "balanced",
        },
    )

    assert response.status_code == 200
    body = response.json()
    assert body["utteranceId"] == "utt-123"
    assert body["correlationId"] == "corr-123"
    assert body["backend"] == "stub"
    assert body["source"] == "push-to-talk"
    assert set(body.keys()) == {
        "utteranceId",
        "correlationId",
        "source",
        "backend",
        "partial",
        "final",
        "utterance",
        "transport",
    }
    assert body["partial"]["text"]
    assert body["partial"]["revision"] == 1
    assert body["final"]["isFinal"] is True
    assert body["final"]["raw"].endswith(".")
    assert body["utterance"]["state"] == "final-ready"
    assert body["utterance"]["transcript"]["raw"] == body["final"]["raw"]
    assert body["utterance"]["debug"]["serviceCorrelationId"] == "corr-123"
    assert body["transport"]["mimeType"] == "audio/wav"
    assert body["transport"]["audioBytes"] == len(audio_payload)
    assert body["transport"]["sampleRateHz"] == 16000
    assert body["transport"]["durationMs"] >= 500 - 1


def test_transcribe_accepts_snake_case_form_fields() -> None:
    app = create_app(ASRServiceSettings(model_backend="stub", default_model_preset="fast"))
    client = TestClient(app)
    audio_payload = _build_wav_bytes(duration_ms=300)

    response = client.post(
        "/transcribe",
        files={"audio": ("continuous.wav", audio_payload, "audio/wav")},
        data={
            "utterance_id": "utt-snake",
            "correlation_id": "corr-snake",
            "source": "continuous",
            "model_preset": "fast",
        },
    )

    assert response.status_code == 200
    body = response.json()
    assert body["utteranceId"] == "utt-snake"
    assert body["correlationId"] == "corr-snake"
    assert body["source"] == "continuous"
    assert body["backend"] == "stub"
