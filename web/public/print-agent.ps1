<#
  Programa de impressão do RVendas para a impressora térmica.

  O navegador só imprime página como imagem, e a térmica instalada com o driver "Generic / Text Only"
  (como o sistema antigo usa) imprime imagem em branco. Este programa recebe a notinha em texto do
  RVendas, em http://127.0.0.1:9123, e manda os bytes direto para a impressora, como o sistema antigo.

  Instalar: clique com o botão direito no arquivo > "Executar com o PowerShell" e escolha a impressora.
  Ele passa a abrir sozinho com o Windows, escondido. Rodar de novo troca a impressora.
  Configuração: %LOCALAPPDATA%\RVendas\print-agent.json (printer, columns, codepage, feed, cut).
  "cut" é o comando de corte em hexadecimal, ex.: "1D 56 01" (ESC/POS) ou "1B 6D" (Bematech).
  Para testar sem papel, use "FILE:C:\caminho\saida.txt" como impressora.
#>
param(
  [switch]$Serve
)
$ErrorActionPreference = 'Stop'
$Port = 9123
$Dir = Join-Path $env:LOCALAPPDATA 'RVendas'
$ConfigPath = Join-Path $Dir 'print-agent.json'
$LogPath = Join-Path $Dir 'print-agent.log'
$Target = Join-Path $Dir 'print-agent.ps1'
# Só o RVendas pode mandar imprimir: outros sites abertos no navegador são recusados.
$Origins = @('https://estoque.rvendas.com', 'https://www.estoque.rvendas.com', 'https://rvendas.com', 'https://www.rvendas.com', 'http://localhost:5173')

Add-Type -TypeDefinition @'
using System;
using System.ComponentModel;
using System.Runtime.InteropServices;

public static class RawPrinter {
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
  public class DocInfo { public string Name; public string OutputFile; public string DataType; }

  [DllImport("winspool.drv", CharSet = CharSet.Unicode, SetLastError = true)]
  static extern bool OpenPrinter(string name, out IntPtr handle, IntPtr defaults);
  [DllImport("winspool.drv", SetLastError = true)]
  static extern bool ClosePrinter(IntPtr handle);
  [DllImport("winspool.drv", CharSet = CharSet.Unicode, SetLastError = true)]
  static extern int StartDocPrinter(IntPtr handle, int level, [In] DocInfo info);
  [DllImport("winspool.drv", SetLastError = true)]
  static extern bool EndDocPrinter(IntPtr handle);
  [DllImport("winspool.drv", SetLastError = true)]
  static extern bool StartPagePrinter(IntPtr handle);
  [DllImport("winspool.drv", SetLastError = true)]
  static extern bool EndPagePrinter(IntPtr handle);
  [DllImport("winspool.drv", SetLastError = true)]
  static extern bool WritePrinter(IntPtr handle, byte[] data, int length, out int written);

  // Trabalho RAW: o spooler entrega os bytes à porta sem passar pelo driver.
  public static void Send(string printer, string title, byte[] data) {
    IntPtr handle;
    if (!OpenPrinter(printer, out handle, IntPtr.Zero)) throw new Win32Exception(Marshal.GetLastWin32Error());
    try {
      if (StartDocPrinter(handle, 1, new DocInfo { Name = title, DataType = "RAW" }) == 0) throw new Win32Exception(Marshal.GetLastWin32Error());
      try {
        StartPagePrinter(handle);
        int written;
        if (!WritePrinter(handle, data, data.Length, out written) || written != data.Length) throw new Win32Exception(Marshal.GetLastWin32Error());
        EndPagePrinter(handle);
      } finally {
        EndDocPrinter(handle);
      }
    } finally {
      ClosePrinter(handle);
    }
  }
}
'@

function Read-Config {
  if (-not (Test-Path $ConfigPath)) { return $null }
  Get-Content $ConfigPath -Raw -Encoding UTF8 | ConvertFrom-Json
}

function Write-Log([string]$message) {
  Add-Content -Path $LogPath -Encoding UTF8 -Value ("{0:yyyy-MM-dd HH:mm:ss} {1}" -f (Get-Date), $message)
}

# Texto -> bytes da térmica: quebra de linha CR LF (como o driver de texto manda), página de código
# da impressora, avanço para passar da serrilha e, se configurado, o corte.
function Convert-Text($config, [string]$text) {
  $normalized = ($text -replace "`r`n", "`n" -replace "[\u00A0\u202F]", ' ') -replace "`n", "`r`n"
  $bytes = [System.Text.Encoding]::GetEncoding([int]$config.codepage).GetBytes($normalized + ("`r`n" * [int]$config.feed))
  if ($config.cut) {
    $cut = [byte[]]($config.cut -split '\s+' | Where-Object { $_ } | ForEach-Object { [Convert]::ToByte($_, 16) })
    $bytes = [byte[]]($bytes + $cut)
  }
  , $bytes
}

