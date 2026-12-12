CREATE TABLE usuarios (
    id          BIGSERIAL PRIMARY KEY,
    nome        VARCHAR(120) NOT NULL,
    email       VARCHAR(160) NOT NULL UNIQUE,
    senha_hash  VARCHAR(100) NOT NULL,
    perfil      VARCHAR(20)  NOT NULL DEFAULT 'ADMIN' CHECK (perfil IN ('ADMIN', 'INSTRUTOR')),
    ativo       BOOLEAN      NOT NULL DEFAULT TRUE,
    criado_em   TIMESTAMPTZ  NOT NULL DEFAULT now()
);

CREATE TABLE planos (
    id         BIGSERIAL PRIMARY KEY,
    nome       VARCHAR(80)   NOT NULL,
    tipo       VARCHAR(20)   NOT NULL CHECK (tipo IN ('MENSALIDADE', 'BOLSISTA')),
    valor      NUMERIC(10,2) NOT NULL DEFAULT 0 CHECK (valor >= 0),
    descricao  VARCHAR(255),
    ativo      BOOLEAN       NOT NULL DEFAULT TRUE,
    criado_em  TIMESTAMPTZ   NOT NULL DEFAULT now(),
    CONSTRAINT bolsista_sem_valor CHECK (tipo <> 'BOLSISTA' OR valor = 0)
);

CREATE TABLE alunos (
    id                       BIGSERIAL PRIMARY KEY,
    nome                     VARCHAR(120) NOT NULL,
    telefone                 VARCHAR(20),
    foto                     TEXT,          -- data URL (JPEG redimensionado no front)
    face_descriptor          FLOAT8[],      -- vetor facial (128 dimensões) para o reconhecimento
    consentimento_biometria  BOOLEAN     NOT NULL DEFAULT FALSE, -- LGPD: dado biométrico é dado sensível
    faixa                    VARCHAR(20) NOT NULL DEFAULT 'BRANCA',
    graus                    INTEGER     NOT NULL DEFAULT 0 CHECK (graus BETWEEN 0 AND 6),
    plano_id                 BIGINT REFERENCES planos(id),
    dia_vencimento           INTEGER     NOT NULL DEFAULT 10 CHECK (dia_vencimento BETWEEN 1 AND 28),
    data_inicio              DATE        NOT NULL DEFAULT CURRENT_DATE,
    data_ultima_graduacao    DATE,
    ativo                    BOOLEAN     NOT NULL DEFAULT TRUE,
    criado_em                TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT faixa_valida CHECK (faixa IN (
        'BRANCA', 'CINZA', 'AMARELA', 'LARANJA', 'VERDE',
        'AZUL', 'ROXA', 'MARROM', 'PRETA'))
);
CREATE INDEX idx_alunos_nome  ON alunos (lower(nome));
CREATE INDEX idx_alunos_plano ON alunos (plano_id);

CREATE TABLE mensalidades (
    id               BIGSERIAL PRIMARY KEY,
    aluno_id         BIGINT        NOT NULL REFERENCES alunos(id) ON DELETE CASCADE,
    competencia      DATE          NOT NULL,  -- sempre o dia 1 do mês de referência
    valor            NUMERIC(10,2) NOT NULL CHECK (valor >= 0),
    vencimento       DATE          NOT NULL,
    status           VARCHAR(20)   NOT NULL DEFAULT 'PENDENTE' CHECK (status IN ('PENDENTE', 'PAGO', 'CANCELADO')),
    data_pagamento   DATE,
    forma_pagamento  VARCHAR(20) CHECK (forma_pagamento IN ('PIX', 'DINHEIRO', 'CARTAO', 'TRANSFERENCIA')),
    observacao       VARCHAR(255),
    criado_em        TIMESTAMPTZ   NOT NULL DEFAULT now(),
    CONSTRAINT mensalidade_unica UNIQUE (aluno_id, competencia)
);
CREATE INDEX idx_mensalidades_competencia ON mensalidades (competencia);
CREATE INDEX idx_mensalidades_status      ON mensalidades (status, vencimento);

CREATE TABLE presencas (
    id          BIGSERIAL PRIMARY KEY,
    aluno_id    BIGINT      NOT NULL REFERENCES alunos(id) ON DELETE CASCADE,
    data        DATE        NOT NULL,
    origem      VARCHAR(30) NOT NULL CHECK (origem IN ('MANUAL', 'RECONHECIMENTO_FACIAL')),
    confianca   NUMERIC(5,4),  -- 0..1, apenas para reconhecimento facial
    criado_em   TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT presenca_unica UNIQUE (aluno_id, data)
);
CREATE INDEX idx_presencas_data ON presencas (data);

