# Noire Analytics Hub - Dong bo Git len nhanh main
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

Write-Host "========================================================" -ForegroundColor Cyan
Write-Host "  NOIRE ANALYTICS HUB - DONG BO CODE LEN GITHUB (MAIN)" -ForegroundColor Cyan
Write-Host "========================================================" -ForegroundColor Cyan
Write-Host ""

Write-Host "[1/4] Kiem tra trang thai Git..." -ForegroundColor Yellow
git status

Write-Host "`n[2/4] Luu cac thay doi (M6 NEC, M6.2 Social Auto, M8 CRM, M9 Partnership, toi uu he thong)..." -ForegroundColor Yellow
git add .
git commit -m "feat: cap nhat M6 NEC, M6.2 Social Auto, toi uu M8 CRM va dong bo du lieu"

Write-Host "`n[3/4] Chuyen ve nhanh main va dong bo code moi nhat..." -ForegroundColor Yellow
git push origin codex/m5-google-ads-api
git checkout main
git merge codex/m5-google-ads-api -m "merge: cap nhat M6 (NEC), M6.2 (Social Auto), M8 (CRM) va dong bo vao main"

Write-Host "`n[4/4] Day len GitHub nhanh main..." -ForegroundColor Yellow
git push origin main
git checkout codex/m5-google-ads-api

Write-Host "`n========================================================" -ForegroundColor Green
Write-Host "  HOAN TAT! Code da duoc day len nhanh main tren GitHub." -ForegroundColor Green
Write-Host "  Vercel se tu dong nhan ban build voi 10 functions hop le." -ForegroundColor Green
Write-Host "========================================================" -ForegroundColor Green
