# 📊 Visualizador de Planilhas Excel - Guia de Instalação Hostinger

## ✨ O que está incluído

- ✅ Express.js server com API de upload XLSX
- ✅ 2 Visualizadores de planilhas (Padrão Excel + OnlyOffice)
- ✅ Extração automática de imagens embarcadas
- ✅ Suporte a múltiplas abas (sheets)
- ✅ Interface moderna e responsiva

## 🚀 Instalação em Hostinger (Node.js)

### 1. Upload do arquivo
1. Faça login no painel Hostinger
2. Acesse **Files** → **File Manager**
3. Navegue até a pasta do seu domínio
4. Faça upload do `task-dashboard-hostinger-final.zip`
5. Descompacte o arquivo (clique direito → Extract)

### 2. Instalar dependências
1. Abra um **Terminal** no File Manager (ícone de >_)
2. Execute:
```bash
cd public_html  # ou sua pasta de domínio
npm install
```
Aguarde até ver a mensagem `added X packages`

### 3. Iniciar o servidor
```bash
# Opção A: Iniciar em background
nohup npm start > app.log 2>&1 &

# Opção B: Com PM2 (mais estável - recomendado)
npm install -g pm2
pm2 start server/upload.js --name "xlsx-app"
pm2 startup
pm2 save
```

### 4. Configurar porta
- Hostinger usa por padrão a **porta 3000 ou a do seu domínio**
- Edite `.env` se precisa mudar:
```
PORT=3000
```

### 5. Acessar a aplicação
```
https://seudominio.com/
```

Você verá a página de escolha de visualizadores!

---

## 🔧 Configuração Avançada

### Aumentar limite de upload
Edite `server/upload.js`, linha 20:
```javascript
const upload = multer({ storage, limits: { fileSize: 500 * 1024 * 1024 } }); // Altere o valor
```

### Usar banco de dados para histórico
Atualmente os uploads são salvos em `/public/uploads/`
Para usar MongoDB ou PostgreSQL:
1. Instale o driver: `npm install mongodb` ou `npm install pg`
2. Modifique `server/upload.js` para salvar metadados no BD

### Ativar CORS para outro domínio
Edite `server/upload.js`:
```javascript
const cors = require('cors');
app.use(cors({
  origin: 'https://seuoutrodominio.com'
}));
```

---

## 📋 URLs Disponíveis

| URL | Descrição |
|-----|-----------|
| `/` | Página inicial com escolha de visualizadores |
| `/viewer-padrão.html` | Visualizador Excel padrão (RECOMENDADO) |
| `/viewer-onlyoffice.html` | Visualizador OnlyOffice |
| `/api/upload-xlsx` | API para upload (POST) |
| `/health` | Verificar status do servidor |

---

## 🐛 Troubleshooting

### "Cannot GET /"
- Confirme que `public/index.html` existe
- Reinicie: `pm2 restart xlsx-app`

### "Upload failed"
- Verifique se `/public/uploads/` e `/public/documents/` existem
- Aumente o limite de upload (veja seção Configuração)

### Servidor não inicia
- Verifique a porta (tente 3000, 5000, 8080)
- Veja logs: `cat app.log`

### Imagens não aparecem
- Confirme que o arquivo XLSX contém imagens embarcadas
- Tente o visualizador OnlyOffice que tem melhor suporte

---

## 💡 API Upload

### POST /api/upload-xlsx
Fazer upload de um arquivo XLSX

**Request:**
```bash
curl -X POST -F "file=@planilha.xlsx" http://localhost:4000/api/upload-xlsx?inline=true
```

**Response:**
```json
{
  "sheets": {
    "Vendas": [...],
    "Financeiro": [...]
  },
  "images": [
    {
      "filename": "image1.png",
      "sheet": "Vendas",
      "cell": "D2",
      "dataUrl": "data:image/png;base64,..."
    }
  ],
  "documentUrl": "/documents/uuid-planilha.xlsx"
}
```

---

## 🔐 Segurança

- Limite uploads por IP (configure em `.htaccess` se usar Apache)
- Valide tipos de arquivo (apenas .xlsx, .xls, .ods)
- Limpe uploads antigos regularmente (cron job)
- Use HTTPS (Hostinger fornece SSL gratuito)

---

## 📞 Suporte

Problemas? Verifique:
1. Logs em `/public/uploads/` e `app.log`
2. Console do navegador (F12)
3. Status do Node.js: `ps aux | grep node`

---

**Última atualização:** 2025-01-15
**Versão:** 1.0.0
