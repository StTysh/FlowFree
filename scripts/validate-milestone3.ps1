$ErrorActionPreference = "Stop"

Write-Host "Running Milestone 2 validation prerequisite"
npm run validate:milestone2

Write-Host "Running live rewrite validation"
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
venv_dir = pathlib.Path(tempfile.mkdtemp(prefix="flowfree-m3-validate-"))
server = None

try:
    venv.EnvBuilder(with_pip=True).create(venv_dir)
    python_exe = venv_dir / "Scripts" / "python.exe"
    env = dict(os.environ)

    subprocess.run(
        [str(python_exe), "-m", "pip", "install", "-e", str(root / "services" / "rewrite") + "[dev]"],
        check=True,
        cwd=root,
        env=env,
    )

    subprocess.run(
        [str(python_exe), "-m", "pytest", "tests", "-q"],
        check=True,
        cwd=root / "services" / "rewrite",
        env=env,
    )

    server = subprocess.Popen(
        [
            str(python_exe),
            "-m",
            "uvicorn",
            "flowfree_rewrite.main:app",
            "--factory",
            "--host",
            "127.0.0.1",
            "--port",
            "58081",
        ],
        cwd=root,
        env=env,
    )

    deadline = time.time() + 40
    while time.time() < deadline:
        try:
            with urllib.request.urlopen("http://127.0.0.1:58081/health", timeout=2) as response:
                if response.status == 200:
                    break
        except Exception:
            time.sleep(0.5)
    else:
        raise RuntimeError("Rewrite service did not become healthy in time.")

    subprocess.run(
        ["node", "--import", "tsx", ".\\scripts\\validate-rewrite-contract.ts"],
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
