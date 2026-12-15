param(
  [Parameter(Mandatory)][string]$Source,
  [Parameter(Mandatory)][string]$Build,
  [Parameter(Mandatory)][string]$Output
)
$ErrorActionPreference = 'Stop'
$Source = (Resolve-Path -LiteralPath $Source).Path
$Build = (Resolve-Path -LiteralPath $Build).Path
$Output = (New-Item -ItemType Directory -Path $Output).FullName
$branch = git -C $Source branch --show-current
if ($LASTEXITCODE -ne 0 -or $branch) { throw 'Use a dedicated detached Digital Breakdown worktree' }
$targets = @('AgentPlaytestProtocolTest', 'DataEngineReferenceTest', 'DataEngineCausalExperimentTest', 'DataEngineCheckpointTest')
foreach ($revision in @('fbac6269','c8c9be67','51fd8f47','280bccbc')) {
  $status = git -C $Source status --porcelain
  if ($LASTEXITCODE -ne 0 -or $status) { throw 'Expected a clean detached worktree' }
  git -C $Source switch --detach $revision
  if ($LASTEXITCODE -ne 0) { throw "Could not select $revision" }
  $timer = [Diagnostics.Stopwatch]::StartNew()
  cmake --build $Build --config Release --target $targets --parallel 8 *> (Join-Path $Output "$revision-build.log")
  $code = $LASTEXITCODE
  [ordered]@{ revision=$revision; elapsedMs=$timer.Elapsed.TotalMilliseconds; exitCode=$code } |
    ConvertTo-Json -Compress | Add-Content (Join-Path $Output 'build-timing.ndjson')
  if ($code -ne 0) { throw "Build failed for $revision" }
  node (Join-Path $PSScriptRoot 'incremental-verification.mjs') $Source $Build $Output
  if ($LASTEXITCODE -ne 0) { throw "Verification failed for $revision" }
}
