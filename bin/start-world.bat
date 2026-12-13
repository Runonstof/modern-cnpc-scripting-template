@echo off
setlocal EnableExtensions EnableDelayedExpansion

rem =====================================================================
rem CONFIGURATION - adjust here if MultiMC is installed somewhere else
rem =====================================================================
rem Full path to MultiMC.exe, for example:
rem   set "MULTIMC_EXE=D:\Programs\MultiMC\MultiMC.exe"
rem Leave empty to auto-detect MultiMC.exe in the folder above the
rem "instances" folder (the standard layout):
rem   <MultiMC>\instances\<instance>\.minecraft\saves\<world>\...
set "MULTIMC_EXE="

rem World name is the folder directly under .minecraft\saves\, and the
rem MultiMC instance name is the folder directly under \instances\, even
rem when the current directory is a nested folder inside that world.
rem Example: ...\instances\RTS\.minecraft\saves\Template\customnpcs\...
rem   -> instance "RTS", world "Template"
set "CUR=%CD%"
set "WORLD="
set "INSTANCE="
set "MULTIMC_DIR="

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
if /I "!PNAME!"=="saves" if "!WORLD!"=="" set "WORLD=!NAME!"
if /I "!PNAME!"=="instances" if "!INSTANCE!"=="" set "INSTANCE=!NAME!"
if /I "!PNAME!"=="instances" for %%Q in ("!PARENT!") do set "MULTIMC_DIR=%%~dpQ"
if /I "!PNAME!"=="instances" goto found
if /I "!PARENT!"=="!CUR!" goto notfound
set "CUR=!PARENT!"
goto walk

:found
if "!WORLD!"=="" goto notfound
if "!INSTANCE!"=="" goto notfound
if not "!MULTIMC_DIR!"=="" set "MULTIMC_DIR=!MULTIMC_DIR:~0,-1!"
if "!MULTIMC_EXE!"=="" if not "!MULTIMC_DIR!"=="" set "MULTIMC_EXE=!MULTIMC_DIR!\MultiMC.exe"
if "!MULTIMC_EXE!"=="" goto multimc_notfound
if not exist "!MULTIMC_EXE!" goto multimc_notfound
"!MULTIMC_EXE!" -l "!INSTANCE!" -w "!WORLD!"
exit /b %ERRORLEVEL%

:multimc_notfound
echo ERROR: MultiMC.exe not found.
if not "!MULTIMC_EXE!"=="" echo Looked for: "!MULTIMC_EXE!"
echo Set MULTIMC_EXE at the top of this file to the full path to MultiMC.exe.
echo Example: set "MULTIMC_EXE=D:\Programs\MultiMC\MultiMC.exe"
exit /b 1

:notfound
echo Could not find a path like ...\instances\[instance]\.minecraft\saves\[world]\... starting from "%CD%".
exit /b 1
