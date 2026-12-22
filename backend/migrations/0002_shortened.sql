-- A try-on in the right colour can still come out with sleeves that are too short.
ALTER TABLE tryon
  DROP CONSTRAINT tryon_verdict_check,
  ADD CONSTRAINT tryon_verdict_check CHECK (verdict IN ('match', 'shifted', 'shortened', 'unmeasured'));
ALTER TABLE tryon_metric
  DROP CONSTRAINT tryon_metric_verdict_check,
  ADD CONSTRAINT tryon_metric_verdict_check CHECK (verdict IN ('match', 'shifted', 'shortened', 'unmeasured'));
