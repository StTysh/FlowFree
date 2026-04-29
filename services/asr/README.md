# FlowFree ASR Service

Local-only FastAPI service for the FlowFree ASR and VAD process.

## Purpose

- keep the desktop-to-ASR contract local-only and explicit
- expose health, warmup, and multipart transcription endpoints
- provide a deterministic stub backend that works without model downloads
- allow optional `faster-whisper` wiring without making bootstrap heavy by default

## Local bootstrap

```powershell
cd services/asr
python -m venv .venv
. .venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt -e .
python -m uvicorn flowfree_asr.main:app --factory --host 127.0.0.1 --port 58080
```

The default bind host is `127.0.0.1` so the service stays local-only unless the user changes settings explicitly.

## Multipart transcription endpoint

`POST /transcribe` accepts `multipart/form-data` with at least:

- `audio`: uploaded audio file
- `utteranceId` or `utterance_id`: optional caller-supplied ID
- `correlationId` or `correlation_id`: optional caller-supplied correlation ID
- `source`: optional audio source (`push-to-talk` or `continuous`)
- `language`: optional language hint
- `modelPreset` or `model_preset`: optional preset hint (`fast`, `balanced`, `best-quality`)

The response aligns to the shared `AsrTranscriptionResponse` shape and returns:

- `partial`: preview text for live UI rendering
- `final`: finalized `TranscriptSnapshot`
- `utterance`: finalized utterance payload suitable for desktop history/state
- `transport`: upload metadata such as MIME type, byte count, and WAV-derived duration

## Backend selection

Default bootstrap stays lightweight and uses the deterministic stub backend:

```powershell
$env:FLOWFREE_ASR_MODEL_BACKEND = "stub"
```

Optional `faster-whisper` wiring can be enabled only when the dependency and a local model are available:

```powershell
python -m pip install -e ".[faster-whisper]"
$env:FLOWFREE_ASR_MODEL_BACKEND = "faster-whisper"
$env:FLOWFREE_ASR_FASTER_WHISPER_MODEL = "large-v3-turbo"
```

If `faster-whisper` is requested but not usable from the local environment, the service degrades to the stub backend instead of breaking local startup.
