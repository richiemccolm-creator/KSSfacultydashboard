-- https://www.glasgow.gov.uk/article/4276/School-Term-Dates
UPDATE public.shared_calendar_events SET date='2027-04-02'
WHERE date='2027-04-01' AND title='School Closes (2:30pm)' AND category='general';
UPDATE public.shared_calendar_events SET title='Holiday – Spring Break'
WHERE date BETWEEN '2027-04-05' AND '2027-04-16' AND title='Holiday – Easter' AND category='holiday';
WITH dates(title,date,category) AS (VALUES
  ('Pupils Return', DATE '2026-09-29', 'general'),
  ('Pupils Return', DATE '2026-10-19', 'general'),
  ('Pupils Return', DATE '2027-02-18', 'general'),
  ('Holiday – Good Friday', DATE '2027-03-26', 'holiday'),
  ('Holiday – Easter Monday', DATE '2027-03-29', 'holiday'),
  ('Pupils Return', DATE '2027-03-30', 'general'),
  ('Pupils Return', DATE '2027-04-19', 'general'),
  ('Pupils Return', DATE '2027-05-04', 'general'),
  ('INSET Day 5 (provisional)', DATE '2027-05-06', 'inset'),
  ('Pupils Return', DATE '2027-05-07', 'general'),
  ('Pupils Return', DATE '2027-06-01', 'general')
)
INSERT INTO public.shared_calendar_events(title,date,category)
SELECT title,date,category FROM dates d WHERE NOT EXISTS
(SELECT 1 FROM public.shared_calendar_events e WHERE e.date=d.date AND e.title=d.title);
