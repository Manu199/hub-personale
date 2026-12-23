# Mette la schermata di QG come salvaschermo della Fire TV Stick (Fire OS 7).
#   .\infra\fire-tv\fire-tv.ps1             installa
#   .\infra\fire-tv\fire-tv.ps1 spegnimento cambia dopo quanto si spegne lo schermo
#   .\infra\fire-tv\fire-tv.ps1 ripristina  rimette il salvaschermo e i tempi di Amazon
param([ValidateSet('installa', 'spegnimento', 'ripristina', 'costruisci')][string]$Azione = 'installa')
$ErrorActionPreference = 'Continue'
$state = Join-Path $PSScriptRoot '.state'
New-Item -ItemType Directory -Force $state | Out-Null
docker info *> $null
if ($LASTEXITCODE -ne 0) { throw 'Docker non risponde: apri Docker Desktop e riprova.' }
Write-Host 'Preparo gli strumenti: la prima volta servono alcuni minuti, poi pochi secondi...'
docker build -q -t qg-fire-tv $PSScriptRoot | Out-Null
if ($LASTEXITCODE -ne 0) { throw 'Non riesco a preparare gli strumenti: controlla la connessione a internet.' }
$mount = "${state}:/state"
if ($Azione -eq 'costruisci') { docker run --rm -v $mount qg-fire-tv build.sh }
else { docker run --rm -it -v $mount qg-fire-tv install.sh $Azione }
exit $LASTEXITCODE
