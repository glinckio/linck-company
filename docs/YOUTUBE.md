# Ligar o canal do YouTube (ADR-0025, etapa 4)

Você cria uma credencial no Google e a guarda no `.env` do runner. Depois clica em **Conectar YouTube**.
Não mande a credencial em conversa, print nem commit.

O que a empresa passa a poder fazer: ver vídeos e estatísticas do canal e enviar vídeo, **privado ou
público**, sempre com a sua confirmação. Ela não pode apagar nem editar um vídeo (nem mudar a visibilidade depois do
envio): essas permissões não são pedidas.

## 1. Criar a credencial

Use a **mesma conta Google dona do canal**.

1. Abra o [modo pessoal do Google](https://console.cloud.google.com/auth/overview/personal). Ele serve para
   apps usados só por quem os criou: sem verificação, sem aviso de "app não verificado" e sem expirar em 7 dias.
2. Escolha criar um projeto novo.
3. Tipo de aplicativo: **Web application** (Aplicativo da Web).
4. Em *Authorized redirect URIs*, adicione os dois endereços, exatamente assim:
   - `http://localhost:8787/youtube/callback` (seu computador)
   - `https://runner-empresa.2-29-32-232.sslip.io/youtube/callback` (VPS)
5. Leia e aceite os termos, continue e copie o **Client ID** e o **Client secret**. O Google só mostra o secret
   completo nessa hora.

## 2. Ligar as duas APIs

Com o mesmo projeto selecionado, clique em **Enable** (Ativar) em cada uma:

- [YouTube Data API v3](https://console.cloud.google.com/apis/library/youtube.googleapis.com)
- [YouTube Analytics API](https://console.cloud.google.com/apis/library/youtubeanalytics.googleapis.com)

## 3. Guardar no runner

Em `apps/runner/.env`:

```
YOUTUBE_CLIENT_ID=...
YOUTUBE_CLIENT_SECRET=...
```

Reinicie o runner. Na VPS, `bash deploy/deploy.sh` leva os valores e ajusta o endereço de retorno.

## 4. Conectar

3º andar → **Conexões** → **Conectar YouTube**. Escolha a conta e o canal, e deixe **todas** as permissões
marcadas. A aba do Google avisa quando terminar. O computador e a VPS têm conexões separadas: conecte em cada um
que for usar. **Desconectar** revoga o acesso no Google e pode derrubar também a outra conexão.

## 5. Thumbnail

Thumbnail própria exige o canal verificado por telefone: [youtube.com/verify](https://www.youtube.com/verify).
Sem isso o vídeo sobe do mesmo jeito, só sem a nossa capa.

## Se der errado

| Mensagem | O que fazer |
| --- | --- |
| `redirect_uri_mismatch` | o endereço do passo 1.4 está diferente do usado; confira letra por letra |
| `client_user_mismatch` | você entrou com outra conta; use a que criou o projeto |
| A lista de canais não mostra o NaN Sentido, ou dá `client_user_mismatch` ao escolhê-lo | veja o plano B |
| `ative a YouTube Data API v3` | faça o passo 2 no projeto do número mostrado, espere uns 5 minutos e conecte de novo |
| Conectou, mas sem estatísticas | desconecte e conecte de novo com todas as permissões marcadas; confira o passo 2 |

**Plano B.** A documentação do Google não diz se o modo pessoal aceita canal de *conta de marca* (canal com
nome e login separados da sua conta). Se não aceitar, crie outro projeto pelo
[Google Auth Platform](https://console.cloud.google.com/auth/overview) com público **External**, crie o cliente Web com
os mesmos endereços e, em *Audience*, clique em **Publish app** (em "Testing" a conexão cai a cada 7 dias).
Nesse caso o Google mostra "app não verificado"; confira que o app é o seu antes de continuar.

## Situação

Conectado de verdade em 2026-12-23, no computador do diretor: canal, vídeos e estatísticas lidos do Google e
o primeiro vídeo publicado, com a capa. Ainda não testado: o endereço `sslip.io` da VPS como retorno.
