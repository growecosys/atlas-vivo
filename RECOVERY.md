# atlas-vivo-v15

Sites v15 (publicada conforme inventário) · acesso public · cloudflare
Origem c7ac88ee8b40ecc877ee42701e45fa3358bd4f33
Árvore 9dd6fcf38991eff00d8131266b0116b0236a4a84
Destino pretendido growecosys/atlas-vivo (privado). Nenhum envio ao GitHub.

69 arquivos de origem verificados pelo hash de blob. 68 idênticos. Arquivos alterados ou omitidos no pacote portátil:

- .openai/hosting.json

O manifesto .openai/hosting.json mantém apenas bindings e opções portáteis. Sem vínculo ativo com a implantação original. Metadados originais em provenance.json. README de migração adaptado do arquivo Grow_Repository_READMEs.zip. O README original, quando existente, foi mantido.

## Validação local

Node 24.24.0 e npm 11.21.3. Dependências instaladas em cópia isolada e reutilizadas para a validação da cópia filtrada. Rede externa de aplicação não exercitada. Comandos verificados em ambiente de teste:

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm run build
npm test
```

18 testes passaram. GET / local retornou HTML 200.

Worker, D1, WASM, contrato e dados geográficos de referência. Sem recomputar as bases geográficas, enviar e-mails ou publicar contratos.

Sem bancos de produção, sessões reais, transações ou deploy. Serviços que confiam em cabeçalhos de identidade do Sites precisam de uma camada confiável de autenticação antes de exposição fora da plataforma. A visibilidade custom requer revisar a lista de colaboradores do destino privado. Este snapshot não constitui autorização de distribuição.
