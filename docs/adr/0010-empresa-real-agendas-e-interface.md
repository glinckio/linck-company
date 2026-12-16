# ADR-0010 — Empresa real, agendas externas, tempo real e interface recolhível

- Status: proposto · 2026-12-15 (pedido do diretor após o MVP)

## Contexto
O diretor (Gabriel Linck) aprovou o MVP e pediu: tirar os funcionários fictícios e ficar só
com a recepcionista **Danielly Laise**; interface menos poluída, com painéis que se escondem;
cadastro de eventos num modal; conexão com Google Agenda e com a agenda do Microsoft Teams
(Outlook/Microsoft 365); cores mais tecnológicas. Agentes de desenvolvimento ficam para o
fim, só quando ele pedir.

## Decisões
1. **Duas empresas.** `seedCompany` = empresa real (departamentos + Danielly,
   `EXECUTIVE_ASSISTANT` na mesa da recepção, sem projetos/agenda fictícios).
   `seedDemoCompany` = empresa fictícia de 14 pessoas, usada por testes, `pnpm demo` e
   `?demo` em desenvolvimento. Cada uma tem seu save (`empresa-virtual/company` e
   `empresa-virtual/demo`); o save antigo (`empresa-virtual/save`) é descartado.
2. **Tempo real.** `REALTIME_SPEED = 1/60` entra em `SIM_SPEEDS` (1 min virtual = 1 min
   real). A empresa real começa "agora" (`startDate` = relógio local) em tempo real e, ao
   abrir/voltar à aba, executa os minutos perdidos (até 7 dias; não volta no tempo).
3. **Agenda com origem.** `AgendaItem` ganha `source` (MANUAL/GOOGLE/MICROSOFT),
   `externalId` e `link`. Comando `SyncExternalAgenda` espelha um intervalo (upsert por id
   externo, remove o que sumiu); `RemoveAgendaSource` limpa uma fonte. Itens externos são
   só leitura e **não bloqueiam** horários (agendas reais se sobrepõem). Schema v4 com
   migração v3→v4 (`company.directorName`, campos da agenda).
4. **Conexões no navegador, só leitura, sem servidor.** Google: Google Identity Services
   (token model, `calendar.readonly`), script carregado só ao conectar, token em memória
   (~1 h). Microsoft: `@azure/msal-browser` (auth code + PKCE, `Calendars.Read`) + Graph
   `calendarView`; página `redirect.html` é a ponte de login do MSAL v5. Client IDs vêm de
   `apps/web/.env.local` (`VITE_GOOGLE_CLIENT_ID`, `VITE_MS_CLIENT_ID`, `VITE_MS_TENANT`).
   Sincroniza de ontem até +31 dias; automática a cada 15 min (silenciosa).
5. **Interface.** Tema "escuro neon" (tokens em `styles.css`: superfície azul-noite, ciano
   + violeta); escritório 3D em tons frios. Dock no topo esconde/mostra Painel (P),
   Eventos (E), Câmera (C); H = modo foco (só o escritório); N = novo evento. Preferências
   salvas em `localStorage`. Modal de evento (data real, horário, duração, local/sala,
   participantes, link, notas) e modal "Agendas conectadas".

## Consequências
- Sem Client IDs, as conexões mostram como configurar (não quebram nada).
- Token do Google expira em ~1 h; a sincronização automática então pede um clique.
- Se o diretor acelerar o tempo (1×–8×), a empresa fica à frente do relógio real e não
  volta; "↺" recomeça.
- Conexão com contas reais **não foi testada** (sem credenciais no ambiente); a conversão
  de eventos e o espelhamento são testados com dados simulados.

## Atualização (2026-12-16) — Teams removido
O diretor pediu para tirar a agenda do Microsoft Teams. Saíram o provedor Microsoft
(`calendar/microsoft.ts`), a página `redirect.html`, a dependência `@azure/msal-browser` e
as variáveis `VITE_MS_CLIENT_ID` / `VITE_MS_TENANT`. A origem `MICROSOFT` saiu do core
(schema v7): a migração v6→v7 apaga as cópias de eventos do Teams. Fica só o Google Agenda.
