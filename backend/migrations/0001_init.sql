CREATE TABLE workspace (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at            timestamptz NOT NULL,
  expires_at            timestamptz NOT NULL,
  next_order_number     integer NOT NULL DEFAULT 1001 CHECK (next_order_number >= 1001),
  answer_window_minutes integer NOT NULL DEFAULT 1440 CHECK (answer_window_minutes BETWEEN 5 AND 10080),
  no_answer_action      text    NOT NULL DEFAULT 'keep' CHECK (no_answer_action IN ('keep', 'release', 'cancel')),
  hold_min_total_inr    integer NOT NULL DEFAULT 0 CHECK (hold_min_total_inr BETWEEN 0 AND 1000000),
  rto_cost_inr          integer NOT NULL DEFAULT 160 CHECK (rto_cost_inr BETWEEN 0 AND 10000),
  CHECK (expires_at > created_at)
);
CREATE INDEX workspace_expires_idx ON workspace (expires_at);

CREATE TABLE orders (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id       uuid NOT NULL REFERENCES workspace (id) ON DELETE CASCADE,
  number             integer NOT NULL,
  client_ref         uuid NOT NULL,
  product_id         text NOT NULL,
  ordered_variant_id text NOT NULL,
  current_variant_id text NOT NULL,
  payment_method     text NOT NULL CHECK (payment_method IN ('cod', 'prepaid')),
  total_inr          integer NOT NULL CHECK (total_inr > 0),
  customer_name      text NOT NULL,
  customer_city      text NOT NULL,
  address_line       text NOT NULL,
  status             text NOT NULL CHECK (status IN ('on_hold', 'released', 'cancelled')),
  attention          text NOT NULL DEFAULT 'none' CHECK (attention IN ('none', 'address', 'no_answer')),
  resolution         text CHECK (resolution IN ('not_held', 'shopper_send', 'shopper_cancel', 'rule_release',
                                                'rule_cancel', 'store_release', 'store_cancel')),
  hold_until         timestamptz,
  message_sent_at    timestamptz,
  opened_at          timestamptz,
  answered_at        timestamptz,
  resolved_at        timestamptz,
  created_at         timestamptz NOT NULL,
  updated_at         timestamptz NOT NULL,
  UNIQUE (workspace_id, number),
  UNIQUE (workspace_id, client_ref),
  CONSTRAINT resolved_together CHECK ((status = 'on_hold') = (resolution IS NULL)
                                  AND (status = 'on_hold') = (resolved_at IS NULL)),
  CONSTRAINT resolution_fits_status CHECK (
    status = 'on_hold'
    OR (status = 'released'  AND resolution IN ('not_held', 'shopper_send', 'rule_release', 'store_release'))
    OR (status = 'cancelled' AND resolution IN ('shopper_cancel', 'rule_cancel', 'store_cancel'))),
  CONSTRAINT hold_has_deadline CHECK (status <> 'on_hold' OR hold_until IS NOT NULL),
  CONSTRAINT attention_only_on_hold CHECK (attention = 'none' OR status = 'on_hold'),
  CONSTRAINT answered_means_shopper CHECK (
    (answered_at IS NOT NULL) = (COALESCE(resolution, '') IN ('shopper_send', 'shopper_cancel')))
);
CREATE INDEX orders_board_idx ON orders (workspace_id, created_at DESC);
CREATE INDEX orders_due_idx   ON orders (hold_until) WHERE status = 'on_hold';

CREATE TABLE order_event (
  id              bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  order_id        uuid NOT NULL REFERENCES orders (id) ON DELETE CASCADE,
  type            text NOT NULL CHECK (type IN ('created', 'held', 'message_sent', 'opened', 'photo_added',
                    'photo_deleted', 'tryon_ready', 'tryon_failed', 'address_flagged', 'no_answer_flagged',
                    'swapped', 'released', 'cancelled')),
  actor           text NOT NULL CHECK (actor IN ('shopper', 'store', 'rule', 'system')),
  from_variant_id text,
  to_variant_id   text,
  at              timestamptz NOT NULL,
  CONSTRAINT swap_names_both CHECK ((type = 'swapped') = (from_variant_id IS NOT NULL AND to_variant_id IS NOT NULL))
);
CREATE INDEX order_event_timeline_idx ON order_event (order_id, id);
CREATE UNIQUE INDEX order_event_once_idx ON order_event (order_id, type)
  WHERE type IN ('created', 'held', 'message_sent', 'opened', 'released', 'cancelled');

CREATE TABLE image (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id        uuid NOT NULL REFERENCES orders (id) ON DELETE CASCADE,
  kind            text NOT NULL CHECK (kind IN ('person', 'render')),
  sha256          text NOT NULL CHECK (sha256 ~ '^[0-9a-f]{64}$'),
  mime            text NOT NULL CHECK (mime IN ('image/jpeg', 'image/png')),
  width           integer NOT NULL CHECK (width > 0),
  height          integer NOT NULL CHECK (height > 0),
  bytes           bytea NOT NULL CHECK (octet_length(bytes) BETWEEN 1 AND 8388608),
  consent_version text,
  consented_at    timestamptz,
  created_at      timestamptz NOT NULL,
  expires_at      timestamptz NOT NULL,
  CONSTRAINT person_needs_consent CHECK ((kind = 'person') = (consent_version IS NOT NULL AND consented_at IS NOT NULL))
);
CREATE INDEX image_order_idx   ON image (order_id);
CREATE INDEX image_expires_idx ON image (expires_at);
CREATE UNIQUE INDEX image_one_person_idx ON image (order_id) WHERE kind = 'person';

