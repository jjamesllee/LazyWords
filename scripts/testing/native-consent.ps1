param([int]$BrowserProcessId, [string]$FixtureDirectory)
$ErrorActionPreference = 'Stop'

$readyPath = Join-Path $FixtureDirectory 'native-consent-ready'
$approvePath = Join-Path $FixtureDirectory 'native-consent-approve'
$resultPath = Join-Path $FixtureDirectory 'native-consent-result'
$observedPath = Join-Path $FixtureDirectory 'native-consent-observed'

try {
    Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
    $root = [Windows.Automation.AutomationElement]::RootElement
    $processMatch = [Windows.Automation.PropertyCondition]::new([Windows.Automation.AutomationElement]::ProcessIdProperty, $BrowserProcessId)
    $trueCondition = [Windows.Automation.Condition]::TrueCondition
    $deadline = [DateTime]::UtcNow.AddSeconds(30)
    $attempted = $false
    while ([DateTime]::UtcNow -lt $deadline) {
      try {
        $windows = $root.FindAll([Windows.Automation.TreeScope]::Children, $processMatch)
        foreach ($window in $windows) {
            $elements = $window.FindAll([Windows.Automation.TreeScope]::Descendants, $trueCondition)
            $observed = @($elements | Where-Object { $_.Current.Name -match 'permission|lazywords\.test|^(Allow|Deny|Cancel|Approve)$' } |
                ForEach-Object { $_.Current.ControlType.ProgrammaticName + ' ' + $_.Current.Name } | Select-Object -Unique -First 20)
            if ($observed.Count) { Set-Content -LiteralPath $observedPath -Value $observed }
            $dialogs = @($elements | Where-Object {
                $_.Current.ControlType -eq [Windows.Automation.ControlType]::Window -and
                    $_.Current.Name -in @('"LazyWords" has requested additional permissions.', 'Extension additional permissions')
            })
            foreach ($dialog in $dialogs) {
                $children = $dialog.FindAll([Windows.Automation.TreeScope]::Descendants, $trueCondition)
                $appText = @($children | Where-Object { $_.Current.Name -eq '"LazyWords" has requested additional permissions.' })
                $hostText = @($children | ForEach-Object { $_.Current.Name.TrimStart([char]0x2022).Trim() } |
                    Where-Object { $_ -like 'Read and change your data on *' })
                $allow = @($children | Where-Object {
                    $_.Current.Name -eq 'Allow' -and $_.Current.ControlType -eq [Windows.Automation.ControlType]::Button
                })
                if (!$appText.Count -or $hostText.Count -ne 1 -or $hostText[0] -ne 'Read and change your data on lazywords.test' -or $allow.Count -ne 1) {
                    continue
                }
                if (!(Test-Path -LiteralPath $readyPath)) {
                    Set-Content -LiteralPath $readyPath -Value 'lazywords.test'
                }
                if (Test-Path -LiteralPath $approvePath) {
                    $attempted = $true
                    $allow[0].GetCurrentPattern([Windows.Automation.InvokePattern]::Pattern).Invoke()
                    Set-Content -LiteralPath $resultPath -Value 'approved'
                    exit 0
                }
            }
        }
      } catch [System.Management.Automation.MethodInvocationException] {
          if ($attempted) { throw }
      }
        Start-Sleep -Milliseconds 250
    }
    throw 'No approved exact-origin LazyWords prompt was identified before the fixture deadline.'
} catch {
    $_.Exception.Message | Set-Content -LiteralPath $resultPath
    exit 1
}
