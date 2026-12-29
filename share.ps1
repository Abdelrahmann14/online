# Lets the published site (GitHub Pages) use the API running on this computer,
# from any phone or laptop, for as long as this window stays open.
#
# Start the API first, then run this. Stop it with Ctrl+C: the site then goes
# back to its display-only version. (Closing the window ends the tunnel too, but
# leaves the site looking for it until this is run again: visitors then see the
# landing page from its saved files, and nobody can sign in.) Needs cloudflared.exe
# (path below) and the GitHub CLI signed in to the repository's account.
$ErrorActionPreference = 'Stop'
$repo = 'Abdelrahmann14/online'
$exe = Join-Path $HOME 'cloudflared\cloudflared.exe'
$log = Join-Path $env:TEMP 'online-tunnel.log'

try { Invoke-RestMethod 'http://localhost:8001/api/health' -TimeoutSec 5 | Out-Null }
catch { Write-Host 'The API is not running on port 8001. Start it first.' -ForegroundColor Red; exit 1 }

$env:GH_TOKEN = gh auth token -u ($repo -split '/')[0]
if (Test-Path $log) { Remove-Item $log }
# In this window, not in a hidden one of its own: that one outlived this window
# when it was closed, and kept the server open to the internet unnoticed.
$tunnel = Start-Process $exe -ArgumentList 'tunnel', '--no-autoupdate', '--url', 'http://localhost:8001', '--logfile', "`"$log`"" -NoNewWindow -RedirectStandardError "$log.err" -PassThru
$announced = $false
try {
    $url = $null
    foreach ($i in 1..60) {
        Start-Sleep 1
        if ($tunnel.HasExited) { throw 'The tunnel stopped before it started.' }
        if ((Test-Path $log) -and ((Get-Content $log -Raw) -match 'https://(?!api\.)[a-z0-9-]+\.trycloudflare\.com')) { $url = $Matches[0]; break }
    }
    if (-not $url) { throw 'No tunnel address after a minute.' }
    gh variable set API_URL -R $repo --body "$url/api"
    $announced = $true
    gh workflow run pages.yml -R $repo
    Write-Host "Tunnel: $url"
    Write-Host 'The site uses this computer in about a minute. Keep this window open; stop it with Ctrl+C.' -ForegroundColor Green
    $tunnel.WaitForExit()
}
finally {
    if (-not $tunnel.HasExited) { Stop-Process -Id $tunnel.Id }
    if ($announced) {
        gh variable delete API_URL -R $repo
        gh workflow run pages.yml -R $repo
        Write-Host 'Stopped. The site goes back to display only in about a minute.'
    }
}
