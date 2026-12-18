-- Logo da empresa na notinha em folha: a imagem já reduzida pelo navegador, como data URL.
ALTER TABLE store ADD COLUMN logo text CHECK (logo IS NULL OR logo ~ '^data:image/(png|jpeg|webp);base64,');
