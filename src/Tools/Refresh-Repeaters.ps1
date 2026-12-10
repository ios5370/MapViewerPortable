# Refresh the offline amateur repeater snapshot from ARD and HearHam.
# The existing snapshot is kept unless both sources parse, the merge passes
# sanity checks, and the new file is written atomically.
[CmdletBinding()]
param(
    [string]$OutputPath = '',
    [int]$PruneOlderThanYears = 4,
    [switch]$PlanOnly,
    [switch]$Force
)

$ErrorActionPreference = 'Stop'

if ([string]::IsNullOrWhiteSpace($OutputPath)) {
    $root = Split-Path -Parent $PSScriptRoot
    $OutputPath = Join-Path $root 'Search\Repeaters\repeaters.json'
}
$OutputPath = [IO.Path]::GetFullPath($OutputPath)
$backupDir = Join-Path (Split-Path -Parent $OutputPath) 'backups'
$ArdUrl = 'https://raw.githubusercontent.com/d3mocide/ard-repeaterlist/refs/heads/main/MasterList/MasterRepeater.json'
$HearHamUrl = 'https://hearham.com/api/repeaters/v1'
$UsStates = @('Alabama','Alaska','Arizona','Arkansas','California','Colorado','Connecticut','Delaware','District of Columbia','Florida','Georgia','Hawaii','Idaho','Illinois','Indiana','Iowa','Kansas','Kentucky','Louisiana','Maine','Maryland','Massachusetts','Michigan','Minnesota','Mississippi','Missouri','Montana','Nebraska','Nevada','New Hampshire','New Jersey','New Mexico','New York','North Carolina','North Dakota','Ohio','Oklahoma','Oregon','Pennsylvania','Rhode Island','South Carolina','South Dakota','Tennessee','Texas','Utah','Vermont','Virginia','Washington','West Virginia','Wisconsin','Wyoming')
$UsStateCodes = @('AL','AK','AZ','AR','CA','CO','CT','DE','DC','FL','GA','HI','ID','IL','IN','IA','KS','KY','LA','ME','MD','MA','MI','MN','MS','MO','MT','NE','NV','NH','NJ','NM','NY','NC','ND','OH','OK','OR','PA','RI','SC','SD','TN','TX','UT','VT','VA','WA','WV','WI','WY','PR')

function ConvertTo-Number {
    param($Value, [double]$Fallback = 0)
    if ($null -eq $Value) { return $Fallback }
    $parsed = 0.0
    if ([double]::TryParse([string]$Value, [Globalization.NumberStyles]::Float, [Globalization.CultureInfo]::InvariantCulture, [ref]$parsed)) { return $parsed }
    return $Fallback
}
function Get-Band {
    param([double]$Frequency)
    if ($Frequency -ge 28 -and $Frequency -le 29.7) { return '10m' }
    if ($Frequency -ge 50 -and $Frequency -le 54) { return '6m' }
    if ($Frequency -ge 144 -and $Frequency -le 148) { return '2m' }
    if ($Frequency -ge 222 -and $Frequency -le 225) { return '1.25m' }
    if ($Frequency -ge 420 -and $Frequency -le 450) { return '70cm' }
    if ($Frequency -ge 462 -and $Frequency -le 467) { return 'GMRS' }
    return 'other'
}
function Test-UsCoordinate {
    param([double]$Lat, [double]$Lon)
    if ($Lat -ge 24 -and $Lat -le 50 -and $Lon -ge -125 -and $Lon -le -66) { return $true }
    if ($Lat -ge 51 -and $Lat -le 72 -and $Lon -ge -170 -and $Lon -le -130) { return $true }
    if ($Lat -ge 18 -and $Lat -le 23 -and $Lon -ge -161 -and $Lon -le -154) { return $true }
    return $false
}
function Get-StateHint {
    param([string]$City)
    if ([string]::IsNullOrWhiteSpace($City)) { return '' }
    foreach ($code in $UsStateCodes) {
        if ($City -match (',\s*' + [regex]::Escape($code) + '\b')) { return $code }
    }
    return ''
}
function Get-IsoDate {
    param($Value)
    if ($null -eq $Value) { return '' }
    $date = [datetime]::MinValue
    if ([datetime]::TryParse([string]$Value, [Globalization.CultureInfo]::InvariantCulture, [Globalization.DateTimeStyles]::AdjustToUniversal, [ref]$date)) {
        return $date.ToUniversalTime().ToString('yyyy-MM-dd')
    }
    return ''
}

