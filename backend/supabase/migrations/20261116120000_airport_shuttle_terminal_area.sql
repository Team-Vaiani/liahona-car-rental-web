-- Iloilo Airport pick-ups at the "Iloilo Airport Passenger Terminal", and the towns around the airport.
--
-- Searching for the airport on the booking form suggests "Iloilo Airport Passenger Terminal, Benigno S. Aquino
-- Jr. Avenue, Santa Barbara". In OpenStreetMap that is the airport shuttle stop in Santa Barbara town
-- (node 3771684723, at 10.822262, 122.529001), about 3.5 km east of the airport grounds and 2.5 km outside the
-- airport area, so booking RC-9GTLCC, pinned there, counted as outside every area. Two changes:
--
--   * The airport area also takes in 300 m around that stop. A pin there is an airport pick-up or return
--     (₱600 by default). 300 m covers the stop and the junction it sits on, but not Santa Barbara's plaza
--     (about 600 m away), which stays an ordinary town spot.
--   * The Iloilo City area also takes in everything within 3 km of the airport area (so about 4 km from the
--     airport grounds), at the city fee (₱300 by default). That covers Santa Barbara town (its plaza is
--     2.7 km out), Cabatuan town (2.6 km out) and the barangays around the airport (Cadagmayan, Dama, …),
--     which were outside every area before. Where it overlaps the airport area, the airport still wins
--     (priority), so the grounds and the shuttle stop keep the airport fee.
--
-- Pavia, between the city and Santa Barbara, is left as it was (outside every area): adding it is a fee
-- decision of its own.
--
-- Only the outlines change: the names and the fees staff set in Website editor → Delivery fees are kept.
-- Bookings already made keep the areas and fees they were made with (bookings_lock_delivery).

update public.delivery_zones z
set area = extensions.st_multi(extensions.st_union(
  z.area,
  extensions.st_buffer(
    extensions.st_setsrid(extensions.st_makepoint(122.529001, 10.822262), 4326)::extensions.geography, 300
  )::extensions.geometry
))
where z.id = 'airport';

-- Built from the airport area above, so it includes the shuttle stop's surroundings too.
update public.delivery_zones z
set area = extensions.st_multi(extensions.st_union(
  z.area,
  (select extensions.st_buffer(a.area::extensions.geography, 3000)::extensions.geometry
   from public.delivery_zones a where a.id = 'airport')
))
where z.id = 'city';
