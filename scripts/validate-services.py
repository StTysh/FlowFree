from __future__ import annotations

import pathlib
import shutil
import subprocess
import tempfile
import venv


ROOT = pathlib.Path(__file__).resolve().parent.parent


def run(command: list[str]) -> None:
    subprocess.run(command, check=True, cwd=ROOT)


def main() -> int:
    venv_dir = pathlib.Path(tempfile.mkdtemp(prefix="flowfree-m1-venv-"))
    try:
        builder = venv.EnvBuilder(with_pip=True)
        builder.create(venv_dir)
        python_exe = venv_dir / "Scripts" / "python.exe"

        run(
            [
                str(python_exe),
                "-m",
                "pip",
                "install",
                "-e",
                f"{ROOT / 'services' / 'asr'}[dev]",
                "-e",
                f"{ROOT / 'services' / 'rewrite'}[dev]",
            ]
        )

        validation_script = """
from fastapi.testclient import TestClient
from flowfree_asr.app import create_app as create_asr_app
from flowfree_asr.config.settings import ASRServiceSettings
from flowfree_rewrite.app import create_app as create_rewrite_app
from flowfree_rewrite.config.settings import RewriteServiceSettings

asr_app = create_asr_app(ASRServiceSettings(model_backend='stub', warmup_on_startup=False))
asr = TestClient(asr_app)
rewrite = TestClient(
    create_rewrite_app(
        RewriteServiceSettings(model_backend='local-heuristic', warmup_on_startup=False)
    )
)

asr_health = asr.get('/health')
assert asr_health.status_code == 200, asr_health.text
asr_payload = asr_health.json()
assert asr_payload['service'] == 'asr'
assert asr_payload['status'] in {'warming', 'ready', 'degraded'}
assert asr_payload['runtime']['engine'] == 'whisper-compatible'
assert asr_payload['runtime']['device'] == 'cpu'
assert asr_payload['partialTranscripts'] is True
assert asr_payload['vad']['loaded'] is False
assert asr_payload['queue']['maxConcurrent'] == 1

assert asr_app.state.settings.model_backend == 'stub'
assert asr_app.state.runtime.backend_name == 'stub'
assert asr_app.state.runtime.warmed is False

warmup = asr.post('/warmup', json={'modelPreset': 'balanced'})
assert warmup.status_code == 200, warmup.text
warmup_payload = warmup.json()
assert warmup_payload['selectedPreset'] == 'balanced'
assert warmup_payload['modelName'] == 'stub-balanced'
assert asr_app.state.runtime.warmed is True

rewrite_health = rewrite.get('/health')
assert rewrite_health.status_code == 200, rewrite_health.text
rewrite_payload = rewrite_health.json()
assert rewrite_payload['service'] == 'rewrite'
assert rewrite_payload['status'] in {'warming', 'ready'}
assert rewrite_payload['safeCleanupDefault'] is True
assert 'smart-prose' in rewrite_payload['supportedFormattingModes']

rewrite_model_status = rewrite.get('/model/status')
assert rewrite_model_status.status_code == 200, rewrite_model_status.text
rewrite_model_payload = rewrite_model_status.json()
assert rewrite_model_payload['backend'] == 'local-heuristic'
assert rewrite_model_payload['model']['presence'] == 'not-required'
assert rewrite_model_payload['passthroughOnly'] is True

rewrite_warmup = rewrite.post(
    '/warmup',
    json={
        'rewriteStrength': 'safe-cleanup',
        'formattingMode': 'smart-prose',
    },
)
assert rewrite_warmup.status_code == 200, rewrite_warmup.text
rewrite_warmup_payload = rewrite_warmup.json()
assert rewrite_warmup_payload['selectedRewriteStrength'] == 'safe-cleanup'
assert rewrite_warmup_payload['selectedFormattingMode'] == 'smart-prose'

rewrite_result = rewrite.post(
    '/rewrite',
    json={
        'text': 'hello world',
        'formattingMode': 'smart-prose',
        'rewriteStrength': 'safe-cleanup',
        'removeFillers': False,
    },
)
assert rewrite_result.status_code == 200, rewrite_result.text
rewrite_result_payload = rewrite_result.json()
assert rewrite_result_payload['rewrittenText'] == 'Hello world'
assert rewrite_result_payload['formattingMode'] == 'smart-prose'
assert rewrite_result_payload['rewriteStrength'] == 'safe-cleanup'

print('Service validation passed for the current repo defaults.')
print('This checks scaffold and local contract behavior only; it does not prove native readiness, real faster-whisper readiness, or llama.cpp readiness.')
"""

        run([str(python_exe), "-c", validation_script])
        return 0
    finally:
        shutil.rmtree(venv_dir, ignore_errors=True)


if __name__ == "__main__":
    raise SystemExit(main())
