$ErrorActionPreference = "Stop"

Write-Host "Running Milestone 3 validation prerequisite"
npm run validate:milestone3

Write-Host "Running Milestone 4 insertion/history validation"
node --import tsx .\scripts\validate-milestone4-insertion-history.ts
