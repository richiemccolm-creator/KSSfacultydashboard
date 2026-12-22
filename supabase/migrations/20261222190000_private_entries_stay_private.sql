-- "Allowlisted staff can view all pupil data for monitoring" lets staff read every
-- pupil_data row. That is right for tracker data, but a person's own calendar entries,
-- private sticky notes and day plan are kept in the same table. This rule applies on top
-- of the others: those rows can only be read by the person they belong to.
CREATE POLICY "Private entries are only read by their owner"
  ON public.pupil_data
  AS RESTRICTIVE
  FOR SELECT
  TO authenticated
  USING (
    data_type NOT IN ('academicCalendarEvents', 'stickyNotesV1', 'fhDashboardV1')
    OR user_id = (SELECT auth.uid())
  );
