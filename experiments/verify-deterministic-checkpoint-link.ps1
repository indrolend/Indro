param(
  [Parameter(Mandatory)][string]$Source,
  [Parameter(Mandatory)][string]$Original,
  [Parameter(Mandatory)][string]$Dependencies,
  [Parameter(Mandatory)][string]$Output
)

$ErrorActionPreference = 'Stop'
$Source = (Resolve-Path -LiteralPath $Source).Path
$Original = (Resolve-Path -LiteralPath $Original).Path
$Dependencies = (Resolve-Path -LiteralPath $Dependencies).Path
$Output = (New-Item -ItemType Directory -Path $Output).FullName
$marker = '^CHECKPOINT_REGRESSION_OK '
$timer = [Diagnostics.Stopwatch]::StartNew()
function Get-CheckpointBehavior($executable) {
  $lines = & $executable
  if ($LASTEXITCODE -ne 0 -or -not ($lines -match $marker)) { throw "Checkpoint oracle failed for $executable" }
  @($lines -replace ' (evaluate|execute)_ms=[0-9.]+', '')
}
$oracle = Get-CheckpointBehavior $Original
$records = foreach ($name in @('first', 'second')) {
  $build = Join-Path $Output $name
  cmake -S $Source -B $build "-DFETCHCONTENT_SOURCE_DIR_GLFW=$Dependencies/glfw-src" "-DFETCHCONTENT_SOURCE_DIR_MINIAUDIO=$Dependencies/miniaudio-src" '-DCMAKE_EXE_LINKER_FLAGS=/Brepro' *> (Join-Path $Output "$name-configure.log")
  if ($LASTEXITCODE -ne 0) { throw "CMake configure failed for $name" }
  cmake --build $build --config Release --target DataEngineCheckpointTest --parallel 8 *> (Join-Path $Output "$name-build.log")
  if ($LASTEXITCODE -ne 0) { throw "CMake build failed for $name" }
  $exe = Join-Path $build 'Release/DataEngineCheckpointTest.exe'
  $stable = Get-CheckpointBehavior $exe
  [ordered]@{ artifact = $exe; sha256 = (Get-FileHash -LiteralPath $exe).Hash
    matchesOracle = ($stable -join "`n") -ceq ($oracle -join "`n") }
}
$result = [ordered]@{ linkerFlag = '/Brepro'; elapsedMs = $timer.Elapsed.TotalMilliseconds
  oracle = $Original; oracleSha256 = (Get-FileHash -LiteralPath $Original).Hash; builds = @($records)
  byteIdentical = $records[0].sha256 -eq $records[1].sha256 }
$result | ConvertTo-Json -Depth 5 | Set-Content (Join-Path $Output 'results.json')
$result | ConvertTo-Json -Depth 5
if (@($records | Where-Object { -not $_.matchesOracle }).Count) { exit 1 }
