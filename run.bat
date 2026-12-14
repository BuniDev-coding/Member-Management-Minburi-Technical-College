@echo off
chcp 65001 >nul
cd /d "%~dp0"

docker info >nul 2>&1 || goto :nodocker

rem ครั้งแรก: สร้าง .env จาก .env.example แล้วสุ่ม SECRET_KEY และรหัสผ่านฐานข้อมูลให้
if not exist ".env" (
  echo Creating .env ...
  powershell -NoProfile -Command "$r=[Security.Cryptography.RandomNumberGenerator]::Create(); function K($n){$b=New-Object byte[] $n; $r.GetBytes($b); -join($b|%%{$_.ToString('x2')})}; $u=New-Object Text.UTF8Encoding $false; $t=[IO.File]::ReadAllText('.env.example',$u); $t=$t -replace '(?m)^SECRET_KEY=',('SECRET_KEY='+(K 32)) -replace '(?m)^POSTGRES_PASSWORD=',('POSTGRES_PASSWORD='+(K 16)); [IO.File]::WriteAllText('.env',$t,$u)" || goto :error
)

echo Building and starting (first run takes a few minutes)...
docker compose up -d --build --wait || goto :error

echo.
echo   Ready:  http://127.0.0.1:5000      Settings: .env
echo   Stop:   docker compose stop        Logs: docker compose logs -f app
echo.
start "" http://127.0.0.1:5000
pause
goto :eof

:nodocker
echo Docker is not running. Open Docker Desktop, wait until it says Running, then run this file again.
pause
goto :eof

:error
echo Start failed. See the message above, or run: docker compose logs app
pause
