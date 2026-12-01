REVOKE SELECT ON public.game_comments FROM anon, authenticated;
GRANT SELECT (id, game_id, display_name, body, created_at) ON public.game_comments TO anon, authenticated;