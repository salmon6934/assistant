param (
    [Parameter(Mandatory=$true)][string]$TextFile,
    [Parameter(Mandatory=$true)][string]$OutWav,
    [string]$Voice = "",
    [int]$Rate = 0,
    [int]$Volume = 100
)

$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.Speech

$text = Get-Content -Path $TextFile -Raw -Encoding UTF8
if ([string]::IsNullOrWhiteSpace($text)) {
    throw "Input text is empty."
}

$synth = New-Object System.Speech.Synthesis.SpeechSynthesizer
try {
    if (-not [string]::IsNullOrWhiteSpace($Voice)) {
        try {
            $synth.SelectVoice($Voice)
        } catch {
            # Fallback to default voice if requested voice is unavailable
        }
    }
    $synth.Rate = [Math]::Max(-10, [Math]::Min(10, $Rate))
    $synth.Volume = [Math]::Max(0, [Math]::Min(100, $Volume))
    $synth.SetOutputToWaveFile($OutWav)
    try {
        $escaped = [System.Security.SecurityElement]::Escape($text)
        $withShortCommas = $escaped -replace ',\s+', ' <break time="150ms"/> '
        $ssml = "<speak version='1.0' xmlns='http://www.w3.org/2001/10/synthesis' xml:lang='en-US'>$withShortCommas</speak>"
        $synth.SpeakSsml($ssml)
    } catch {
        $synth.Speak($text)
    }
    $synth.SetOutputToNull()
} finally {
    $synth.Dispose()
}
