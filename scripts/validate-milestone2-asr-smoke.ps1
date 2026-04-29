$ErrorActionPreference = "Stop"

Write-Host "Building workspace"
npm run build

Write-Host "Running workspace tests"
npm run test

Write-Host "Running desktop smoke"
npm run smoke --workspace @flowfree/desktop

Write-Host "Running live ASR transcribe smoke validation"
@'
import os
import pathlib
import shutil
import subprocess
import tempfile
import time
import urllib.request
import venv

root = pathlib.Path(r"c:\Users\stast\Desktop\AllMyProjects\FlowFree")
venv_dir = pathlib.Path(tempfile.mkdtemp(prefix="flowfree-m2-validate-"))
server = None

try:
    venv.EnvBuilder(with_pip=True).create(venv_dir)
    python_exe = venv_dir / "Scripts" / "python.exe"
    env = dict(os.environ)
    env["FLOWFREE_ASR_MODEL_BACKEND"] = "stub"

    subprocess.run(
        [str(python_exe), "-m", "pip", "install", "-e", str(root / "services" / "asr") + "[dev]"],
        check=True,
        cwd=root,
        env=env,
    )

    server = subprocess.Popen(
        [
            str(python_exe),
            "-m",
            "uvicorn",
            "flowfree_asr.main:app",
            "--factory",
            "--host",
            "127.0.0.1",
            "--port",
            "58080",
        ],
        cwd=root,
        env=env,
    )

    deadline = time.time() + 40
    while time.time() < deadline:
        try:
            with urllib.request.urlopen("http://127.0.0.1:58080/health", timeout=2) as response:
                if response.status == 200:
                    break
        except Exception:
            time.sleep(0.5)
    else:
        raise RuntimeError("ASR service did not become healthy in time.")

    subprocess.run(
        ["node", "--import", "tsx", ".\\scripts\\validate-asr-transcribe.ts", "--mode", "live"],
        check=True,
        cwd=root,
        env=env,
    )
finally:
    if server is not None:
        server.terminate()
        try:
            server.wait(timeout=10)
        except subprocess.TimeoutExpired:
            server.kill()

    shutil.rmtree(venv_dir, ignore_errors=True)
'@ | python -
