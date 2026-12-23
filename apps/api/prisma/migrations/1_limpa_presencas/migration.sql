-- As presenças passam a ser computadas apenas a partir de janeiro de 2027
-- (ver APP_PRESENCA_INICIO). Apaga tudo o que foi registrado antes disso.
DELETE FROM presencas WHERE data < DATE '2027-01-01';
