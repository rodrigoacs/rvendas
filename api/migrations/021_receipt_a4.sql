-- A notinha em folha volta para A4 em pé: a A5 deitada saía cortada nas impressoras da loja.
ALTER TABLE store DROP CONSTRAINT store_receipt_format_check;
ALTER TABLE branches DROP CONSTRAINT branches_receipt_format_check;
UPDATE store SET receipt_format = 'a4' WHERE receipt_format = 'a5';
UPDATE branches SET receipt_format = 'a4' WHERE receipt_format = 'a5';
ALTER TABLE store ADD CONSTRAINT store_receipt_format_check CHECK (receipt_format IN ('80mm', 'a4'));
ALTER TABLE branches ADD CONSTRAINT branches_receipt_format_check CHECK (receipt_format IN ('80mm', 'a4'));
