-- Baseline: schema equivalente às migrations Flyway V1..V12 do back-end Java.
-- Em um banco que já veio do Flyway, marque como aplicada: npx prisma migrate resolve --applied 0_init

-- ===== V1__schema_inicial.sql
-- =====================================================================
-- AngraFight - Sistema de Gestão
-- Schema inicial (PostgreSQL / Supabase)
-- Executado automaticamente pelo Flyway na subida do back-end.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Usuários do sistema (administradores / instrutores)
-- ---------------------------------------------------------------------
CREATE TABLE usuarios (
    id          BIGSERIAL PRIMARY KEY,
    nome        VARCHAR(120) NOT NULL,
    email       VARCHAR(160) NOT NULL UNIQUE,
    senha_hash  VARCHAR(100) NOT NULL,
    perfil      VARCHAR(20)  NOT NULL DEFAULT 'ADMIN' CHECK (perfil IN ('ADMIN', 'INSTRUTOR')),
    ativo       BOOLEAN      NOT NULL DEFAULT TRUE,
    criado_em   TIMESTAMPTZ  NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------
-- Planos de mensalidade
--   MENSALIDADE -> aluno pagante
--   BOLSISTA    -> isento de mensalidade
-- ---------------------------------------------------------------------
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

-- ---------------------------------------------------------------------
-- Alunos
-- ---------------------------------------------------------------------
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

-- ---------------------------------------------------------------------
-- Financeiro: mensalidades (uma por aluno por competência/mês)
-- ---------------------------------------------------------------------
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

-- ---------------------------------------------------------------------
-- Presenças (um registro por aluno por dia de treino)
-- ---------------------------------------------------------------------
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

-- ---------------------------------------------------------------------
-- Graduação: regras (frequência mínima por faixa) e histórico
-- ---------------------------------------------------------------------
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

-- ---------------------------------------------------------------------
-- Keep-alive: ping diário para o projeto Supabase não ser pausado
-- ---------------------------------------------------------------------
CREATE TABLE keep_alive (
    id         BIGSERIAL PRIMARY KEY,
    origem     VARCHAR(40) NOT NULL DEFAULT 'backend',
    pinged_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Função chamável pela API REST do Supabase (chave publishable) por um cron
-- externo (GitHub Actions). Só insere um ping e mantém os 60 mais recentes.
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

-- ---------------------------------------------------------------------
-- Segurança: RLS ligado em TODAS as tabelas, sem policies.
-- Assim a chave publishable (anon) NÃO lê nem grava nada via API REST.
-- O back-end Java conecta como dono das tabelas e não é afetado.
-- ---------------------------------------------------------------------
ALTER TABLE usuarios          ENABLE ROW LEVEL SECURITY;
ALTER TABLE planos            ENABLE ROW LEVEL SECURITY;
ALTER TABLE alunos            ENABLE ROW LEVEL SECURITY;
ALTER TABLE mensalidades      ENABLE ROW LEVEL SECURITY;
ALTER TABLE presencas         ENABLE ROW LEVEL SECURITY;
ALTER TABLE regras_graduacao  ENABLE ROW LEVEL SECURITY;
ALTER TABLE graduacoes        ENABLE ROW LEVEL SECURITY;
ALTER TABLE keep_alive        ENABLE ROW LEVEL SECURITY;

-- A única coisa liberada para anon é executar o ping.
REVOKE ALL ON FUNCTION public.keep_alive_ping(TEXT) FROM PUBLIC;
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
        EXECUTE 'GRANT EXECUTE ON FUNCTION public.keep_alive_ping(TEXT) TO anon, authenticated';
    END IF;
END;
$$;

-- ---------------------------------------------------------------------
-- Dados iniciais
-- ---------------------------------------------------------------------
INSERT INTO planos (nome, tipo, valor, descricao) VALUES
    ('Mensal Adulto', 'MENSALIDADE', 150.00, 'Plano mensal padrão'),
    ('Bolsista',      'BOLSISTA',      0.00, 'Aluno isento de mensalidade');

-- Frequência mínima (nº de treinos desde a última graduação) e tempo mínimo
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

-- ===== V2__foto_miniatura.sql
-- Miniatura da foto (~96px, poucos KB) usada nas listas, no lugar da foto completa.
-- As miniaturas dos alunos já cadastrados são geradas pelo back-end na subida (MiniaturaBackfill).
ALTER TABLE alunos ADD COLUMN foto_miniatura TEXT;

-- ===== V3__plano_faixas.sql
-- Vínculo plano ↔ faixa: ao cadastrar (ou graduar) um aluno numa faixa, o plano da faixa é
-- escolhido automaticamente. Um plano pode cobrir várias faixas (ex.: "FAIXA BRANCA / AZUL"),
-- mas cada faixa pertence a no máximo um plano (a faixa é a chave primária).
CREATE TABLE plano_faixas (
    faixa     VARCHAR(20) PRIMARY KEY CHECK (faixa IN (
        'BRANCA', 'CINZA', 'AMARELA', 'LARANJA', 'VERDE', 'AZUL', 'ROXA', 'MARROM', 'PRETA')),
    plano_id  BIGINT NOT NULL REFERENCES planos(id) ON DELETE CASCADE
);
CREATE INDEX idx_plano_faixas_plano ON plano_faixas (plano_id);
ALTER TABLE plano_faixas ENABLE ROW LEVEL SECURITY;

-- Vincula automaticamente os planos já existentes cujo nome começa com "FAIXA" e cita a faixa
-- (ex.: "FAIXA BRANCA / AZUL" → BRANCA e AZUL; "FAIXA PRETA (PROFESSOR)" → PRETA).
-- Se duas faixas iguais aparecerem em planos diferentes, fica o plano mais antigo.
INSERT INTO plano_faixas (faixa, plano_id)
SELECT DISTINCT ON (f.faixa) f.faixa, p.id
FROM (VALUES ('BRANCA'), ('CINZA'), ('AMARELA'), ('LARANJA'), ('VERDE'),
             ('AZUL'), ('ROXA'), ('MARROM'), ('PRETA')) AS f(faixa)
JOIN planos p
  ON p.ativo
 AND upper(trim(p.nome)) LIKE 'FAIXA%'
 AND upper(p.nome) ~ ('\m' || f.faixa || '\M')
ORDER BY f.faixa, p.id;

-- ===== V4__cobrancas_asaas.sql
-- Cobranças pelo Asaas (PIX / cartão / boleto), únicas ou recorrentes (assinaturas).
-- O Asaas exige CPF do cliente; o e-mail é opcional. O id do cliente no Asaas fica no aluno.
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
    -- UNICA: id do pagamento (pay_...). RECORRENTE: id da assinatura (sub_...).
    asaas_id            VARCHAR(40)   NOT NULL UNIQUE,
    -- Parcela "da vez": a próxima em aberto ou, se não houver, a última.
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

-- ===== V5__mensalidade_asaas.sql
-- Mensalidade ligada ao Asaas: cada mensalidade pode ter um link de pagamento (pagamento avulso
-- no Asaas). Quando o Asaas confirma o pagamento (webhook), a mensalidade vira PAGO sozinha.
ALTER TABLE mensalidades
    ADD COLUMN asaas_pagamento_id VARCHAR(40) UNIQUE,
    ADD COLUMN link_pagamento     VARCHAR(255);

-- Pagamento recebido por boleto (via Asaas)
ALTER TABLE mensalidades DROP CONSTRAINT IF EXISTS mensalidades_forma_pagamento_check;
ALTER TABLE mensalidades ADD CONSTRAINT mensalidades_forma_pagamento_check
    CHECK (forma_pagamento IN ('PIX', 'DINHEIRO', 'CARTAO', 'TRANSFERENCIA', 'BOLETO'));

-- Vencimento único da academia: todo dia 10 (vale para as próximas mensalidades geradas).
UPDATE alunos SET dia_vencimento = 10;

-- ===== V6__aluno_nascimento_responsavel.sql
-- Dados pessoais do aluno e responsável (obrigatório informar para menores de 18 anos).

-- Responsável legal. Um mesmo responsável pode estar ligado a vários alunos (irmãos).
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
    -- Cliente no Asaas (cus_...): quando o aluno tem responsável, a cobrança sai no nome e CPF dele.
    asaas_customer_id VARCHAR(40),
    criado_em        TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_responsaveis_nome ON responsaveis (lower(nome));
CREATE INDEX idx_responsaveis_cpf  ON responsaveis (cpf);

-- Nulos para os alunos já cadastrados: o formulário passa a pedir na próxima edição.
ALTER TABLE alunos
    ADD COLUMN data_nascimento DATE,
    ADD COLUMN sexo            VARCHAR(10) CHECK (sexo IN ('MASCULINO', 'FEMININO')),
    ADD COLUMN responsavel_id  BIGINT REFERENCES responsaveis(id) ON DELETE SET NULL;
CREATE INDEX idx_alunos_responsavel ON alunos (responsavel_id);

-- ===== V7__portal_aluno.sql
-- Portal do aluno: o aluno entra com CPF + senha.
-- Sem linha nesta tabela (ou com senha_hash nula), vale a senha padrão da academia
-- (app.portal-aluno.senha-padrao). Ao trocar a senha no portal, o hash fica guardado aqui.
CREATE TABLE aluno_acessos (
    aluno_id           BIGINT PRIMARY KEY REFERENCES alunos(id) ON DELETE CASCADE,
    senha_hash         VARCHAR(100),
    senha_alterada_em  TIMESTAMPTZ,
    ultimo_login       TIMESTAMPTZ
);
ALTER TABLE aluno_acessos ENABLE ROW LEVEL SECURITY;

-- Login do portal procura o aluno pelo CPF.
CREATE INDEX idx_alunos_cpf ON alunos (cpf);

-- ===== V8__notificacoes_push.sql
-- Notificações push (Web Push / VAPID).

-- Par de chaves VAPID desta instalação: gerado sozinho na primeira subida (uma linha só).
CREATE TABLE push_chaves (
    id         SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
    publica    VARCHAR(120) NOT NULL,   -- ponto P-256 não comprimido, base64url
    privada    VARCHAR(80)  NOT NULL,   -- escalar d de 32 bytes, base64url
    criado_em  TIMESTAMPTZ  NOT NULL DEFAULT now()
);

-- Cada aparelho que ativou as notificações. Pertence a um usuário da equipe OU a um aluno.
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

-- Avisos já enviados (evita repetir quando o Asaas manda o mesmo evento mais de uma vez).
CREATE TABLE push_avisos_enviados (
    chave      VARCHAR(120) PRIMARY KEY,
    enviado_em TIMESTAMPTZ  NOT NULL DEFAULT now()
);

ALTER TABLE push_chaves          ENABLE ROW LEVEL SECURITY;
ALTER TABLE push_inscricoes      ENABLE ROW LEVEL SECURITY;
ALTER TABLE push_avisos_enviados ENABLE ROW LEVEL SECURITY;

-- ===== V9__graduacao_por_tempo.sql
-- Graduação passa a ser decidida só pelo tempo (a frequência é apenas informativa).

-- Faixa, grau e data da última graduação conferidos pela equipe. Os alunos já cadastrados
-- começam como "não conferidos"; os cadastrados a partir de agora já entram conferidos (o
-- próprio sistema grava true no cadastro).
ALTER TABLE alunos
    ADD COLUMN graduacao_conferida BOOLEAN NOT NULL DEFAULT false,
    -- Exame de troca de faixa agendado (null = sem exame marcado).
    ADD COLUMN data_exame_faixa    DATE;

-- ===== V10__turmas_horarios.sql
-- Turmas e horários, e a chamada ligada à turma.

-- Turmas da academia (ex.: Infantil, Adulto, No-Gi).
CREATE TABLE turmas (
    id         BIGSERIAL PRIMARY KEY,
    nome       VARCHAR(80)  NOT NULL,
    professor  VARCHAR(120),
    descricao  VARCHAR(255),          -- ex.: "4 a 12 anos", "todas as faixas"
    ativo      BOOLEAN      NOT NULL DEFAULT TRUE,
    criado_em  TIMESTAMPTZ  NOT NULL DEFAULT now()
);

-- Grade semanal: cada linha é um dia da semana com início e fim.
-- dia_semana segue a ISO 8601: 1 = segunda ... 7 = domingo.
CREATE TABLE turma_horarios (
    id          BIGSERIAL PRIMARY KEY,
    turma_id    BIGINT  NOT NULL REFERENCES turmas(id) ON DELETE CASCADE,
    dia_semana  INTEGER NOT NULL CHECK (dia_semana BETWEEN 1 AND 7),
    inicio      TIME    NOT NULL,
    fim         TIME    NOT NULL,
    CHECK (fim > inicio)
);
CREATE INDEX idx_turma_horarios_turma ON turma_horarios (turma_id);

-- Presença passa a ser da turma. As presenças antigas ficam sem turma (turma_id NULL).
ALTER TABLE presencas
    ADD COLUMN turma_id BIGINT REFERENCES turmas(id),
    -- Horário escolhido na chamada (só informativo; some se o horário for apagado da grade).
    ADD COLUMN turma_horario_id BIGINT REFERENCES turma_horarios(id) ON DELETE SET NULL;

-- Antes: uma presença por aluno por dia. Agora: uma por aluno, dia e turma.
-- NULLS NOT DISTINCT mantém as presenças antigas (sem turma) únicas por aluno e dia.
ALTER TABLE presencas DROP CONSTRAINT presenca_unica;
ALTER TABLE presencas ADD CONSTRAINT presenca_unica UNIQUE NULLS NOT DISTINCT (aluno_id, data, turma_id);
CREATE INDEX idx_presencas_turma ON presencas (turma_id, data);

ALTER TABLE turmas         ENABLE ROW LEVEL SECURITY;
ALTER TABLE turma_horarios ENABLE ROW LEVEL SECURITY;

-- ===== V11__faixa_em_varios_planos.sql
-- Uma faixa pode estar vinculada a vários planos (ex.: "Faixa Azul 2x/semana" e "Faixa Azul livre").
-- A chave deixa de ser só a faixa e passa a ser o par (plano, faixa).
ALTER TABLE plano_faixas DROP CONSTRAINT plano_faixas_pkey;
ALTER TABLE plano_faixas ADD CONSTRAINT plano_faixas_pkey PRIMARY KEY (plano_id, faixa);
-- A nova chave já começa por plano_id; o índice antigo ficou redundante.
DROP INDEX IF EXISTS idx_plano_faixas_plano;
CREATE INDEX idx_plano_faixas_faixa ON plano_faixas (faixa);

-- ===== V12__meses_minimos_grau.sql
-- Tempo mínimo separado para receber grau (meses_minimos passa a valer para a troca de faixa).
-- Começa igual ao meses_minimos para não mudar a situação de ninguém.
-- Com os dois em 0, a faixa é decidida só pelos treinos (presencas_minimas).
ALTER TABLE regras_graduacao
    ADD COLUMN meses_minimos_grau INTEGER NOT NULL DEFAULT 0 CHECK (meses_minimos_grau >= 0);

UPDATE regras_graduacao SET meses_minimos_grau = meses_minimos;
