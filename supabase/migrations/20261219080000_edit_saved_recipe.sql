-- Edit a saved recipe (2026-12-19, plan 6d): a member fixes an amount or a step the AI read wrong,
-- or adds a note. The saved recipe is the household's own copy, so its title and card can change;
-- its source (the page it was read from) and its household cannot. The checks on the table
-- (title length, card is an object under 30 kB, one save per title) still apply.
grant update (title, title_key, recipe) on public.saved_recipes to authenticated;
