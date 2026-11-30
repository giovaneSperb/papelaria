-- Cria o primeiro administrador ou promove/atualiza o usuário pelo e-mail.
-- Primeiro gere um hash bcrypt com o Python do projeto:
-- .venv/bin/python -c "import bcrypt, getpass; print(bcrypt.hashpw(getpass.getpass('Senha: ').encode(), bcrypt.gensalt()).decode())"
-- Cole o hash no lugar do valor SUBSTITUA_PELO_HASH_BCRYPT abaixo.
-- Não cole a senha em texto puro neste arquivo. Limite da senha: 72 bytes.

BEGIN;

INSERT INTO users (name, email, password_hash, is_active, role)
VALUES (
    'TROQUE PELO NOME',
    lower('TROQUE PELO EMAIL'),
    'SUBSTITUA_PELO_HASH_BCRYPT',
    TRUE,
    'admin'
)
ON CONFLICT (email) DO UPDATE SET
    name = EXCLUDED.name,
    password_hash = EXCLUDED.password_hash,
    is_active = TRUE,
    role = 'admin';

COMMIT;
