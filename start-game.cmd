@echo off
chcp 65001 >nul
title Long Way Home - сервер (не закрывайте это окно во время игры)
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo   Для запуска нужен Node.js: скачайте LTS-версию с https://nodejs.org/
  echo   Установите её и снова дважды кликните по этому файлу.
  echo.
  pause
  exit /b 1
)
echo Запускаем Long Way Home...
node server.mjs
echo.
echo Сервер остановлен.
pause
