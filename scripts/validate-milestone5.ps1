$ErrorActionPreference = "Stop"

Write-Host "Running Milestone 4 validation prerequisite"
npm run validate:milestone4

Write-Host "Running Milestone 5 hardening validation"
node .\scripts\validate-milestone5.mjs
