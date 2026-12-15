param(
  [Parameter(Mandatory)][string]$Repository,
  [Parameter(Mandatory)][string]$Inbox
)
$ErrorActionPreference = 'Stop'
$env:GIT_TERMINAL_PROMPT = '0'
$env:GCM_INTERACTIVE = 'Never'
$env:GIT_OPTIONAL_LOCKS = '0'

# Derived from the December 5 commit-only Get-RepositoryProgress.ps1.
$alias = 'Digital Breakdown'
$authority = 'indrolend/data-game:refs/heads/main'
function Measure-Git([string[]]$Arguments) {
  $lines = @(git -c credential.interactive=false -C $Repository @Arguments 2>$null)
  [pscustomobject]@{ code = $LASTEXITCODE; text = $lines -join "`n" }
}
function Read-Revision($Result) {
  if ($Result.code -eq 0 -and $Result.text -cmatch '^[0-9a-f]{40}$') { $Result.text }
}

$head = $null
$local = $null
$remote = $null
$status = 'unavailable-checkout'
$top = Measure-Git @('rev-parse','--show-toplevel')
if ($top.code -eq 0 -and (Resolve-Path -LiteralPath $Repository).Path -eq (Resolve-Path -LiteralPath $top.text).Path) {
  $origin = Measure-Git @('remote','get-url','origin')
  $status = 'missing-origin'
  if ($origin.code -eq 0) {
    $status = 'wrong-repository'
    if ($origin.text -cmatch '^(https://github\.com/|git@github\.com:)indrolend/data-game(?:\.git)?$') {
      $head = Read-Revision (Measure-Git @('rev-parse','--verify','HEAD'))
      $local = Read-Revision (Measure-Git @('rev-parse','--verify','refs/heads/main'))
      # Query the approved remote directly. Checkout config cannot substitute origin here.
      $ref = Measure-Git @('ls-remote','--refs','--exit-code','https://github.com/indrolend/data-game.git','refs/heads/main')
      $status = 'remote-unavailable'
      if ($ref.code -eq 2) { $status = 'remote-ref-missing' }
      if ($ref.code -eq 0 -and $ref.text -cmatch '^([0-9a-f]{40})\s+refs/heads/main$') {
        $remote = $Matches[1]
        $status = 'partial'
        if ($local -and $head) {
          $status = 'different-revisions'
          if ($local -eq $remote -and $head -eq $remote) { $status = 'aligned' }
        }
      }
    }
  }
}

$digest = [ordered]@{
  schema = 'commandhud.progress/v1'
  project = $alias
  authority = $authority
  checkoutHead = $head
  localMain = $local
  githubMain = $remote
  status = $status
  check = 'unmeasured'
  job = 'unmeasured'
}
$canonical = ConvertTo-Json -InputObject $digest -Compress
$id = [Convert]::ToHexString([Security.Cryptography.SHA256]::HashData([Text.Encoding]::UTF8.GetBytes($canonical))).ToLowerInvariant()
$digest.id = $id
$digest.observedUtc = [DateTime]::UtcNow.ToString('o')
$delivery = 'unavailable'
if ($status -in @('aligned','different-revisions')) {
  [IO.Directory]::CreateDirectory($Inbox) | Out-Null
  $file = Join-Path $Inbox "$id.json"
  $temp = Join-Path $Inbox "$([Guid]::NewGuid()).tmp"
  try {
    [IO.File]::WriteAllText($temp, (ConvertTo-Json -InputObject $digest -Compress))
    try {
      [IO.File]::Move($temp, $file)
      $delivery = 'local-receiver'
    } catch [IO.IOException] {
      if (!(Test-Path -LiteralPath $file -PathType Leaf)) { throw }
      # Refresh observation time without creating an additional delivery identity.
      [IO.File]::Move($temp, $file, $true)
      $delivery = 'no-changes'
    }
  } finally {
    if (Test-Path -LiteralPath $temp) { Remove-Item -LiteralPath $temp }
  }
}
ConvertTo-Json -InputObject @{ delivery = $delivery; digest = $digest } -Depth 4 -Compress
