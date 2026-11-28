@echo off
chcp 65001 >nul
setlocal
pushd "%~dp0"

echo.
echo ============================================================
echo   AcolhIA - Plugin de Apoio a Educacao Especial Inclusiva
echo ============================================================
echo.
echo   Aviso: o AcolhIA e uma ferramenta de auxilio e nao substitui
echo   a revisao por um profissional de educacao inclusiva qualificado.
echo.

where node >nul 2>nul
if errorlevel 1 (
  echo Ainda falta um programinha gratuito para o AcolhIA rodar neste PC.
  echo Ele se chama Node.js ^(e seguro e gratuito, como um leitor de PDF^).
  echo.
  echo Como instalar em 1 minuto:
  echo   1. Acesse https://nodejs.org
  echo   2. Clique no botao verde escrito "Download Node.js (LTS)"
  echo   3. Abra o arquivo baixado e clique em Avancar ate terminar
  echo   4. Depois, clique duas vezes aqui em instalar.bat novamente!
  echo.
  echo Prefere NAO instalar nada agora?
  echo   Voce pode usar o AcolhIA hoje mesmo no ChatGPT, Gemini ou Claude
  echo   pelo navegador abrindo a pasta/arquivo pacote-web!
  echo.
  set /p ABRIR_SITE="Quer que eu abra o site oficial do Node.js agora no navegador? (S/N): "
  if /i "%ABRIR_SITE%"=="S" start "" "https://nodejs.org"
  echo.
  pause
  popd
  exit /b 1
)

for /f "delims=" %%v in ('node -p "parseInt(process.versions.node.split('.')[0], 10)" 2^>nul') do set NODE_MAJOR=%%v
if not defined NODE_MAJOR set NODE_MAJOR=0
if %NODE_MAJOR% LSS 20 (
  echo A versao do Node.js instalada neste PC ^(v%NODE_MAJOR%^) e antiga demais para o AcolhIA.
  echo O AcolhIA precisa da versao 20 ou mais nova ^(versao LTS gratuita^).
  echo.
  echo Como atualizar em 1 minuto:
  echo   1. Acesse https://nodejs.org
  echo   2. Clique no botao verde escrito "Download Node.js (LTS)"
  echo   3. Abra o arquivo baixado e clique em Avancar ate terminar
  echo   4. Depois, clique duas vezes aqui em instalar.bat novamente!
  echo.
  echo Prefere NAO atualizar agora?
  echo   Use o AcolhIA direto no ChatGPT, Gemini ou Claude pelo navegador
  echo   abrindo a pasta pacote-web!
  echo.
  set /p ABRIR_SITE="Quer que eu abra o site oficial do Node.js agora no navegador? (S/N): "
  if /i "%ABRIR_SITE%"=="S" start "" "https://nodejs.org"
  echo.
  pause
  popd
  exit /b 1
)

if not exist "node_modules" (
  echo Preparando os arquivos do AcolhIA pela primeira vez ^(aguarde um instante^)...
  call npm install
  if errorlevel 1 (
    echo Nao foi possivel baixar os arquivos iniciais. Verifique se ha internet e tente de novo.
    pause
    popd
    exit /b 1
  )
)

if not exist "dist\mcp\stdio.js" (
  echo Organizando o AcolhIA para o seu computador...
  call npm run build
  if errorlevel 1 (
    pause
    popd
    exit /b 1
  )
)

if not exist "dist\pacote-web.zip" (
  echo Preparando os arquivos dos aplicativos de IA e do navegador...
  call npm run pack:all
  if errorlevel 1 (
    pause
    popd
    exit /b 1
  )
)

node scripts\installer.mjs
echo.
pause
popd
endlocal