function Send-Text($config, [string]$text) {
  $bytes = Convert-Text $config $text
  if ($config.printer -like 'FILE:*') {
    [System.IO.File]::WriteAllBytes($config.printer.Substring(5), $bytes)
  } else {
    [RawPrinter]::Send($config.printer, 'RVendas', $bytes)
  }
}

function Get-TestText($config) {
  $columns = [int]$config.columns
  $ruler = (1..$columns | ForEach-Object { $_ % 10 }) -join ''
  @(
    'RVendas - teste de impressao'
    ''
    "A linha abaixo deve caber inteira ($columns colunas):"
    $ruler
    ''
    'Acentos: ÁÉÍÓÚ áéíóú ÂÊÔ âêô ÃÕ ãõ Ç ç Nº'
    'Se os acentos sairem errados, mude "codepage"'
    "em $ConfigPath"
  ) -join "`n"
}

# ---------- Servidor local (só 127.0.0.1) ----------

function Read-Request([System.Net.Sockets.NetworkStream]$stream) {
  $buffer = New-Object byte[] 65536
  $data = New-Object System.IO.MemoryStream
  while ($data.Length -lt 1048576) {
    $read = $stream.Read($buffer, 0, $buffer.Length)
    if ($read -le 0) { break }
    $data.Write($buffer, 0, $read)
    $bytes = $data.ToArray()
    # ASCII mapeia 1 byte para 1 caractere: as posições do texto são as dos bytes.
    $headEnd = [System.Text.Encoding]::ASCII.GetString($bytes).IndexOf("`r`n`r`n")
    if ($headEnd -lt 0) { continue }
    $head = [System.Text.Encoding]::ASCII.GetString($bytes, 0, $headEnd)
    $length = 0
    if ($head -match '(?im)^content-length:\s*(\d+)') { $length = [int]$Matches[1] }
    if ($bytes.Length -lt $headEnd + 4 + $length) { continue }
    $lines = $head -split "`r`n"
    $headers = @{}
    foreach ($line in ($lines | Select-Object -Skip 1)) {
      $i = $line.IndexOf(':')
      if ($i -gt 0) { $headers[$line.Substring(0, $i).Trim().ToLower()] = $line.Substring($i + 1).Trim() }
    }
    $method, $path, $null = $lines[0] -split ' '
    return @{ method = $method; path = $path; headers = $headers; body = [System.Text.Encoding]::UTF8.GetString($bytes, $headEnd + 4, $length) }
  }
  $null
}

function Send-Response([System.Net.Sockets.NetworkStream]$stream, [string]$status, [string]$origin, $payload) {
  $body = if ($null -eq $payload) { [byte[]]@() } else { [System.Text.Encoding]::UTF8.GetBytes(($payload | ConvertTo-Json -Compress)) }
  $head = "HTTP/1.1 $status`r`nContent-Type: application/json; charset=utf-8`r`nContent-Length: $($body.Length)`r`nConnection: close`r`n"
  if ($origin) {
    $head += "Access-Control-Allow-Origin: $origin`r`nVary: Origin`r`nAccess-Control-Allow-Methods: GET, POST, OPTIONS`r`n"
    $head += "Access-Control-Allow-Headers: content-type`r`nAccess-Control-Allow-Private-Network: true`r`n"
  }
  $headBytes = [System.Text.Encoding]::ASCII.GetBytes("$head`r`n")
  $stream.Write($headBytes, 0, $headBytes.Length)
  if ($body.Length) { $stream.Write($body, 0, $body.Length) }
}

