$ErrorActionPreference = "Stop"

Write-Host "Running Milestone 1 validation prerequisite"
npm run validate:milestone1

Write-Host "Running Milestone 5 validation prerequisite"
npm run validate:milestone5

Write-Host "Running Milestone 7 readiness audit"
node .\scripts\validate-milestone7.mjs
