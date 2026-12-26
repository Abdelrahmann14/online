@echo off
rem The WhatsApp bridge (used by .claude/launch.json "whatsapp"). Built beside its
rem store, out of the project; only what changed is compiled again.
cd /d online-whatsapp || exit /b 1
if not exist "%USERPROFILE%\.online-whatsapp" mkdir "%USERPROFILE%\.online-whatsapp"
go build -trimpath -o "%USERPROFILE%\.online-whatsapp\online-whatsapp.exe" .\cmd\bridge || exit /b 1
"%USERPROFILE%\.online-whatsapp\online-whatsapp.exe"
