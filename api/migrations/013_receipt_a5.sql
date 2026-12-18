-- A notinha em folha passa de A4 para A5 deitada (meia folha): cabe numa folha só.
ALTER TABLE store DROP CONSTRAINT store_receipt_format_check;
ALTER TABLE branches DROP CONSTRAINT branches_receipt_format_check;
UPDATE store SET receipt_format = 'a5' WHERE receipt_format = 'a4';
UPDATE branches SET receipt_format = 'a5' WHERE receipt_format = 'a4';
ALTER TABLE store ADD CONSTRAINT store_receipt_format_check CHECK (receipt_format IN ('80mm', 'a5'));
ALTER TABLE branches ADD CONSTRAINT branches_receipt_format_check CHECK (receipt_format IN ('80mm', 'a5'));
