#!/usr/bin/env bash
# Cria o usuário, o banco e as extensões do RVendas num PostgreSQL que já existe (13 ou mais novo).
# As tabelas não são criadas aqui: a API aplica as migrations ao subir.
#
# Uso, na VPS:
#   Postgres direto no sistema:  ./scripts/setup-db.sh
#   Postgres em container:       PSQL="docker exec -i <container> psql -U postgres" ./scripts/setup-db.sh
#
# Pode rodar de novo: o que já existe é mantido e a senha do usuário é redefinida.
set -euo pipefail

read -ra psql <<< "${PSQL:-sudo -u postgres psql}"
db_name=${DB_NAME:-rvendas}
db_user=${DB_USER:-rvendas}

read -rsp "Senha para o usuário $db_user (Enter gera uma): " password
echo
# Senha gerada em hex para caber no DATABASE_URL sem escapar caracteres.
[ -n "$password" ] || password=$(head -c 24 /dev/urandom | od -An -tx1 | tr -d ' \n')

"${psql[@]}" -v ON_ERROR_STOP=1 -v db_name="$db_name" -v db_user="$db_user" -v password="$password" <<'SQL'
DO $$ BEGIN
  IF current_setting('server_version_num')::int < 130000 THEN
    RAISE EXCEPTION 'O RVendas precisa do PostgreSQL 13 ou mais novo (este é o %)', current_setting('server_version');
  END IF;
END $$;

SELECT format('CREATE ROLE %I LOGIN', :'db_user')
WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname = :'db_user') \gexec
ALTER ROLE :"db_user" WITH LOGIN PASSWORD :'password';

SELECT format('CREATE DATABASE %I OWNER %I', :'db_name', :'db_user')
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = :'db_name') \gexec

-- As extensões são criadas aqui, como superusuário, para as migrations não dependerem disso.
\c :"db_name"
CREATE EXTENSION IF NOT EXISTS pg_trgm SCHEMA public;
CREATE EXTENSION IF NOT EXISTS unaccent SCHEMA public;
SQL

cat <<EOF

Pronto. No api/.env, use (troque <host> pelo endereço do Postgres visto de dentro do container da API):
DATABASE_URL=postgres://$db_user:$password@<host>:5432/$db_name
EOF
