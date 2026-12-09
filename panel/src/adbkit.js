// Builds a Windows .bat that installs Tabletkeff over a USB cable (ADB) on screens without a camera.
// The enrollment code is put in by the panel at download time, so it never sits in the repository.
const PKG = 'il.co.robokeff.tabletkeff'
export function downloadAdbInstaller(secret) {
  const safe = String(secret || '').replace(/[^A-Za-z0-9+/=_.-]/g, '')
  const bat = `@echo off
setlocal EnableDelayedExpansion
title Tabletkeff - USB installer (no camera)
cd /d "%~dp0"
set "SECRET=${safe}"
set "PKG=${PKG}"
set "ADB=%~dp0platform-tools\\adb.exe"
echo ============================================================
echo   Tabletkeff - installation over USB cable (no camera)
echo ============================================================
echo.
if not exist "%ADB%" (
  echo [1/2] Downloading Google Android tools ^(one time only^)...
  curl.exe -L -s -o pt.zip https://dl.google.com/android/repository/platform-tools-latest-windows.zip || goto :neterr
  tar -xf pt.zip || goto :neterr
  del pt.zip
)
echo [2/2] Downloading the latest Tabletkeff app...
curl.exe -L -s -o tabletkeff.apk https://robokeff.github.io/tabletkeff/t.apk || goto :neterr
"%ADB%" start-server >nul 2>&1
set N=0

:loop
echo.
echo ------------------------------------------------------------
echo  Connect a screen with a USB cable.
echo  Before: factory reset, NO Google account, USB debugging ON.
echo  On the screen, approve "Allow USB debugging" ^(tick Always^).
echo ------------------------------------------------------------
"%ADB%" wait-for-device
for /f "delims=" %%s in ('call "%ADB%" get-serialno') do set SN=%%s
echo.
echo Screen found: !SN!
echo Installing the app...
"%ADB%" install -r -g tabletkeff.apk > "%TEMP%\\tk.txt" 2>&1
findstr /c:"Success" "%TEMP%\\tk.txt" >nul || ( type "%TEMP%\\tk.txt" & echo. & echo *** App install failed. & goto :next )
echo Making Tabletkeff the device manager...
"%ADB%" shell dpm set-device-owner %PKG%/.AdminReceiver > "%TEMP%\\tk.txt" 2>&1
findstr /c:"Success" "%TEMP%\\tk.txt" >nul && goto :owner
"%ADB%" shell dumpsys device_policy 2>nul | findstr /c:"%PKG%" >nul && ( echo Already managed by Tabletkeff. & goto :owner )
type "%TEMP%\\tk.txt"
echo.
findstr /i /c:"account" "%TEMP%\\tk.txt" >nul && echo *** There is an account on this screen. Factory reset it and do NOT add a Google account.
findstr /i /c:"already" "%TEMP%\\tk.txt" >nul && echo *** Another device manager is set. Factory reset the screen first.
findstr /i /c:"provisioned" "%TEMP%\\tk.txt" >nul && echo *** The screen was already set up. Factory reset and connect right after the welcome screen.
goto :next

:owner
"%ADB%" shell am start -n %PKG%/.LauncherActivity --es enroll_secret "%SECRET%" >nul 2>&1
set /a N+=1
echo.
echo   ****  DONE - screen !N! is managed by Tabletkeff  ****
echo   It will show up in the panel under Devices within a minute.
echo   You can now turn USB debugging off on the screen.

:next
echo.
echo Disconnect this screen and connect the next one ^(or close this window^).
"%ADB%" wait-for-disconnect
goto :loop

:neterr
echo.
echo *** Download failed. Check the internet connection and run again.
pause
exit /b 1
`.replace(/\r?\n/g, '\r\n')
  const url = URL.createObjectURL(new Blob([bat], { type: 'application/octet-stream' }))
  const a = Object.assign(document.createElement('a'), { href: url, download: 'Tabletkeff-USB-install.bat' })
  document.body.appendChild(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 5000)
}
