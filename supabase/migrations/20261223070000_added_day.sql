-- One package opened out of several becomes its own item (2026-12-23). It keeps the day its
-- package was added: its date is counted from there, not from the day it was opened, or a
-- correction ("Not opened") would give it more time than it has. Adding only: the day an item was
-- added is never changed afterwards. The inventory's existing row rules apply.

grant insert (added_at) on public.inventory_items to authenticated;
