-- Usuários entram com login e senha, sem e-mail. O login atual vira a parte antes do @.
ALTER TABLE usuarios DROP CONSTRAINT usuarios_email_check;
ALTER TABLE usuarios RENAME COLUMN email TO login;
ALTER TABLE usuarios RENAME CONSTRAINT usuarios_email_key TO usuarios_login_key;
UPDATE usuarios SET login = regexp_replace(split_part(login, '@', 1), '[^a-z0-9._-]', '', 'g');
ALTER TABLE usuarios ADD CONSTRAINT usuarios_login_check CHECK (login ~ '^[a-z0-9._-]{3,40}$');