CREATE TABLE tryon (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id         uuid NOT NULL REFERENCES orders (id) ON DELETE CASCADE,
  variant_id       text NOT NULL,
  person_image_id  uuid REFERENCES image (id) DEFERRABLE INITIALLY DEFERRED,
  result_image_id  uuid REFERENCES image (id) DEFERRABLE INITIALLY DEFERRED,
  source           text NOT NULL CHECK (source IN ('live', 'mock')),
  attempt          smallint NOT NULL CHECK (attempt BETWEEN 1 AND 9),
  idempotency_key  text NOT NULL UNIQUE CHECK (idempotency_key ~ '^[A-Za-z0-9_-]{8,128}$'),
  person_upload_id  text,
  garment_upload_id text,
  clothsy_tryon_id text,
  status           text NOT NULL CHECK (status IN ('queued', 'rendering', 'ready', 'failed', 'deleted')),
  error_code       text,
  drift_de00       numeric(5, 2) CHECK (drift_de00 >= 0),
  verdict          text CHECK (verdict IN ('match', 'shifted', 'unmeasured')),
  lease_until      timestamptz NOT NULL,
  next_poll_at     timestamptz NOT NULL,
  queued_at        timestamptz NOT NULL,
  started_at       timestamptz,
  accepted_at      timestamptz,
  last_polled_at   timestamptz,
  finished_at      timestamptz,
  result_url       text,
  CONSTRAINT active_needs_photo CHECK (status NOT IN ('queued', 'rendering', 'ready') OR person_image_id IS NOT NULL),
  CONSTRAINT rendering_is_started CHECK (status <> 'rendering' OR (clothsy_tryon_id IS NOT NULL AND accepted_at IS NOT NULL)),
  CONSTRAINT accepted_after_start CHECK (accepted_at IS NULL OR started_at IS NOT NULL),
  CONSTRAINT start_names_uploads CHECK (started_at IS NULL OR garment_upload_id IS NOT NULL),
  CONSTRAINT ready_is_complete CHECK (status <> 'ready' OR (result_image_id IS NOT NULL AND verdict IS NOT NULL
                                                           AND finished_at IS NOT NULL)),
  CONSTRAINT failed_has_code CHECK ((status = 'failed') = (error_code IS NOT NULL)),
  CONSTRAINT drift_when_measured CHECK ((COALESCE(verdict, 'unmeasured') = 'unmeasured') = (drift_de00 IS NULL))
);
CREATE INDEX tryon_order_idx    ON tryon (order_id);
CREATE INDEX tryon_person_idx   ON tryon (person_image_id);
CREATE INDEX tryon_result_idx   ON tryon (result_image_id);
CREATE INDEX tryon_inflight_idx ON tryon (next_poll_at) WHERE status IN ('queued', 'rendering');
CREATE INDEX tryon_started_idx  ON tryon (started_at);
CREATE UNIQUE INDEX tryon_active_idx ON tryon (order_id, variant_id) WHERE status IN ('queued', 'rendering', 'ready');

CREATE TABLE tryon_metric (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  outcome     text NOT NULL CHECK (outcome IN ('ready', 'failed')),
  error_code  text,
  latency_ms  integer CHECK (latency_ms >= 0),
  poll_gap_ms integer CHECK (poll_gap_ms >= 0),
  verdict     text CHECK (verdict IN ('match', 'shifted', 'unmeasured')),
  drift_de00  numeric(5, 2) CHECK (drift_de00 >= 0),
  finished_at timestamptz NOT NULL,
  CONSTRAINT metric_failed_has_code CHECK ((outcome = 'failed') = (error_code IS NOT NULL)),
  CONSTRAINT metric_ready_has_verdict CHECK ((outcome = 'ready') = (verdict IS NOT NULL AND latency_ms IS NOT NULL))
);

CREATE TABLE engine_state (
  id         boolean PRIMARY KEY DEFAULT true CHECK (id),
  credits    integer NOT NULL CHECK (credits >= 0),
  checked_at timestamptz NOT NULL
);

CREATE TABLE clothsy_upload (
  sha256           text PRIMARY KEY CHECK (sha256 ~ '^[0-9a-f]{64}$'),
  clothsy_image_id text NOT NULL,
  expires_at       timestamptz NOT NULL
);
CREATE INDEX clothsy_upload_expires_idx ON clothsy_upload (expires_at);

CREATE TABLE experiment_session (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  consent_version text NOT NULL,
  created_at      timestamptz NOT NULL
);

CREATE TABLE experiment_answer (
  session_id uuid NOT NULL REFERENCES experiment_session (id) ON DELETE CASCADE,
  trial      smallint NOT NULL CHECK (trial BETWEEN 1 AND 6),
  arm        text NOT NULL CHECK (arm IN ('text', 'listing', 'worn')),
  variant_id text NOT NULL,
  decision   text NOT NULL CHECK (decision IN ('send', 'swap', 'cancel')),
  sureness   smallint NOT NULL CHECK (sureness BETWEEN 1 AND 7),
  elapsed_ms integer NOT NULL CHECK (elapsed_ms BETWEEN 0 AND 3600000),
  created_at timestamptz NOT NULL,
  PRIMARY KEY (session_id, trial)
);
