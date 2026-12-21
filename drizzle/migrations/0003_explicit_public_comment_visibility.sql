ALTER TABLE public.game_comments ADD COLUMN is_public boolean NOT NULL DEFAULT true;
DROP POLICY "Anyone can read comments" ON public.game_comments;
CREATE POLICY "Read explicitly public comments" ON public.game_comments FOR SELECT TO anon, authenticated USING (is_public = true);
REVOKE SELECT ON public.game_comments FROM PUBLIC, anon, authenticated;
GRANT SELECT (id, game_id, display_name, body, created_at) ON public.game_comments TO anon, authenticated;
GRANT ALL ON public.game_comments TO service_role;