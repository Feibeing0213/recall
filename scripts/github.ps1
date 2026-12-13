#requires -Version 7.0
[CmdletBinding()]
param(
  [ValidateSet('check','fetch','push','runs','pages','selftest')]
  [string]$Action='check',
  [string]$ApprovedCommit
)
$ErrorActionPreference='Stop'
$PSNativeCommandUseErrorActionPreference=$false
$repo='Feibeing0213/recall'
$remote="https://github.com/$repo.git"

function Get-RecallFailure([string]$Message) {
  if ($Message -match '407|proxy authentication') { return 'PROXY_AUTH' }
  if ($Message -match 'rate limit|HTTP 429') { return 'RATE_LIMIT' }
  if ($Message -match '401|403|authentication failed|permission denied|could not read Username|gh auth login|invalid credentials|not logged') { return 'AUTH' }
  if ($Message -match 'non-fast-forward|rejected|fetch first|protected branch') { return 'GIT_REJECTED' }
  if ($Message -match 'certificate|SSL verification') { return 'TLS' }
  if ($Message -match 'timed? out|timeout|could not resolve|name resolution|no such host|failed to connect|couldn.t connect|connection (reset|refused|closed)|network is unreachable|unexpected EOF|temporarily unavailable|HTTP (408|429|5\d\d)|returned error: (408|429|5\d\d)|无法解析|超时|无法连接|不知道这样的主机') { return 'NETWORK' }
  return 'CONFIG_OR_ACCESS'
}
function Invoke-RecallRetry([scriptblock]$Task) {
  for ($i=1;$i -le 3;$i++) {
    try { & $Task; return }
    catch {
      $kind=Get-RecallFailure $_.Exception.Message
      if ($kind -ne 'NETWORK' -or $i -eq 3) { throw "[$kind] $Action stopped after $i attempt(s). Local history preserved." }
      Write-Warning "Temporary network failure ($i/3)"
      if ($Action -ne 'selftest') { Start-Sleep -Seconds (2*$i) }
    }
  }
}
if ($Action -eq 'selftest') {
  $script:count=0
  Invoke-RecallRetry { $script:count++; if ($script:count -lt 3) {throw 'HTTP 503'} }
  if ($script:count -ne 3) { throw 'retry count' }
  foreach ($pair in @(@('HTTP 401','AUTH',1),@('HTTP 502','NETWORK',3),@('non-fast-forward','GIT_REJECTED',1))) {
    $script:count=0
    try {Invoke-RecallRetry { $script:count++;throw $pair[0] }; throw 'missing error'}
    catch { if (!$_.Exception.Message.Contains("[$($pair[1])]") -or $script:count -ne $pair[2]) { throw } }
  }
  Write-Output 'network selftest passed'
  return
}
function Invoke-RecallRemote([string]$Tool,[string[]]$Arguments) {
  Invoke-RecallRetry {
    $uri=if ($Tool -eq 'git') {[uri]"https://github.com/$repo"} else {[uri]'https://api.github.com/rate_limit'}
    $system=[Net.WebRequest]::GetSystemWebProxy()
    $proxy=$system.GetProxy($uri)
    $probe=@{Uri=$uri;Method='Get';TimeoutSec=12;SkipHttpErrorCheck=$true}
    if ($proxy -and $proxy -ne $uri -and !$system.IsBypassed($uri)) {
      $env:HTTPS_PROXY=$proxy.AbsoluteUri
      $probe.Proxy=$proxy
    } else { $env:HTTPS_PROXY=$savedProxy }
    try { $status=(Invoke-WebRequest @probe).StatusCode }
    catch { if ($_.Exception -is [Net.Http.HttpRequestException] -and $_.Exception.Message -notmatch 'certificate|SSL|TLS') {throw 'network timeout'}; throw }
    if ($status -ge 400 -and !($Tool -eq 'gh' -and $status -in 403,429)) {throw "HTTP $status"}
    $exe=if ($Tool -eq 'gh') { $ghPath } else { $Tool }
    $result=& $exe @Arguments 2>&1
    if ($LASTEXITCODE) { throw ($result -join ' ') }
    $result
  }
}
$savedProxy=$env:HTTPS_PROXY
$savedPrompt=$env:GIT_TERMINAL_PROMPT
Push-Location "$PSScriptRoot/.."
try {
  $env:GIT_TERMINAL_PROMPT='0'
  if ((git remote get-url origin) -ne $remote -or (git remote get-url --push origin) -ne $remote) {throw '[CONFIG] Unexpected origin'}
  $ghPath=(Get-Command gh -ErrorAction SilentlyContinue).Source
  if (!$ghPath) { $ghPath="$env:ProgramFiles/GitHub CLI/gh.exe" }
  if ($Action -in 'pages','runs','push' -and !(Test-Path -LiteralPath $ghPath)) { throw '[CONFIG] GitHub CLI missing' }
  switch ($Action) {
    check { Invoke-RecallRemote git @('ls-remote','origin','refs/heads/main') }
    fetch { Invoke-RecallRemote git @('fetch','origin','--tags') }
    pages { Invoke-RecallRemote gh @('api',"repos/$repo/pages",'--jq','{build_type,status,html_url}') }
    runs { Invoke-RecallRemote gh @('run','list','-R',$repo,'--workflow','deploy.yml','--limit','5') }
    push {
      if ($ApprovedCommit -notmatch '^[a-f0-9]{40}$' -or (git rev-parse HEAD) -ne $ApprovedCommit -or (git branch --show-current) -ne 'main' -or (git status --porcelain)) { throw '[CONFIG] Require clean main and explicitly approved full HEAD SHA' }
      $source=Invoke-RecallRemote gh @('api',"repos/$repo/pages",'--jq','.build_type')
      if ($source -ne 'workflow') {throw '[DEPLOY] Select GitHub Actions as Pages source before pushing'}
      Invoke-RecallRemote git @('fetch','origin','main')
      git merge-base --is-ancestor origin/main $ApprovedCommit
      if ($LASTEXITCODE) { throw '[GIT_REJECTED] Reconcile remote main first' }
      Invoke-RecallRemote git @('push','--atomic','origin',"${ApprovedCommit}:refs/heads/main",'refs/tags/v1.0.0:refs/tags/v1.0.0')
    }
  }
} finally {
  $env:HTTPS_PROXY=$savedProxy
  $env:GIT_TERMINAL_PROMPT=$savedPrompt
  Pop-Location
}
