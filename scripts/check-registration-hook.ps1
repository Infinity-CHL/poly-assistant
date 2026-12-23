# Local-only integration probe. Requires an isolated Supabase with the hook enabled.
$ErrorActionPreference = 'Stop'
$uri = 'http://127.0.0.1:54321/auth/v1/signup'
$email = "poly-hook-$([guid]::NewGuid().ToString('N'))@mailinator.com"
$body = @{ email = $email; password = "Aa1!$([guid]::NewGuid().ToString('N'))" } | ConvertTo-Json -Compress
try {
    Invoke-RestMethod -Uri $uri -Method Post -ContentType 'application/json' -Body $body | Out-Null
} catch {
    $response = $_.ErrorDetails.Message | ConvertFrom-Json
    if ($response.msg -ne 'poly_disposable_email' -and $response.message -ne 'poly_disposable_email') {
        throw "Unexpected signup rejection: $($_.ErrorDetails.Message)"
    }
    Write-Output 'PASS: direct signup rejected by registration hook'
    exit 0
}
throw 'FAIL: blocked signup was accepted; inspect the isolated local database.'
