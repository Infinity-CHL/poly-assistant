param(
    [Parameter(Mandatory = $true)][string]$Email,
    [Parameter(Mandatory = $true)][guid]$ExpectedUserId,
    [ValidateSet('google','email,google')][string]$ExpectedProviders = 'email,google'
)
$ErrorActionPreference = 'Stop'
if ($Email -notmatch '^[A-Za-z0-9._%+\-]+@gmail\.com$') { throw 'Use a dedicated Gmail test account.' }
$emailValue = $Email.ToLowerInvariant()
$sql = @"
SELECT CASE WHEN count(DISTINCT u.id) = 1
 AND bool_and(u.id = '$ExpectedUserId'::uuid AND u.email_confirmed_at IS NOT NULL)
 AND count(i.id) = $($ExpectedProviders.Split(',').Count)
 AND string_agg(i.provider, ',' ORDER BY i.provider) = '$ExpectedProviders'
 THEN 'PASS' ELSE 'FAIL' END
FROM auth.users u LEFT JOIN auth.identities i ON i.user_id = u.id
WHERE lower(u.email) = '$emailValue';
"@
$result = docker exec supabase_db_poly-assistant psql -X -U postgres -d postgres -v ON_ERROR_STOP=1 -Atc $sql
if ($LASTEXITCODE -ne 0 -or ($result | Out-String).Trim() -ne 'PASS') { throw 'Local OAuth identity invariant failed.' }
Write-Output 'PASS: local account ID, confirmation and identity providers match.'