Write-Output 'Downloading ARD and HearHam public repeater listings...'
$ardResponse = Invoke-WebRequest -Uri $ArdUrl -Headers @{ 'User-Agent' = 'PortableMapViewer/1.0 (manual repeater refresh)' } -TimeoutSec 90 -UseBasicParsing
$hearResponse = Invoke-WebRequest -Uri $HearHamUrl -Headers @{ 'User-Agent' = 'PortableMapViewer/1.0 (manual repeater refresh)' } -TimeoutSec 90 -UseBasicParsing
$ardText = if ($ardResponse.Content -is [byte[]]) { [Text.Encoding]::UTF8.GetString($ardResponse.Content) } else { [string]$ardResponse.Content }
$hearText = if ($hearResponse.Content -is [byte[]]) { [Text.Encoding]::UTF8.GetString($hearResponse.Content) } else { [string]$hearResponse.Content }
$ardParsed = $ardText | ConvertFrom-Json
$ard = if ($ardParsed -is [System.Array] -and $ardParsed.Count -eq 1 -and $ardParsed[0] -is [System.Array]) { @($ardParsed[0]) } else { @($ardParsed) }
$hearParsed = $hearText | ConvertFrom-Json
$hear = if ($hearParsed -is [System.Array] -and $hearParsed.Count -eq 1 -and $hearParsed[0] -is [System.Array]) { @($hearParsed[0]) } else { @($hearParsed) }
if ($ard.Count -lt 5000) { throw "ARD returned only $($ard.Count) records; refusing to update." }
if ($hear.Count -lt 10000) { throw "HearHam returned only $($hear.Count) records; refusing to update." }

$cutoff = if ($PruneOlderThanYears -gt 0) { (Get-Date).ToUniversalTime().AddYears(-1 * $PruneOlderThanYears) } else { [datetime]::MinValue }
$repeaters = New-Object System.Collections.ArrayList
$seen = @{}
$pruned = 0
$ardCount = 0
$ardDates = New-Object System.Collections.ArrayList
foreach ($item in $ard) {
    $state = [string]$item.state
    if ($UsStates -notcontains $state) { continue }
    $lat = ConvertTo-Number $item.latitude ([double]::NaN)
    $lon = ConvertTo-Number $item.longitude ([double]::NaN)
    $output = ConvertTo-Number $item.outputFrequency 0
    if ([double]::IsNaN($lat) -or [double]::IsNaN($lon) -or $output -le 0) { continue }
    if ($lat -lt -90 -or $lat -gt 90 -or $lon -lt -180 -or $lon -gt 180) { continue }
    $updated = Get-IsoDate $item.updatedDate
    if ($PruneOlderThanYears -gt 0 -and $updated) {
        $updatedDate = [datetime]::MinValue
        if ([datetime]::TryParse($updated, [Globalization.CultureInfo]::InvariantCulture, [Globalization.DateTimeStyles]::AdjustToUniversal, [ref]$updatedDate) -and $updatedDate -lt $cutoff) {
            $pruned += 1
            continue
        }
    }
    $key = ('{0}|{1:F3}|{2:F3}|{3:F3}' -f ([string]$item.callsign).ToUpperInvariant(), $output, $lat, $lon)
    if ($seen.ContainsKey($key)) { continue }
    $seen[$key] = $true
    $created = Get-IsoDate $item.createdDate
    if ($created) { [void]$ardDates.Add($created) }
    [void]$repeaters.Add([pscustomobject]@{
        id = [string]$item.repeaterId
        callsign = ([string]$item.callsign).Trim()
        output = $output
        input = ConvertTo-Number $item.inputFrequency 0
        offset = ConvertTo-Number $item.offset 0
        offsetSign = [string]$item.offsetSign
        band = if ($item.band) { [string]$item.band } else { Get-Band $output }
        mode = 'FM'
        group = 'ARD'
        ctcss = ConvertTo-Number $item.ctcssTx 0
        lat = $lat
        lon = $lon
        city = [string]$item.nearestCity
        county = [string]$item.county
        state = $state
        operational = [bool]$item.isOperational
        open = [bool]$item.isOpen
        coordinated = [bool]$item.isCoordinated
        ares = [bool]$item.ares
        races = [bool]$item.races
        skywarn = [bool]$item.skywarn
        created = $created
        updated = $updated
        description = ''
        url = 'https://github.com/d3mocide/ard-repeaterlist'
        owner = ''
        power = ''
        internetNode = ''
        source = 'ARD'
    })
    $ardCount += 1
}

