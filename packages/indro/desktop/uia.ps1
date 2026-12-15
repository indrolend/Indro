param(
  [Parameter(Mandatory=$true)][string]$RequestJson
)

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes

function Property-Value($element, $name) {
  switch ($name) {
    'name' { return $element.Current.Name }
    'automationId' { return $element.Current.AutomationId }
    'controlType' { return $element.Current.ControlType.ProgrammaticName.Replace('ControlType.', '') }
    'className' { return $element.Current.ClassName }
    'enabled' { return $element.Current.IsEnabled }
    'offscreen' { return $element.Current.IsOffscreen }
    default { return $null }
  }
}

function Describe($element) {
  $patterns = @()
  if ($element.TryGetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern, [ref]$null)) { $patterns += 'invoke' }
  if ($element.TryGetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern, [ref]$null)) { $patterns += 'value' }
  if ($element.TryGetCurrentPattern([System.Windows.Automation.SelectionItemPattern]::Pattern, [ref]$null)) { $patterns += 'select' }
  if ($element.TryGetCurrentPattern([System.Windows.Automation.TogglePattern]::Pattern, [ref]$null)) { $patterns += 'toggle' }
  if ($element.TryGetCurrentPattern([System.Windows.Automation.ExpandCollapsePattern]::Pattern, [ref]$null)) { $patterns += 'expand' }
  $state = [ordered]@{}
  try { $state.value = $element.GetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern).Current.Value } catch {}
  try { $state.selected = $element.GetCurrentPattern([System.Windows.Automation.SelectionItemPattern]::Pattern).Current.IsSelected } catch {}
  try { $state.toggle = $element.GetCurrentPattern([System.Windows.Automation.TogglePattern]::Pattern).Current.ToggleState.ToString() } catch {}
  [ordered]@{
    name = $element.Current.Name
    automation_id = $element.Current.AutomationId
    control_type = $element.Current.ControlType.ProgrammaticName.Replace('ControlType.', '')
    class_name = $element.Current.ClassName
    enabled = $element.Current.IsEnabled
    offscreen = $element.Current.IsOffscreen
    process_id = $element.Current.ProcessId
    patterns = $patterns
    state = $state
  }
}

function Find-Window($ProcessId) {
  $condition = New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::ProcessIdProperty, [int]$ProcessId)
  $items = [System.Windows.Automation.AutomationElement]::RootElement.FindAll([System.Windows.Automation.TreeScope]::Children, $condition)
  if ($items.Count -eq 0) { throw 'AUTHORIZED_WINDOW_NOT_FOUND' }
  if ($items.Count -gt 1) { throw "AMBIGUOUS_WINDOW:$($items.Count)" }
  return $items[0]
}

function Find-Controls($window, $selector) {
  $all = $window.FindAll([System.Windows.Automation.TreeScope]::Descendants, [System.Windows.Automation.Condition]::TrueCondition)
  $found = @()
  foreach ($item in $all) {
    $match = $true
    foreach ($property in @('name','automationId','controlType','className')) {
      $expected = $selector.$property
      if ($null -ne $expected -and (Property-Value $item $property) -cne [string]$expected) { $match = $false; break }
    }
    if ($match) { $found += $item }
  }
  return ,$found
}

try {
  $request = $RequestJson | ConvertFrom-Json -Depth 20
  $window = Find-Window $request.pid
  switch ($request.operation) {
    'window.inspect' {
      $result = [ordered]@{ status='OBSERVED'; window=(Describe $window) }
    }
    'control.list' {
      $all = $window.FindAll([System.Windows.Automation.TreeScope]::Descendants, [System.Windows.Automation.Condition]::TrueCondition)
      $controls = @(); foreach ($item in $all) { $controls += (Describe $item) }
      $result = [ordered]@{ status='OBSERVED'; count=$controls.Count; controls=$controls }
    }
    { $_ -in @('control.inspect','control.invoke','control.setValue','control.select','control.toggle','control.expand') } {
      $matches = Find-Controls $window $request.selector
      if ($matches.Count -eq 0) { throw 'CONTROL_NOT_FOUND' }
      if ($matches.Count -gt 1) { throw "AMBIGUOUS_CONTROL:$($matches.Count)" }
      $target = $matches[0]
      if ($request.operation -eq 'control.inspect') {
        $result = [ordered]@{ status='OBSERVED'; control=(Describe $target) }
      } elseif ($request.operation -eq 'control.invoke') {
        $pattern = $target.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern)
        $pattern.Invoke()
        $result = [ordered]@{ status='SUBMITTED'; operation='invoke'; control=(Describe $target) }
      } elseif ($request.operation -eq 'control.setValue') {
        $pattern = $target.GetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern)
        if ($pattern.Current.IsReadOnly) { throw 'CONTROL_READ_ONLY' }
        $pattern.SetValue([string]$request.value)
        $actual = $target.GetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern).Current.Value
        $result = [ordered]@{ status='OBSERVED'; operation='setValue'; requested=[string]$request.value; actual=$actual; control=(Describe $target) }
      } elseif ($request.operation -eq 'control.select') {
        $target.GetCurrentPattern([System.Windows.Automation.SelectionItemPattern]::Pattern).Select()
        $selected = $target.GetCurrentPattern([System.Windows.Automation.SelectionItemPattern]::Pattern).Current.IsSelected
        $result = [ordered]@{ status='OBSERVED'; operation='select'; selected=$selected; control=(Describe $target) }
      } elseif ($request.operation -eq 'control.toggle') {
        $pattern = $target.GetCurrentPattern([System.Windows.Automation.TogglePattern]::Pattern); $before=$pattern.Current.ToggleState.ToString(); $pattern.Toggle(); $after=$target.GetCurrentPattern([System.Windows.Automation.TogglePattern]::Pattern).Current.ToggleState.ToString()
        $result = [ordered]@{ status='OBSERVED'; operation='toggle'; before=$before; after=$after; control=(Describe $target) }
      } else {
        $pattern=$target.GetCurrentPattern([System.Windows.Automation.ExpandCollapsePattern]::Pattern); $pattern.Expand()
        $after=$target.GetCurrentPattern([System.Windows.Automation.ExpandCollapsePattern]::Pattern).Current.ExpandCollapseState.ToString()
        $result=[ordered]@{ status='OBSERVED'; operation='expand'; state=$after; control=(Describe $target) }
      }
    }
    default { throw 'UNSUPPORTED_UIA_OPERATION' }
  }
  [ordered]@{ ok=$true; result=$result } | ConvertTo-Json -Depth 20 -Compress
  exit 0
} catch {
  [ordered]@{ ok=$false; error=$_.Exception.Message } | ConvertTo-Json -Depth 10 -Compress
  exit 1
}
