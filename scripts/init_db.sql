-- Schema do Papelaria (PostgreSQL).
-- Pode ser executado novamente: tabelas e índices usam IF NOT EXISTS;
-- dados iniciais usam ON CONFLICT DO NOTHING.
-- Este script cria o schema e dados de referência, mas não cria administrador.

BEGIN;

CREATE TABLE IF NOT EXISTS users (
    id SERIAL PRIMARY KEY,
    name VARCHAR(120) NOT NULL,
    email VARCHAR(255) NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    role VARCHAR(20) NOT NULL DEFAULT 'operador',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS products (
    id SERIAL PRIMARY KEY,
    barcode VARCHAR(64) NOT NULL,
    name VARCHAR(200) NOT NULL,
    quantity INTEGER NOT NULL DEFAULT 0,
    price NUMERIC(10, 2) NOT NULL,
    image_url TEXT,
    image_data BYTEA,
    image_mime VARCHAR(32),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS customer_categories (
    id SERIAL PRIMARY KEY,
    name VARCHAR(60) NOT NULL,
    is_employee BOOLEAN NOT NULL DEFAULT FALSE,
    CONSTRAINT uq_customer_categories_name UNIQUE (name)
);

CREATE TABLE IF NOT EXISTS customers (
    id SERIAL PRIMARY KEY,
    name VARCHAR(200) NOT NULL,
    cpf VARCHAR(11) NOT NULL,
    category_id INTEGER NOT NULL REFERENCES customer_categories(id),
    credit_limit NUMERIC(12, 2),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS payment_methods (
    id SERIAL PRIMARY KEY,
    name VARCHAR(60) NOT NULL,
    active BOOLEAN NOT NULL DEFAULT TRUE,
    is_store_credit BOOLEAN NOT NULL DEFAULT FALSE,
    CONSTRAINT uq_payment_methods_name UNIQUE (name)
);

CREATE TABLE IF NOT EXISTS sales (
    id SERIAL PRIMARY KEY,
    customer_id INTEGER REFERENCES customers(id),
    payment_method_id INTEGER NOT NULL REFERENCES payment_methods(id),
    user_id INTEGER NOT NULL REFERENCES users(id),
    total NUMERIC(12, 2) NOT NULL,
    amount_received NUMERIC(12, 2),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS sale_items (
    id SERIAL PRIMARY KEY,
    sale_id INTEGER NOT NULL REFERENCES sales(id) ON DELETE CASCADE,
    product_id INTEGER REFERENCES products(id) ON DELETE SET NULL,
    product_name VARCHAR(200) NOT NULL,
    quantity INTEGER NOT NULL,
    unit_price NUMERIC(10, 2) NOT NULL,
    subtotal NUMERIC(12, 2) NOT NULL
);

CREATE TABLE IF NOT EXISTS sale_cancellations (
    id SERIAL PRIMARY KEY,
    sale_id INTEGER NOT NULL REFERENCES sales(id),
    user_id INTEGER NOT NULL REFERENCES users(id),
    payment_method_id INTEGER NOT NULL REFERENCES payment_methods(id),
    total NUMERIC(12, 2) NOT NULL,
    reason VARCHAR(300) NOT NULL,
    restocked BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS store_settings (
    id SERIAL PRIMARY KEY,
    name VARCHAR(120) NOT NULL DEFAULT 'Papelaria',
    cnpj VARCHAR(20),
    address VARCHAR(300),
    phone VARCHAR(40),
    footer VARCHAR(300),
    paper_width INTEGER NOT NULL DEFAULT 80,
    institution VARCHAR(200) DEFAULT 'Colégio Luterano da Paz',
    city VARCHAR(120),
    logo_data BYTEA,
    logo_mime VARCHAR(32),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Compatibilidade com bancos criados por versões anteriores do sistema.
ALTER TABLE products ADD COLUMN IF NOT EXISTS image_url TEXT;
ALTER TABLE products ADD COLUMN IF NOT EXISTS image_data BYTEA;
ALTER TABLE products ADD COLUMN IF NOT EXISTS image_mime VARCHAR(32);
ALTER TABLE sales ADD COLUMN IF NOT EXISTS amount_received NUMERIC(12, 2);
ALTER TABLE customer_categories ADD COLUMN IF NOT EXISTS is_employee BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE payment_methods ADD COLUMN IF NOT EXISTS is_store_credit BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE customers ADD COLUMN IF NOT EXISTS credit_limit NUMERIC(12, 2);
ALTER TABLE store_settings ADD COLUMN IF NOT EXISTS institution VARCHAR(200) DEFAULT 'Colégio Luterano da Paz';
ALTER TABLE store_settings ADD COLUMN IF NOT EXISTS city VARCHAR(120);
ALTER TABLE users ADD COLUMN IF NOT EXISTS role VARCHAR(20) NOT NULL DEFAULT 'operador';

CREATE UNIQUE INDEX IF NOT EXISTS ix_users_email ON users (email);
CREATE UNIQUE INDEX IF NOT EXISTS ix_products_barcode ON products (barcode);
CREATE UNIQUE INDEX IF NOT EXISTS ix_customers_cpf ON customers (cpf);
CREATE INDEX IF NOT EXISTS ix_sales_created_at ON sales (created_at);
CREATE INDEX IF NOT EXISTS ix_sale_items_sale_id ON sale_items (sale_id);
CREATE UNIQUE INDEX IF NOT EXISTS ix_sale_cancellations_sale_id ON sale_cancellations (sale_id);
CREATE INDEX IF NOT EXISTS ix_sale_cancellations_created_at ON sale_cancellations (created_at);

INSERT INTO customer_categories (name) VALUES ('Cliente')
ON CONFLICT (name) DO NOTHING;
INSERT INTO customer_categories (name, is_employee) VALUES ('Funcionário', TRUE)
ON CONFLICT (name) DO UPDATE SET is_employee = TRUE;

INSERT INTO payment_methods (name) VALUES
    ('Pix'), ('Dinheiro'), ('Crédito'), ('Débito')
ON CONFLICT (name) DO NOTHING;
INSERT INTO payment_methods (name, is_store_credit) VALUES ('Fiado', TRUE)
ON CONFLICT (name) DO UPDATE SET is_store_credit = TRUE;

INSERT INTO store_settings (id, name, paper_width, footer, institution)
VALUES (1, 'Papelaria', 80, 'Obrigado pela preferência!', 'Colégio Luterano da Paz')
ON CONFLICT (id) DO NOTHING;

COMMIT;
