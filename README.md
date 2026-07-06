Servidor de processamento de .xlsx

Objetivo
- Receber uploads .xlsx, extrair dados tabulares e imagens incorporadas, mapear imagens às células quando possível e retornar JSON com sheets + imagens.

Como usar (desenvolvimento)
1. Instalar dependências: npm install
2. Iniciar: npm start
3. Endpoint: POST /api/upload-xlsx (form field name: file)
   - Para receber imagens inline (base64) use ?inline=true
4. Resposta: { jobId, sheets, images } — imagens servidas em /uploads/<jobId>/

Observações e recomendações
- Para arquivos muito grandes, mover processamento para filas (BullMQ/Redis) e usar armazenamento externo (S3).
- Se for hospedar no Hostinger, ajuste limites PHP/servidor e timeouts adequadamente.
- A extração tenta mapear imagens às células lendo xl/drawings/*.xml e seus .rels; mapeamento pode falhar para objetos complexos.

Arquivos criados
- server/upload.js: rota de upload e configuração
- server/processXlsx.js: lógica de parsing (JSZip, SheetJS, fast-xml-parser)
- public/uploads/: local para imagens extraídas
- public/test_upload.html: página de teste (formulário simples)

Posso adaptar para TypeScript, adicionar fila e S3 se desejar.