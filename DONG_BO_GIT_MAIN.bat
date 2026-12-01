@echo off
chcp 65001 >nul
echo ========================================================
echo   NOIRE ANALYTICS HUB - DONG BO CODE LEN GITHUB (MAIN)
echo ========================================================
echo.

echo [1/4] Kiem tra trang thai Git...
git status
echo.

echo [2/4] Luu cac thay doi (M6 NEC, M6.2 Social Auto, M8 CRM, M9 Partnership, toi uu he thong)...
git add .
git commit -m "feat: cap nhat M6 NEC, M6.2 Social Auto, toi uu M8 CRM va dong bo du lieu"
echo.

echo [3/4] Chuyen ve nhanh main va dong bo code moi nhat...
git push origin codex/m5-google-ads-api
git checkout main
git merge codex/m5-google-ads-api -m "merge: cap nhat M6 (NEC), M6.2 (Social Auto), M8 (CRM) va dong bo vao main"
echo.

echo [4/4] Day len GitHub nhanh main...
git push origin main
git checkout codex/m5-google-ads-api
echo.

echo ========================================================
echo   HOAN TAT! Code da duoc day len nhanh main tren GitHub.
echo   Vercel se tu dong nhan ban build voi 10 functions hop le.
echo ========================================================
pause
