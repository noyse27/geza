-- Serialize live imports per title. A volatile function also sees earlier rows of a batch.
CREATE OR REPLACE FUNCTION record_view(
  target bigint, provider text, event_key text, viewed timestamptz, estimated boolean,
  only_if_unseen boolean DEFAULT false, original_time text DEFAULT NULL
) RETURNS SETOF bigint LANGUAGE plpgsql AS $$
DECLARE
  candidate watches%ROWTYPE;
  media_kind text;
BEGIN
  SELECT kind INTO media_kind FROM media WHERE id=target FOR NO KEY UPDATE;
  IF EXISTS (SELECT FROM watches WHERE source=provider AND source_id=event_key)
     OR (only_if_unseen AND EXISTS (SELECT FROM watches WHERE media_id=target)) THEN
    RETURN;
  END IF;
  IF media_kind IN ('movie','episode') AND viewed IS NOT NULL THEN
    SELECT * INTO candidate FROM watches
    WHERE media_id=target
      AND watched_at BETWEEN viewed-interval '10 minutes' AND viewed+interval '10 minutes'
      AND (watched_at AT TIME ZONE 'Europe/Berlin')::date=(viewed AT TIME ZONE 'Europe/Berlin')::date
    ORDER BY (source='geza'), time_estimated, created_at, id LIMIT 1 FOR UPDATE;
    IF FOUND THEN
      -- Keep the existing identity. Never move an automatic event back to a manual source.
      IF provider <> 'geza' AND (candidate.source='geza' OR
          (candidate.source<>provider AND candidate.time_estimated AND NOT estimated)) THEN
        UPDATE watches SET source=provider,source_id=event_key,watched_at=viewed,
          time_estimated=estimated,original_watched_at=original_time WHERE id=candidate.id;
        RETURN NEXT candidate.id;
      END IF;
      RETURN;
    END IF;
  END IF;
  RETURN QUERY INSERT INTO watches(media_id,source,source_id,watched_at,time_estimated,original_watched_at)
    VALUES(target,provider,event_key,viewed,estimated,original_time)
    ON CONFLICT(source,source_id) DO NOTHING RETURNING id;
END $$;
