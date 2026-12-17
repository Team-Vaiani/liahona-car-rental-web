-- SUVs now seat up to 8 (was 7). Only changes the row while it still has the original 7, so a count staff
-- have since set themselves is left alone.

update public.vehicles
set seats = 8
where slug = 'suv' and seats = 7;