$hearCount = 0
foreach ($item in $hear) {
    $lat = ConvertTo-Number $item.latitude ([double]::NaN)
    $lon = ConvertTo-Number $item.longitude ([double]::NaN)
    $frequency = ConvertTo-Number $item.frequency 0
    if ([double]::IsNaN($lat) -or [double]::IsNaN($lon) -or $frequency -le 0) { continue }
    if (-not (Test-UsCoordinate $lat $lon)) { continue }
    $output = $frequency / 1000000.0
    $offset = (ConvertTo-Number $item.offset 0) / 1000000.0
    $city = [string]$item.city
    $stateHint = Get-StateHint $city
    if (-not $stateHint -and ($city -match 'Canada|Mexico|Australia|England|Germany|France|Japan|Brazil|Spain|Italy|Netherlands|Belgium|Switzerland|Austria|Poland|Sweden|Norway|Finland|Denmark|Ireland|Scotland|Wales|New Zealand')) { continue }
    $key = ('{0}|{1:F3}|{2:F3}|{3:F3}' -f ([string]$item.callsign).ToUpperInvariant(), $output, $lat, $lon)
    if ($seen.ContainsKey($key)) { continue }
    $seen[$key] = $true
    $restriction = ([string]$item.restriction).ToUpperInvariant()
    $description = [string]$item.description
    $link = ''
    $linkMatch = [regex]::Match($description, 'https?://[^\s\)\]]+')
    if ($linkMatch.Success) { $link = $linkMatch.Value.TrimEnd('.', ',', ';') }
    [void]$repeaters.Add([pscustomobject]@{
        id = 'hearham-' + [string]$item.id
        callsign = ([string]$item.callsign).Trim()
        output = [math]::Round($output, 4)
        input = [math]::Round($output + $offset, 4)
        offset = [math]::Abs([math]::Round($offset, 4))
        offsetSign = if ($offset -lt 0) { '-' } else { '+' }
        band = Get-Band $output
        mode = if ($item.mode) { [string]$item.mode } else { 'FM' }
        group = if ($item.group) { [string]$item.group } else { 'HearHam' }
        ctcss = ConvertTo-Number $item.encode 0
        lat = $lat
        lon = $lon
        city = $city
        county = ''
        state = $stateHint
        operational = (ConvertTo-Number $item.operational 0) -eq 1
        open = -not ($restriction -match 'CLOSED|PRIVATE')
        coordinated = $false
        ares = $false
        races = $false
        skywarn = $false
        created = ''
        updated = ''
        description = $description.Trim()
        url = $link
        owner = ''
        power = [string]$item.power
        internetNode = [string]$item.internet_node
        source = 'HearHam'
    })
    $hearCount += 1
}

