#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"

echo ""
echo "============================================================"
echo "  AcolhIA — Plugin de Apoio à Educação Especial Inclusiva"
echo "============================================================"
echo ""
echo "  Aviso: o AcolhIA é uma ferramenta de auxílio e não substitui"
echo "  a revisão por um profissional de educação inclusiva qualificado."
echo ""

if ! command -v node >/dev/null 2>&1; then
  echo "Ainda falta um programinha gratuito para o AcolhIA rodar aqui."
  echo "Ele se chama Node.js (versão LTS — seguro e gratuito)."
  echo ""
  echo "Como continuar:"
  echo "  • Opção fácil sem instalar nada: abra a pasta/arquivo pacote-web"
  echo "    para usar o AcolhIA direto no navegador (ChatGPT, Gemini ou Claude)."
  echo "  • Ou instale o Node.js em https://nodejs.org (botão verde LTS) e rode de novo."
  if command -v xdg-open >/dev/null 2>&1; then
    echo ""
    read -r -p "Quer abrir https://nodejs.org agora no navegador? (S/N): " ABRIR_SITE
    if [[ "$ABRIR_SITE" == "S" || "$ABRIR_SITE" == "s" ]]; then
      xdg-open "https://nodejs.org" >/dev/null 2>&1 || true
    fi
  fi
  exit 1
fi

NODE_MAJOR="$(node -p "parseInt(process.versions.node.split('.')[0], 10)" 2>/dev/null || echo 0)"
if [ "$NODE_MAJOR" -lt 20 ]; then
  echo "A versão do Node.js instalada aqui (v${NODE_MAJOR}) é antiga demais para o AcolhIA."
  echo "O AcolhIA precisa da versão 20 ou mais nova (LTS — gratuito em https://nodejs.org)."
  echo ""
  echo "Como continuar:"
  echo "  • Opção fácil sem atualizar nada: abra a pasta pacote-web"
  echo "    para usar o AcolhIA direto no navegador (ChatGPT, Gemini ou Claude)."
  echo "  • Ou atualize o Node.js em https://nodejs.org (botão verde LTS) e rode de novo."
  if command -v xdg-open >/dev/null 2>&1; then
    echo ""
    read -r -p "Quer abrir https://nodejs.org agora no navegador? (S/N): " ABRIR_SITE
    if [[ "$ABRIR_SITE" == "S" || "$ABRIR_SITE" == "s" ]]; then
      xdg-open "https://nodejs.org" >/dev/null 2>&1 || true
    fi
  fi
  exit 1
fi

if [ ! -d "node_modules" ]; then
  echo "Preparando os arquivos do AcolhIA pela primeira vez (aguarde um instante)..."
  npm install
fi

if [ ! -f "dist/mcp/stdio.js" ]; then
  echo "Organizando o AcolhIA para o seu computador..."
  npm run build
fi

if [ ! -f "dist/pacote-web.zip" ]; then
  echo "Preparando os arquivos dos aplicativos de IA e do navegador..."
  npm run pack:all
fi

node scripts/installer.mjs
