# WA Leads — Cadência de mensagens no WhatsApp Web

Extensão de navegador (Chrome/Edge/Brave, Manifest V3) para trabalhar listas de leads no **WhatsApp Web**. Você cria listas, adiciona os números, define uma **cadência** (ex.: 1ª mensagem agora, 2ª em 3 dias, 3ª em 7 dias) e a extensão dispara as mensagens vencidas automaticamente toda vez que você abre o WhatsApp Web.

## Como funciona

- Cada **lista** tem uma **cadência** de mensagens. Cada passo tem um atraso em dias (contado a partir do momento em que o lead entra na lista) e o texto a enviar.
- Cada **lead** começa a cadência no momento em que é adicionado (`enrolledAt`). A extensão calcula quais passos já venceram e ainda não foram enviados.
- Ao abrir o `web.whatsapp.com`, o content script verifica as pendências e dispara as mensagens vencidas, uma a uma, com um intervalo aleatório entre elas.
- O ícone da extensão mostra um badge com a quantidade de mensagens pendentes.

## Instalação (modo desenvolvedor)

1. Abra `chrome://extensions` (ou `edge://extensions`).
2. Ative o **Modo do desenvolvedor**.
3. Clique em **Carregar sem compactação** e selecione esta pasta.
4. Fixe a extensão na barra para acessar o popup.

## Uso

1. Clique no ícone da extensão para abrir o popup.
2. **Nova lista** → dê um nome.
3. Em **Cadência de mensagens**, configure cada passo (dias + texto). Use `{nome}`, `{primeiro_nome}` para personalizar.
4. Em **Adicionar leads**, cole os números (um por linha):
   - `11999998888`
   - `Maria, 11988887777`
5. **Salvar lista**.
6. Abra o WhatsApp Web (ou clique em **Disparar** no popup). Com o disparo automático ligado, as mensagens vencidas são enviadas sozinhas após alguns segundos.

## Configurações

- **Disparo automático**: dispara ao abrir o WhatsApp Web.
- **Código do país padrão**: prefixado a números curtos (ex.: `55`).
- **Intervalo mín/máx entre envios**: atraso aleatório entre mensagens.
- **Limite de envios por dia**: trava de segurança diária.

## Estrutura

```
manifest.json      Configuração MV3
background.js      Service worker (badge + abrir/focar aba do WhatsApp)
content.js         Automação dentro do WhatsApp Web (fila + envio)
lib/core.js        Lógica compartilhada (storage, agendador, utils)
popup/             Interface de gerenciamento
```

## Avisos importantes

- Use com responsabilidade. Envio em massa pode violar os Termos de Serviço do WhatsApp e resultar em **bloqueio do número**. Prefira intervalos longos, limites diários baixos e mensagens personalizadas.
- O WhatsApp Web muda seu HTML com frequência. Se o envio parar de funcionar, os seletores em `content.js` (`findComposeBox`, `findSendButton`) podem precisar de ajuste.
- Mantenha a aba do WhatsApp Web aberta e logada durante os disparos.
# wpp-outbound-prospection