CREATE TABLE regras_graduacao (
    id                 BIGSERIAL PRIMARY KEY,
    faixa              VARCHAR(20) NOT NULL UNIQUE,
    presencas_minimas  INTEGER     NOT NULL CHECK (presencas_minimas >= 0),
    meses_minimos      INTEGER     NOT NULL DEFAULT 0 CHECK (meses_minimos >= 0),
    atualizado_em      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE graduacoes (
    id              BIGSERIAL PRIMARY KEY,
    aluno_id        BIGINT      NOT NULL REFERENCES alunos(id) ON DELETE CASCADE,
    faixa_anterior  VARCHAR(20) NOT NULL,
    graus_anterior  INTEGER     NOT NULL,
    faixa_nova      VARCHAR(20) NOT NULL,
    graus_nova      INTEGER     NOT NULL,
    data            DATE        NOT NULL DEFAULT CURRENT_DATE,
    presencas_no_periodo INTEGER NOT NULL DEFAULT 0,
    observacao      VARCHAR(255),
    criado_em       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_graduacoes_aluno ON graduacoes (aluno_id, data DESC);

CREATE TABLE keep_alive (
    id         BIGSERIAL PRIMARY KEY,
    origem     VARCHAR(40) NOT NULL DEFAULT 'backend',
    pinged_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE OR REPLACE FUNCTION public.keep_alive_ping(p_origem TEXT DEFAULT 'rest')
RETURNS TIMESTAMPTZ
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_agora TIMESTAMPTZ := now();
BEGIN
    INSERT INTO keep_alive (origem, pinged_at) VALUES (left(coalesce(p_origem, 'rest'), 40), v_agora);
    DELETE FROM keep_alive WHERE id NOT IN (SELECT id FROM keep_alive ORDER BY pinged_at DESC LIMIT 60);
    RETURN v_agora;
END;
$$;

ALTER TABLE usuarios          ENABLE ROW LEVEL SECURITY;
ALTER TABLE planos            ENABLE ROW LEVEL SECURITY;
ALTER TABLE alunos            ENABLE ROW LEVEL SECURITY;
ALTER TABLE mensalidades      ENABLE ROW LEVEL SECURITY;
ALTER TABLE presencas         ENABLE ROW LEVEL SECURITY;
ALTER TABLE regras_graduacao  ENABLE ROW LEVEL SECURITY;
ALTER TABLE graduacoes        ENABLE ROW LEVEL SECURITY;
ALTER TABLE keep_alive        ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON FUNCTION public.keep_alive_ping(TEXT) FROM PUBLIC;
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
        EXECUTE 'GRANT EXECUTE ON FUNCTION public.keep_alive_ping(TEXT) TO anon, authenticated';
    END IF;
END;
$$;

INSERT INTO planos (nome, tipo, valor, descricao) VALUES
    ('Mensal Adulto', 'MENSALIDADE', 150.00, 'Plano mensal padrão'),
    ('Bolsista',      'BOLSISTA',      0.00, 'Aluno isento de mensalidade');

INSERT INTO regras_graduacao (faixa, presencas_minimas, meses_minimos) VALUES
    ('BRANCA',  40,  4),
    ('CINZA',   40,  4),
    ('AMARELA', 40,  4),
    ('LARANJA', 40,  4),
    ('VERDE',   40,  4),
    ('AZUL',    80,  8),
    ('ROXA',    80,  8),
    ('MARROM',  80,  8),
    ('PRETA',  120, 12);

ALTER TABLE alunos ADD COLUMN foto_miniatura TEXT;

CREATE TABLE plano_faixas (
    faixa     VARCHAR(20) PRIMARY KEY CHECK (faixa IN (
        'BRANCA', 'CINZA', 'AMARELA', 'LARANJA', 'VERDE', 'AZUL', 'ROXA', 'MARROM', 'PRETA')),
    plano_id  BIGINT NOT NULL REFERENCES planos(id) ON DELETE CASCADE
);
CREATE INDEX idx_plano_faixas_plano ON plano_faixas (plano_id);
ALTER TABLE plano_faixas ENABLE ROW LEVEL SECURITY;

INSERT INTO plano_faixas (faixa, plano_id)
SELECT DISTINCT ON (f.faixa) f.faixa, p.id
FROM (VALUES ('BRANCA'), ('CINZA'), ('AMARELA'), ('LARANJA'), ('VERDE'),
             ('AZUL'), ('ROXA'), ('MARROM'), ('PRETA')) AS f(faixa)
JOIN planos p
  ON p.ativo
 AND upper(trim(p.nome)) LIKE 'FAIXA%'
 AND upper(p.nome) ~ ('\m' || f.faixa || '\M')
ORDER BY f.faixa, p.id;

ALTER TABLE alunos
    ADD COLUMN cpf               VARCHAR(14),
    ADD COLUMN email             VARCHAR(160),
    ADD COLUMN asaas_customer_id VARCHAR(40);

CREATE TABLE cobrancas (
    id                  BIGSERIAL PRIMARY KEY,
    aluno_id            BIGINT        NOT NULL REFERENCES alunos(id) ON DELETE CASCADE,
    tipo                VARCHAR(20)   NOT NULL CHECK (tipo IN ('UNICA', 'RECORRENTE')),
    forma               VARCHAR(20)   NOT NULL CHECK (forma IN ('INDEFINIDA', 'PIX', 'CARTAO', 'BOLETO')),
    ciclo               VARCHAR(20)   CHECK (ciclo IN ('MENSAL', 'TRIMESTRAL', 'SEMESTRAL', 'ANUAL')),
    descricao           VARCHAR(255),
    valor               NUMERIC(10,2) NOT NULL CHECK (valor > 0),
    asaas_id            VARCHAR(40)   NOT NULL UNIQUE,
    asaas_pagamento_id  VARCHAR(40),
    vencimento          DATE,
    proximo_vencimento  DATE,
    data_fim            DATE,
    status              VARCHAR(20)   NOT NULL DEFAULT 'PENDENTE'
                        CHECK (status IN ('PENDENTE', 'VENCIDA', 'PAGA', 'ESTORNADA', 'ENCERRADA')),
    link_pagamento      VARCHAR(255),
    data_pagamento      DATE,
    atualizado_em       TIMESTAMPTZ   NOT NULL DEFAULT now(),
    criado_em           TIMESTAMPTZ   NOT NULL DEFAULT now(),
    CONSTRAINT recorrente_com_ciclo CHECK (tipo <> 'RECORRENTE' OR ciclo IS NOT NULL)
);
CREATE INDEX idx_cobrancas_aluno      ON cobrancas (aluno_id);
CREATE INDEX idx_cobrancas_vencimento ON cobrancas (status, vencimento);
ALTER TABLE cobrancas ENABLE ROW LEVEL SECURITY;

ALTER TABLE mensalidades
    ADD COLUMN asaas_pagamento_id VARCHAR(40) UNIQUE,
    ADD COLUMN link_pagamento     VARCHAR(255);

ALTER TABLE mensalidades DROP CONSTRAINT IF EXISTS mensalidades_forma_pagamento_check;
ALTER TABLE mensalidades ADD CONSTRAINT mensalidades_forma_pagamento_check
    CHECK (forma_pagamento IN ('PIX', 'DINHEIRO', 'CARTAO', 'TRANSFERENCIA', 'BOLETO'));

UPDATE alunos SET dia_vencimento = 10;

CREATE TABLE responsaveis (
    id               BIGSERIAL PRIMARY KEY,
    nome             VARCHAR(120) NOT NULL,
    cpf              VARCHAR(14)  NOT NULL,   -- só dígitos
    telefone         VARCHAR(20)  NOT NULL,
    documento        VARCHAR(30),             -- RG ou outro documento
    data_nascimento  DATE,
    email            VARCHAR(160),
    sexo             VARCHAR(10) CHECK (sexo IN ('MASCULINO', 'FEMININO')),
    cep              VARCHAR(8),
    logradouro       VARCHAR(160),
    numero           VARCHAR(20),
    complemento      VARCHAR(80),
    bairro           VARCHAR(80),
    cidade           VARCHAR(80),
    asaas_customer_id VARCHAR(40),
    criado_em        TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_responsaveis_nome ON responsaveis (lower(nome));
CREATE INDEX idx_responsaveis_cpf  ON responsaveis (cpf);

ALTER TABLE alunos
    ADD COLUMN data_nascimento DATE,
    ADD COLUMN sexo            VARCHAR(10) CHECK (sexo IN ('MASCULINO', 'FEMININO')),
    ADD COLUMN responsavel_id  BIGINT REFERENCES responsaveis(id) ON DELETE SET NULL;
CREATE INDEX idx_alunos_responsavel ON alunos (responsavel_id);

CREATE TABLE aluno_acessos (
    aluno_id           BIGINT PRIMARY KEY REFERENCES alunos(id) ON DELETE CASCADE,
    senha_hash         VARCHAR(100),
    senha_alterada_em  TIMESTAMPTZ,
    ultimo_login       TIMESTAMPTZ
);
ALTER TABLE aluno_acessos ENABLE ROW LEVEL SECURITY;

CREATE INDEX idx_alunos_cpf ON alunos (cpf);

CREATE TABLE push_chaves (
    id         SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
    publica    VARCHAR(120) NOT NULL,   -- ponto P-256 não comprimido, base64url
    privada    VARCHAR(80)  NOT NULL,   -- escalar d de 32 bytes, base64url
    criado_em  TIMESTAMPTZ  NOT NULL DEFAULT now()
);

CREATE TABLE push_inscricoes (
    id           BIGSERIAL PRIMARY KEY,
    endpoint     TEXT         NOT NULL UNIQUE,
    p256dh       VARCHAR(120) NOT NULL,
    auth         VARCHAR(60)  NOT NULL,
    usuario_id   BIGINT REFERENCES usuarios(id) ON DELETE CASCADE,
    aluno_id     BIGINT REFERENCES alunos(id) ON DELETE CASCADE,
    criado_em    TIMESTAMPTZ  NOT NULL DEFAULT now(),
    ultimo_envio TIMESTAMPTZ,
    CHECK ((usuario_id IS NULL) <> (aluno_id IS NULL))
);
CREATE INDEX idx_push_inscricoes_aluno ON push_inscricoes (aluno_id);

CREATE TABLE push_avisos_enviados (
    chave      VARCHAR(120) PRIMARY KEY,
    enviado_em TIMESTAMPTZ  NOT NULL DEFAULT now()
);

ALTER TABLE push_chaves          ENABLE ROW LEVEL SECURITY;
ALTER TABLE push_inscricoes      ENABLE ROW LEVEL SECURITY;
ALTER TABLE push_avisos_enviados ENABLE ROW LEVEL SECURITY;

ALTER TABLE alunos
    ADD COLUMN graduacao_conferida BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN data_exame_faixa    DATE;

CREATE TABLE turmas (
    id         BIGSERIAL PRIMARY KEY,
    nome       VARCHAR(80)  NOT NULL,
    professor  VARCHAR(120),
    descricao  VARCHAR(255),          -- ex.: "4 a 12 anos", "todas as faixas"
    ativo      BOOLEAN      NOT NULL DEFAULT TRUE,
    criado_em  TIMESTAMPTZ  NOT NULL DEFAULT now()
);

CREATE TABLE turma_horarios (
    id          BIGSERIAL PRIMARY KEY,
    turma_id    BIGINT  NOT NULL REFERENCES turmas(id) ON DELETE CASCADE,
    dia_semana  INTEGER NOT NULL CHECK (dia_semana BETWEEN 1 AND 7),
    inicio      TIME    NOT NULL,
    fim         TIME    NOT NULL,
    CHECK (fim > inicio)
);
CREATE INDEX idx_turma_horarios_turma ON turma_horarios (turma_id);

ALTER TABLE presencas
    ADD COLUMN turma_id BIGINT REFERENCES turmas(id),
    ADD COLUMN turma_horario_id BIGINT REFERENCES turma_horarios(id) ON DELETE SET NULL;

ALTER TABLE presencas DROP CONSTRAINT presenca_unica;
ALTER TABLE presencas ADD CONSTRAINT presenca_unica UNIQUE NULLS NOT DISTINCT (aluno_id, data, turma_id);
CREATE INDEX idx_presencas_turma ON presencas (turma_id, data);

ALTER TABLE turmas         ENABLE ROW LEVEL SECURITY;
ALTER TABLE turma_horarios ENABLE ROW LEVEL SECURITY;

ALTER TABLE plano_faixas DROP CONSTRAINT plano_faixas_pkey;
ALTER TABLE plano_faixas ADD CONSTRAINT plano_faixas_pkey PRIMARY KEY (plano_id, faixa);
DROP INDEX IF EXISTS idx_plano_faixas_plano;
CREATE INDEX idx_plano_faixas_faixa ON plano_faixas (faixa);

ALTER TABLE regras_graduacao
    ADD COLUMN meses_minimos_grau INTEGER NOT NULL DEFAULT 0 CHECK (meses_minimos_grau >= 0);

UPDATE regras_graduacao SET meses_minimos_grau = meses_minimos;