if (-not $repeaters.Count) { throw 'No valid U.S. repeaters were produced; refusing to update.' }
$existingCount = 0
if (Test-Path -LiteralPath $OutputPath -PathType Leaf) {
    try {
        $old = Get-Content -LiteralPath $OutputPath -Raw -Encoding UTF8 | ConvertFrom-Json
        $existingCount = [int]$old.count
    } catch { $existingCount = 0 }
}
if ($existingCount -gt 0 -and $repeaters.Count -lt [math]::Floor($existingCount * 0.7) -and -not $Force) {
    throw "New snapshot has $($repeaters.Count) records versus $existingCount existing; refusing without -Force."
}

$types = @{}
foreach ($type in @('2m','70cm','1.25m','6m','10m','GMRS','other')) { $types[$type] = 0 }
$operational = 0
foreach ($r in $repeaters) {
    if (-not $types.ContainsKey($r.band)) { $types[$r.band] = 0 }
    $types[$r.band] += 1
    if ($r.operational) { $operational += 1 }
}
$dates = @($ardDates | Sort-Object)
$dateRange = if ($dates.Count) { @{ from = $dates[0]; to = $dates[$dates.Count - 1] } } else { @{ from = ''; to = '' } }
$document = [pscustomobject]@{
    generatedAt = (Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ssZ')
    sources = @(
        @{ name = 'Amateur Repeater Directory (ARD)'; url = $ArdUrl; license = 'CC0-1.0' },
        @{ name = 'HearHam.com public repeater listing'; url = $HearHamUrl; license = 'Free to use in applications; verify terms' }
    )
    coverage = 'United States (merged ARD + HearHam)'
    count = $repeaters.Count
    operational = $operational
    ardCount = $ardCount
    hearhamCount = $hearCount
    prunedOlderThanYears = $PruneOlderThanYears
    pruned = $pruned
    types = $types
    dateRange = $dateRange
    repeaters = @($repeaters)
}

Write-Output ("ARD: {0}; HearHam: {1}; pruned older than {2} years: {3}; total: {4}" -f $ardCount, $hearCount, $PruneOlderThanYears, $pruned, $repeaters.Count)
if ($PlanOnly) { Write-Output 'Plan only: existing snapshot left untouched.'; exit 0 }

$json = $document | ConvertTo-Json -Depth 8
$parsed = $json | ConvertFrom-Json
if ([int]$parsed.count -ne $repeaters.Count) { throw 'Snapshot validation failed; existing file left untouched.' }

if (-not (Test-Path -LiteralPath (Split-Path -Parent $OutputPath))) {
    New-Item -ItemType Directory -Path (Split-Path -Parent $OutputPath) -Force | Out-Null
}
if (Test-Path -LiteralPath $OutputPath -PathType Leaf) {
    if (-not (Test-Path -LiteralPath $backupDir)) { New-Item -ItemType Directory -Path $backupDir -Force | Out-Null }
    $backup = Join-Path $backupDir ('repeaters-' + (Get-Date).ToString('yyyyMMdd-HHmmss') + '.json')
    Copy-Item -LiteralPath $OutputPath -Destination $backup -Force
    Get-ChildItem -LiteralPath $backupDir -Filter 'repeaters-*.json' -File |
        Sort-Object LastWriteTime -Descending |
        Select-Object -Skip 2 |
        Remove-Item -Force
    Write-Output ("Previous snapshot backed up to {0}" -f $backup)
}

$temp = $OutputPath + '.' + [Guid]::NewGuid().ToString('N') + '.tmp'
[IO.File]::WriteAllText($temp, $json, (New-Object System.Text.UTF8Encoding($false)))
Move-Item -LiteralPath $temp -Destination $OutputPath -Force
Write-Output ("Wrote {0} repeaters to {1}" -f $repeaters.Count, $OutputPath)
