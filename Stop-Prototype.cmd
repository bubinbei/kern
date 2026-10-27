@echo off
cd /d "%~dp0dist\Kern-Prototype-0.1.0-U7"
if errorlevel 1 exit /b 1
"%~dp0dist\Kern-Prototype-0.1.0-U7\kern-launch.exe" --profile "%~dp0dist\Kern-Prototype-0.1.0-U7\data\isolated" --action stop
