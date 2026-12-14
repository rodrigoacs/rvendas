# rvendas.com — instruções para o Claude Code

Sistema de vendas e estoque da Real Material (loja de material de construção, Congonhas/MG).
O objetivo de longo prazo é integrar a loja com Mercado Livre, Shopee e TikTok Shop.
Esta fase é o **núcleo interno**: produtos, estoque, contagem (inventário), importação, login,
clientes e venda no balcão (com baixa no estoque e margem por venda).

A especificação completa está em `docs/SPEC.md`. Leia-a antes de começar qualquer fase.

## Stack

- **API:** Node.js 24 LTS ou mais novo, Express, PostgreSQL (`pg`), JavaScript com **ES Modules**
- **Web:** Vue 3 + Vite + vue-router, com `fetch` nativo (sem axios)
- **Testes:** `node:test` + `fetch` nativo contra a app numa porta efêmera (sem jest, sem supertest)
- **Infra:** Docker + docker compose; o nginx de proxy reverso fica na rede Docker externa `proxy`

## Regras obrigatórias

- Use sempre **ES Modules** (`import`/`export`), nunca CommonJS. `"type": "module"` no package.json.
- **Nunca** instale `dotenv`: use `node --env-file=.env`.
- **Nunca** instale `nodemon`: use `node --watch`.
- Prefira recursos nativos do Node a pacotes equivalentes:
  - hash de senha com `crypto.scrypt` + `crypto.timingSafeEqual` (sem bcrypt)
  - tokens com `crypto.randomBytes`
  - parse do header `Cookie` numa função própria em `src/lib/cookies.js` (sem cookie-parser)
  - testes com `node:test` e `node:assert/strict`
- **Clean code:** extraia padrões repetidos em peças compartilhadas, como middlewares, helpers de
  repositório, validadores e componentes Vue. Não copie código entre módulos.
- Use SQL parametrizado sempre. Nada de concatenar valores em query.
- Toda mudança de estoque é uma linha em `movimentacoes_estoque`. O saldo nunca é editado direto.
- Movimentações são imutáveis: para corrigir, lance um ajuste.
- **Nunca faça commit nem push.** Ao terminar uma tarefa, liste os arquivos alterados e sugira a
  mensagem de commit (Conventional Commits, em português).

## Estrutura

```
api/
  migrations/            # 001_init.sql, 002_..., aplicadas em ordem
  scripts/               # migrate.js, criar-admin.js
  src/
    app.js               # monta o Express (exportado para os testes)
    server.js            # sobe a app
    db/pool.js           # Pool do pg + helper de transação
    lib/                 # cookies, senha, validacao, erros, paginacao
    middlewares/         # autenticar, exigirPapel, tratarErros
    modulos/<dominio>/   # rotas.js, servico.js, repositorio.js
  test/                  # *.test.js
  test-apoio/            # iniciarApp(): banco novo por arquivo de teste (fora de test/ para o
                         # node --test não rodá-lo como teste)
web/
  src/
    api/                 # cliente fetch único
    componentes/
    composables/
    paginas/
docs/SPEC.md
scripts/inspecionar-erp.ps1  # roda no Windows do ERP antigo em Delphi (somente leitura)
docker-compose.yml       # produção (VPS)
docker-compose.dev.yml   # só o Postgres local, porta 5435
```

## Comandos

```
# Na raiz
npm run dev:local     # sobe o Postgres de dev, aplica migrations e roda API + web juntas
npm test              # testes da API
npm run db:down       # derruba o Postgres de dev

# Banco local (dev e testes)
docker compose -f docker-compose.dev.yml up -d

# API
cd api
node --env-file=.env scripts/migrate.js        # aplica migrations pendentes
node --env-file=.env scripts/criar-admin.js    # cria o primeiro admin (interativo)
node --env-file=.env --watch src/server.js     # dev
node --env-file=.env.test --test               # testes

# Web
cd web
npm run dev
```

## Variáveis de ambiente (api/.env)

```
PORT=3000
DATABASE_URL=postgres://rvendas:rvendas@localhost:5435/rvendas
SESSAO_HORAS=12
COOKIE_SECURE=false        # true em produção
DESCONTO_MAX_OPERADOR=5    # % máximo de desconto que o operador pode dar numa venda
```

Mantenha um `api/.env.example` atualizado e nunca versione o `.env`.

No `api/.env.test`, o `DATABASE_URL` aponta para o banco de manutenção (`/postgres`): cada arquivo
de teste cria o seu banco `rvendas_teste_*`, aplica as migrations e o apaga no fim.
