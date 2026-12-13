@echo off
setlocal EnableExtensions EnableDelayedExpansion

rem World name is the folder directly under .minecraft\saves\, even when the
rem current directory is a nested folder inside that world.
set "CUR=%CD%"
set "WORLD="

:walk
if "%CUR%"=="" goto notfound
for %%I in ("%CUR%") do (
  set "NAME=%%~nxI"
  set "PARENT=%%~dpI"
)
if "!PARENT!"=="" goto notfound
set "PARENT=!PARENT:~0,-1!"
rem "D:" is the current directory on that drive, not the root. Stop here.
if "!PARENT:~1,1!"==":" if "!PARENT:~2!"=="" goto notfound
for %%P in ("!PARENT!") do set "PNAME=%%~nxP"
if /I "!PNAME!"=="saves" (
  set "WORLD=!NAME!"
  goto found
)
if /I "!PARENT!"=="!CUR!" goto notfound
set "CUR=!PARENT!"
goto walk

:found
if "!WORLD!"=="" goto notfound
D:\Programs\MultiMC\MultiMC.exe -l "1.20.12" -w "!WORLD!"
exit /b %ERRORLEVEL%

:notfound
echo Could not find a world folder under \saves\ in "%CD%".
exit /b 1