function Invoke-Request($stream, $config) {
  $request = Read-Request $stream
  if (-not $request) { return }
  $origin = $request.headers['origin']
  if ($origin -and $Origins -notcontains $origin) {
    Send-Response $stream '403 Forbidden' $null @{ error = 'Site não autorizado a imprimir' }
    return
  }
  switch -regex ("$($request.method) $($request.path)") {
    '^OPTIONS ' { Send-Response $stream '204 No Content' $origin $null; return }
    '^GET /status' { Send-Response $stream '200 OK' $origin @{ ok = $true; printer = $config.printer; columns = [int]$config.columns }; return }
    '^POST /print' {
      try {
        $text = ($request.body | ConvertFrom-Json).text
        if (-not $text) { throw 'Notinha vazia' }
        Send-Text $config $text
        Send-Response $stream '200 OK' $origin @{ ok = $true }
      } catch {
        # O erro do Windows vem embrulhado pela chamada ao .NET; mostra só a mensagem dele.
        $message = if ($_.Exception.InnerException) { $_.Exception.InnerException.Message } else { $_.Exception.Message }
        Write-Log "erro ao imprimir: $message"
        Send-Response $stream '500 Internal Server Error' $origin @{ error = $message }
      }
      return
    }
    default { Send-Response $stream '404 Not Found' $origin @{ error = 'Rota desconhecida' } }
  }
}

function Start-Server {
  $config = Read-Config
  if (-not $config) { throw "Sem configuração em $ConfigPath. Rode o arquivo sem -Serve para instalar." }
  $listener = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Loopback, $Port)
  try { $listener.Start() } catch { Write-Log "porta $Port ocupada: o programa já está rodando"; return }
  Write-Log "ouvindo em 127.0.0.1:$Port, impressora $($config.printer)"
  while ($true) {
    $client = $listener.AcceptTcpClient()
    try {
      $stream = $client.GetStream()
      $stream.ReadTimeout = 2000
      Invoke-Request $stream $config
    } catch {
      Write-Log "erro na requisição: $($_.Exception.Message)"
    } finally {
      $client.Close()
    }
  }
}

# ---------- Instalação ----------

function Stop-Running {
  Get-CimInstance Win32_Process -Filter "Name = 'powershell.exe'" |
    Where-Object { $_.CommandLine -like '*print-agent.ps1*-Serve*' -and $_.ProcessId -ne $PID } |
    ForEach-Object { Stop-Process -Id $_.ProcessId -Force }
}

function Install-Agent {
  New-Item -ItemType Directory -Force -Path $Dir | Out-Null
  Write-Host ''
  Write-Host 'Programa de impressão do RVendas' -ForegroundColor Cyan
  Write-Host ''
  $printers = @(Get-Printer | Select-Object -ExpandProperty Name)
  for ($i = 0; $i -lt $printers.Count; $i++) { Write-Host ("  {0}) {1}" -f ($i + 1), $printers[$i]) }
  $choice = 0
  while ($choice -lt 1 -or $choice -gt $printers.Count) {
    [int]::TryParse((Read-Host 'Número da impressora térmica'), [ref]$choice) | Out-Null
  }
  $columns = 0
  $answer = Read-Host 'Letras por linha da térmica [48]'
  if (-not [int]::TryParse($answer, [ref]$columns) -or $columns -lt 20) { $columns = 48 }
  $old = Read-Config
  $config = [ordered]@{
    printer  = $printers[$choice - 1]
    columns  = $columns
    codepage = if ($old) { $old.codepage } else { 1252 }
    feed     = if ($old) { $old.feed } else { 5 }
    cut      = if ($old) { $old.cut } else { '' }
  }
  $config | ConvertTo-Json | Set-Content -Path $ConfigPath -Encoding UTF8

  if ($PSCommandPath -ne $Target) { Copy-Item -Path $PSCommandPath -Destination $Target -Force }
  Unblock-File -Path $Target
  $arguments = "-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$Target`" -Serve"
  $shortcut = (New-Object -ComObject WScript.Shell).CreateShortcut((Join-Path ([Environment]::GetFolderPath('Startup')) 'RVendas impressao.lnk'))
  $shortcut.TargetPath = (Get-Command powershell.exe).Source
  $shortcut.Arguments = $arguments
  $shortcut.WindowStyle = 7
  $shortcut.Save()

  Stop-Running
  Start-Process -FilePath (Get-Command powershell.exe).Source -ArgumentList $arguments -WindowStyle Hidden
  Write-Host ''
  Write-Host "Instalado. Impressora: $($config.printer). Abre sozinho quando o Windows liga." -ForegroundColor Green
  if ((Read-Host 'Imprimir uma página de teste? (S/n)') -notmatch '^[nN]') {
    try {
      Send-Text ([pscustomobject]$config) (Get-TestText ([pscustomobject]$config))
      Write-Host 'Página de teste enviada.'
    } catch {
      Write-Host "Não foi possível imprimir: $($_.Exception.Message)" -ForegroundColor Red
    }
  }
  Read-Host 'Tecle Enter para fechar'
}

if ($Serve) { Start-Server } else { Install-Agent }
