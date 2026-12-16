@echo off
title DocKernel Studio
echo Starting DocKernel Local Documentation Studio...
start "" http://127.0.0.1:4321
node "%~dp0src\cli.mjs" studio "%cd%"
pause
