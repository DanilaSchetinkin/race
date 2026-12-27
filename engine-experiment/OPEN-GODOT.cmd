@echo off
cd /d "%~dp0"
where godot >nul 2>nul
if errorlevel 1 (
  echo Open Godot 4 Project Manager, Import project.godot, then Run Project.
  pause
  exit /b
)
godot --path "%~dp0" --editor
