$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot
if (!(Test-Path ".\.venv\Scripts\python.exe")) { throw "Run Start.bat once, then stop it first." }
$localUser = Read-Host "Existing LifeAdmin username for reminders"
$hostName = Read-Host "Your provider's trusted SMTP SSL hostname (port 465)"
$address = Read-Host "Your own email address (sender and recipient)"
$at = Read-Host "Daily time in IST (HH:mm, default 09:00)"
if (!$at) { $at = "09:00" }
if ($at -notmatch '^([01][0-9]|2[0-3]):[0-5][0-9]$') {throw "Invalid time"}
if ($hostName -notmatch '^[a-zA-Z0-9.-]+$') {throw "Invalid host"}
Write-Host "Sends dates, record types and urgency to $address once daily after $at IST via $hostName. This may start immediately."
if ((Read-Host "Type YES to enable for this session") -cne "YES") {exit}
$secret = Read-Host "Provider app password" -AsSecureString
try {
    $env:LIFEADMIN_USER = $localUser
    $env:LIFEADMIN_SMTP = $hostName
    $env:LIFEADMIN_ADDRESS = $address
    $env:LIFEADMIN_TIME = $at
    $env:LIFEADMIN_PASSWORD = [System.Net.NetworkCredential]::new("",$secret).Password
    $env:LIFEADMIN_MAIL = "YES"
    & .\.venv\Scripts\python.exe start.py
} finally {
    Remove-Item Env:LIFEADMIN_USER,Env:LIFEADMIN_PASSWORD,Env:LIFEADMIN_MAIL,Env:LIFEADMIN_SMTP,Env:LIFEADMIN_TIME,Env:LIFEADMIN_ADDRESS -ErrorAction SilentlyContinue
}
