// Builds a Windows .bat that installs Tabletkeff over a USB cable (ADB) on screens without a camera.
// The enrollment code is put in by the panel at download time, so it never sits in the repository.
const PKG = 'il.co.robokeff.tabletkeff'
// the admin's installation Wi-Fi (typed by him in the panel); characters that break a script line are dropped
const wclean = v => String(v || '').replace(/["'%!^`$\\\r\n]/g, '')
function wifiCmd(wifi, adb) {
  const ssid = wclean(wifi?.ssid), pass = wclean(wifi?.pass)
  if (!ssid) return ''
  return `${adb} shell cmd wifi connect-network "${ssid}" ${pass ? `wpa2 "${pass}"` : 'open'}`
}
export function downloadAdbInstaller(secret, wifi) {
  const safe = String(secret || '').replace(/[^A-Za-z0-9+/=_.-]/g, '')
  const bat = `@echo off
chcp 65001 >nul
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
rem Approved by the admin: Play Protect blocks this device-manager app (not from the store), so its USB scan is skipped for this install
"%ADB%" shell settings put global verifier_verify_adb_installs 0 >nul 2>&1
"%ADB%" install -r -g tabletkeff.apk > "%TEMP%\\tk.txt" 2>&1
findstr /c:"Success" "%TEMP%\\tk.txt" >nul || ( type "%TEMP%\\tk.txt" & echo. & echo *** App install failed. & goto :next )
${wifiCmd(wifi, '"%ADB%"') ? `echo Connecting to Wi-Fi: ${wclean(wifi.ssid)}
"%ADB%" shell svc wifi enable >nul 2>&1
${wifiCmd(wifi, '"%ADB%"')}
timeout /t 6 /nobreak >nul
"%ADB%" shell cmd wifi status | findstr /i /c:"connected to" || echo *** Wi-Fi not connected yet - check the network name/password in the panel, or connect on the screen.` : ''}
rem every special permission approved in advance: files, over other apps, system settings, usage, no battery saving
echo Approving permissions...
"%ADB%" shell appops set %PKG% MANAGE_EXTERNAL_STORAGE allow >nul 2>&1
"%ADB%" shell appops set %PKG% SYSTEM_ALERT_WINDOW allow >nul 2>&1
"%ADB%" shell appops set %PKG% WRITE_SETTINGS allow >nul 2>&1
"%ADB%" shell appops set %PKG% GET_USAGE_STATS allow >nul 2>&1
"%ADB%" shell appops set %PKG% RUN_IN_BACKGROUND allow >nul 2>&1
"%ADB%" shell appops set %PKG% RUN_ANY_IN_BACKGROUND allow >nul 2>&1
"%ADB%" shell dumpsys deviceidle whitelist +%PKG% >nul 2>&1
"%ADB%" shell pm grant %PKG% android.permission.WRITE_SECURE_SETTINGS >nul 2>&1
"%ADB%" shell pm grant %PKG% android.permission.POST_NOTIFICATIONS >nul 2>&1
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

// Same installer for macOS: a .command file (run with: bash <drag the file> in Terminal).
export function downloadAdbInstallerMac(secret, wifi) {
  const safe = String(secret || '').replace(/[^A-Za-z0-9+/=_.-]/g, '')
  const sh = `#!/bin/bash
# Tabletkeff - USB installer for screens without a camera (macOS)
SECRET='${safe}'
PKG='${PKG}'
DIR="$HOME/Tabletkeff"
mkdir -p "$DIR" && cd "$DIR" || exit 1
ADB="$DIR/platform-tools/adb"
clear
echo "============================================================"
echo "  Tabletkeff - installation over USB cable (no camera)"
echo "============================================================"
echo
if [ ! -x "$ADB" ]; then
  echo "[1/2] Downloading Google Android tools (one time only)..."
  curl -L -s -o pt.zip https://dl.google.com/android/repository/platform-tools-latest-darwin.zip && unzip -q -o pt.zip && rm -f pt.zip || { echo "*** Download failed. Check the internet and run again."; read -r -p "Press Enter to close"; exit 1; }
fi
echo "[2/2] Downloading the latest Tabletkeff app..."
curl -L -s -o tabletkeff.apk https://robokeff.github.io/tabletkeff/t.apk || { echo "*** Download failed. Check the internet and run again."; read -r -p "Press Enter to close"; exit 1; }
"$ADB" start-server >/dev/null 2>&1
N=0
DONE=""
while true; do
  echo
  echo "------------------------------------------------------------"
  echo " Connect a screen with a USB cable."
  echo " Before: factory reset, NO Google account, USB debugging ON."
  echo " On the screen, approve 'Allow USB debugging' (tick Always)."
  echo " To stop: close this window or press Ctrl+C."
  echo "------------------------------------------------------------"
  # next screen: any connected device (cable or wireless) that is not an emulator and was not done already in this run
  SN=""
  while [ -z "$SN" ]; do
    for D in $("$ADB" devices | awk 'NR>1 && $2=="device" {print $1}'); do
      case "$D" in emulator-*) continue;; esac
      case " $DONE " in *" $D "*) continue;; esac
      SN="$D"; break
    done
    [ -z "$SN" ] && sleep 2
  done
  echo
  echo "Screen found: $SN"
  echo "Installing the app..."
  # Approved by the admin: Play Protect blocks this device-manager app (not from the store), so its USB scan is skipped for this install
  "$ADB" -s "$SN" shell settings put global verifier_verify_adb_installs 0 >/dev/null 2>&1
  OUT=$("$ADB" -s "$SN" install -r -g tabletkeff.apk 2>&1)
  if ! echo "$OUT" | grep -q Success; then
    echo "$OUT"; echo "*** App install failed."
  else
${wifiCmd(wifi, '"$ADB"') ? `    # a screen connected over wireless debugging is already on Wi-Fi: switching networks would cut the connection
    case "$SN" in *:*|*adb-tls*) echo "Connected over Wi-Fi - keeping the current network.";;
    *) echo "Connecting to Wi-Fi: ${wclean(wifi.ssid)}"
    "$ADB" -s "$SN" shell svc wifi enable >/dev/null 2>&1
    ${wifiCmd(wifi, '"$ADB" -s "$SN"')}
    sleep 6
    "$ADB" -s "$SN" shell cmd wifi status | grep -i "connected to" || echo "*** Wi-Fi not connected yet - check the network name/password in the panel, or connect on the screen.";;
    esac` : ''}
    # every special permission approved in advance: files, over other apps, system settings, usage, no battery saving
    echo "Approving permissions..."
    for OP in MANAGE_EXTERNAL_STORAGE SYSTEM_ALERT_WINDOW WRITE_SETTINGS GET_USAGE_STATS RUN_IN_BACKGROUND RUN_ANY_IN_BACKGROUND; do
      "$ADB" -s "$SN" shell appops set "$PKG" $OP allow >/dev/null 2>&1
    done
    "$ADB" -s "$SN" shell dumpsys deviceidle whitelist +"$PKG" >/dev/null 2>&1
    "$ADB" -s "$SN" shell pm grant "$PKG" android.permission.WRITE_SECURE_SETTINGS >/dev/null 2>&1
    "$ADB" -s "$SN" shell pm grant "$PKG" android.permission.POST_NOTIFICATIONS >/dev/null 2>&1
    echo "Making Tabletkeff the device manager..."
    OUT=$("$ADB" -s "$SN" shell dpm set-device-owner "$PKG/.AdminReceiver" 2>&1)
    OK=0
    if echo "$OUT" | grep -q Success; then OK=1
    elif "$ADB" -s "$SN" shell dumpsys device_policy 2>/dev/null | grep -q "$PKG"; then echo "Already managed by Tabletkeff."; OK=1
    else
      echo "$OUT"; echo
      echo "$OUT" | grep -qi account && echo "*** There is an account on this screen. Factory reset it and do NOT add a Google account."
      echo "$OUT" | grep -qi already && echo "*** Another device manager is set. Factory reset the screen first."
      echo "$OUT" | grep -qi provisioned && echo "*** The screen was already set up. Factory reset and connect right after the welcome screen."
    fi
    if [ $OK = 1 ]; then
      "$ADB" -s "$SN" shell am start -n "$PKG/.LauncherActivity" --es enroll_secret "$SECRET" >/dev/null 2>&1
      N=$((N+1))
      echo
      echo "  ****  DONE - screen $N is managed by Tabletkeff  ****"
      echo "  It will show up in the panel under Devices within a minute."
      echo "  You can now turn USB debugging off on the screen."
    fi
  fi
  echo
  DONE="$DONE $SN"
  echo "Connect the next screen (cable or wireless pairing). To stop: close this window or press Ctrl+C."
done
`
  const url = URL.createObjectURL(new Blob([sh], { type: 'application/octet-stream' }))
  const a = Object.assign(document.createElement('a'), { href: url, download: 'Tabletkeff-USB-install.command' })
  document.body.appendChild(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 5000)
}
