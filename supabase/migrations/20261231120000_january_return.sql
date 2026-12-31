-- Repair only the original shared defaults. Keep the return event ID where possible.
DELETE FROM public.shared_calendar_events
WHERE date = DATE '2027-01-05' AND category = 'holiday'
  AND title = 'Holiday – Christmas & New Year';

DELETE FROM public.shared_calendar_events
WHERE date = DATE '2027-01-06' AND category = 'general' AND title = 'Pupils Return'
  AND EXISTS (
    SELECT 1 FROM public.shared_calendar_events
    WHERE date = DATE '2027-01-05' AND title = 'Pupils Return' AND category = 'general'
  );

UPDATE public.shared_calendar_events SET date = DATE '2027-01-05'
WHERE date = DATE '2027-01-06' AND category = 'general' AND title = 'Pupils Return';
