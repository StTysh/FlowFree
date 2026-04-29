$ErrorActionPreference = "Stop"

Write-Host "Running workspace validation"
npm run validate:workspace

Write-Host "Running desktop build validation"
npm run build --workspace @flowfree/desktop

Write-Host "Running Python source validation"
python -m compileall services\asr\src services\rewrite\src

Write-Host "Running service endpoint validation"
python scripts\validate-services.py
