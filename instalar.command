#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
cd "$SCRIPT_DIR"

echo ""
echo "============================================================"
echo "  AcolhIA — Plugin de Apoio à Educação Especial Inclusiva (Mac)"
echo "============================================================"
echo ""
echo "  Aviso: o AcolhIA é uma ferramenta de auxílio e não substitui"
echo "  a revisão por um profissional de educação inclusiva qualificado."
echo ""

if ! command -v node >/dev/null 2>&1; then
  echo "Ainda falta um programinha gratuito para o AcolhIA rodar neste Mac."
  echo "Ele se chama Node.js (é seguro e gratuito, como um leitor de PDF)."
  echo ""
  echo "Como instalar em 1 minuto:"
  echo "  1. Acesse https://nodejs.org"
  echo "  2. Clique no botão verde escrito 'Download Node.js (LTS)'"
  echo "  3. Abra o arquivo baixado e avance até concluir"
  echo "  4. Depois, clique duas vezes em instalar.command novamente!"
  echo ""
  echo "Prefere NÃO instalar nada agora?"
  echo "  Use o AcolhIA direto no ChatGPT, Gemini ou Claude pelo navegador"
  echo "  abrindo a pasta/arquivo pacote-web."
  echo ""
  read -r -p "Quer que eu abra o site oficial do Node.js agora? (S/N): " ABRIR_SITE
  if [[ "$ABRIR_SITE" == "S" || "$ABRIR_SITE" == "s" ]]; then
    open "https://nodejs.org" || true
  fi
  read -r -p "Pressione Enter para fechar..."
  exit 1
fi

NODE_MAJOR="$(node -p "parseInt(process.versions.node.split('.')[0], 10)" 2>/dev/null || echo 0)"
if [ "$NODE_MAJOR" -lt 20 ]; then
  echo "A versão do Node.js instalada neste Mac (v${NODE_MAJOR}) é antiga demais para o AcolhIA."
  echo "O AcolhIA precisa da versão 20 ou mais nova (versão LTS gratuita)."
  echo ""
  echo "Como atualizar em 1 minuto:"
  echo "  1. Acesse https://nodejs.org e baixe o botão verde (LTS)"
  echo "  2. Instale o arquivo baixado e clique duas vezes em instalar.command novamente!"
  echo ""
  echo "Prefere NÃO atualizar agora?"
  echo "  Use o AcolhIA direto no navegador abrindo a pasta pacote-web."
  echo ""
  read -r -p "Quer que eu abra o site oficial do Node.js agora? (S/N): " ABRIR_SITE
  if [[ "$ABRIR_SITE" == "S" || "$ABRIR_SITE" == "s" ]]; then
    open "https://nodejs.org" || true
  fi
  read -r -p "Pressione Enter para fechar..."
  exit 1
fi

if [ ! -d "node_modules" ]; then
  echo "Preparando os arquivos do AcolhIA pela primeira vez (aguarde um instante)..."
  npm install
fi

if [ ! -f "dist/mcp/stdio.js" ]; then
  echo "Organizando o AcolhIA para o seu Mac..."
  npm run build
fi

if [ ! -f "dist/pacote-web.zip" ]; then
  echo "Preparando os arquivos dos aplicativos de IA e do navegador..."
  npm run pack:all
fi

node scripts/installer.mjs

echo ""
read -r -p "Pressione Enter para fechar esta janela..."
