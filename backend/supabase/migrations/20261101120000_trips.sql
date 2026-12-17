-- Tours & Transfers trips (Admin → Website editor → Tours & transfers): the transfer routes, tour packages and
-- the van with driver on the website's Tours & Transfers page, each with its own page (/special-offers/<slug>).
-- Staff with the "Website editor" permission add, change, reorder, show or hide and delete them.
--
-- Each row holds everything its page shows. The parts that are lists are JSON, in the website's shapes
-- (frontend/src/lib/trips.ts):
--
--   facts       the rows under the price: [{label, value}]
--   sections    the write-ups: [{title, body: [paragraph], list: [{title, body}], bullets: [text], after: [paragraph]}]
--   highlights  the reasons to book: [{title, body}]
--   itinerary   the stops: [{time, title, detail}]
--   inclusions  what the price covers: [text]
--   closing     the "Ask about this trip" banner: {title, body: [paragraph]}, or null
--   photos      in order, the first being the card photo: [{file, alt, width, height, focus}], where file is
--               {kind: "static", src: "/images/tours/…"} (shipped with the website) or {kind: "upload", path}
--               (in the public "site-images" bucket, under trips/)
--   map         the route map, shown at the end of the write-up section at this index: {photo, section}, or null
--
-- An empty text or list is not shown: the pages show only details the owner has given. The table starts with
-- the trips the website had built in (frontend/src/content/tours.ts), which it keeps showing only until this
-- migration is applied.

create table public.trips (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) <= 80),
  -- transfers: a point-to-point transfer; tours: a tour package; hire: the van with driver, by the day
  -- (listed with the tour packages).
  kind text not null check (kind in ('transfers', 'tours', 'hire')),
  name text not null check (char_length(btrim(name)) between 1 and 120),
  -- Whole pesos, for the whole van: per trip, or per day.
  price integer not null check (price >= 0),
  -- What the price is for, e.g. "per van" or "per day".
  unit text not null default '',
  -- Who it carries, e.g. "Up to 15 passengers" (in the home page's teaser).
  capacity text not null default '',
  facts jsonb not null default '[]' check (jsonb_typeof(facts) = 'array'),
  tagline text not null default '',
  intro text not null default '',
  sections jsonb not null default '[]' check (jsonb_typeof(sections) = 'array'),
  highlights jsonb not null default '[]' check (jsonb_typeof(highlights) = 'array'),
  itinerary jsonb not null default '[]' check (jsonb_typeof(itinerary) = 'array'),
  inclusions jsonb not null default '[]' check (jsonb_typeof(inclusions) = 'array'),
  closing jsonb check (closing is null or jsonb_typeof(closing) = 'object'),
  photos jsonb not null default '[]' check (jsonb_typeof(photos) = 'array'),
  map jsonb check (map is null or jsonb_typeof(map) = 'object'),
  -- The order on the Tours & Transfers page, smallest first (within each list).
  sort_order integer not null default 0,
  published boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.trips is
  'Tours & Transfers trips and their pages, managed on Admin → Website editor → Tours & transfers. Only published ones show.';

create index trips_published_sort_order on public.trips (published, sort_order);

create trigger trips_set_updated_at before update on public.trips
  for each row execute function public.set_updated_at();

-- The website reads the trips switched on; the Website editor page reads and changes all of them.
alter table public.trips enable row level security;
create policy "Anyone reads published trips" on public.trips
  for select to anon, authenticated using (published);
create policy "Website editor manages trips" on public.trips
  for all to authenticated
  using ((select public.staff_can('{website}'))) with check ((select public.staff_can('{website}')));

grant select on public.trips to anon, authenticated;
grant insert, update, delete on public.trips to authenticated;
grant all on public.trips to service_role;

-- The trips as the website had them built in, in the page's order.
insert into public.trips (
  slug, kind, name, price, unit, capacity, facts, tagline, intro, sections, highlights, itinerary, inclusions,
  closing, photos, map, sort_order, published
)
select
  trip ->> 'slug',
  trip ->> 'kind',
  trip ->> 'name',
  (trip ->> 'price')::integer,
  trip ->> 'unit',
  trip ->> 'capacity',
  trip -> 'facts',
  trip ->> 'tagline',
  trip ->> 'intro',
  trip -> 'sections',
  trip -> 'highlights',
  trip -> 'itinerary',
  trip -> 'inclusions',
  nullif(trip -> 'closing', 'null'::jsonb),
  trip -> 'photos',
  nullif(trip -> 'map', 'null'::jsonb),
  position * 10,
  true
from jsonb_array_elements($trips$
[
  {
    "slug": "airport-to-hotel",
    "kind": "transfers",
    "name": "Airport to Hotel (City Area)",
    "price": 2000,
    "unit": "per van",
    "capacity": "Up to 15 passengers",
    "facts": [
      {
        "label": "Group size",
        "value": "Up to 15 passengers"
      }
    ],
    "tagline": "",
    "intro": "",
    "sections": [],
    "highlights": [
      {
        "title": "Stress-free arrival",
        "body": "Skip the hassle of finding transportation after a long flight. Book your ride in advance and enjoy a smooth airport pickup."
      },
      {
        "title": "Ideal for first-time visitors",
        "body": "Explore Iloilo with confidence, even if you're unfamiliar with local transportation."
      },
      {
        "title": "Direct hotel transfer",
        "body": "Travel straight from Iloilo International Airport to your hotel or accommodation in Metro Iloilo."
      },
      {
        "title": "Comfortable travel",
        "body": "Enjoy an air-conditioned private van with space for your group and luggage."
      },
      {
        "title": "Confirmed rates in advance",
        "body": "Know your transfer cost before arrival and plan your travel budget accordingly."
      },
      {
        "title": "Perfect for families and groups",
        "body": "Travel together conveniently without arranging multiple vehicles."
      },
      {
        "title": "Peace of mind",
        "body": "With your transportation arranged ahead of time, you can relax and focus on enjoying your Iloilo visit."
      }
    ],
    "itinerary": [],
    "inclusions": [],
    "closing": null,
    "photos": [
      {
        "file": {
          "kind": "static",
          "src": "/images/tours/airport-terminal.png"
        },
        "alt": "A plane landing over the Iloilo Airport terminal",
        "width": 1674,
        "height": 940,
        "focus": "50% 22%"
      },
      {
        "file": {
          "kind": "static",
          "src": "/images/tours/airport-van.jpg"
        },
        "alt": "Travellers with suitcases boarding a white ELA's van outside Iloilo Airport",
        "width": 1280,
        "height": 720,
        "focus": ""
      },
      {
        "file": {
          "kind": "static",
          "src": "/images/tours/airport-city-welcome.png"
        },
        "alt": "Two ELA's staff beside a white van as travellers photograph the Iloilo sign",
        "width": 1672,
        "height": 941,
        "focus": ""
      },
      {
        "file": {
          "kind": "static",
          "src": "/images/tours/airport-greeting.png"
        },
        "alt": "ELA's staff with a welcome sign greeting travellers outside Iloilo Airport",
        "width": 1672,
        "height": 941,
        "focus": ""
      }
    ],
    "map": null,
    "published": true
  },
  {
    "slug": "iloilo-city-to-caticlan",
    "kind": "transfers",
    "name": "Iloilo City to Caticlan",
    "price": 9000,
    "unit": "per van",
    "capacity": "Up to 15 passengers",
    "facts": [
      {
        "label": "Group size",
        "value": "Up to 15 passengers"
      }
    ],
    "tagline": "Your gateway to Boracay!",
    "intro": "Before enjoying Boracay's white-sand beaches and crystal-clear waters, one important thing to plan is your transportation from Iloilo to Caticlan Jetty Port in Malay, Aklan.",
    "sections": [
      {
        "title": "",
        "body": [
          "Caticlan Jetty Port is one of the main gateways to Boracay Island, where travelers take a boat to reach the island. For those coming from Iloilo, the journey involves several hours of land travel, making it important to choose a transportation option that suits your schedule and travel needs."
        ],
        "list": [],
        "bullets": [],
        "after": []
      },
      {
        "title": "How far is Iloilo City from Caticlan Port?",
        "body": [
          "The road journey from Iloilo City to Caticlan generally takes around 4–6 hours, depending on traffic, road conditions, and your chosen route. Travelers should allow extra time, especially when catching a scheduled boat transfer or traveling with family and luggage."
        ],
        "list": [],
        "bullets": [],
        "after": []
      },
      {
        "title": "Why consider a private car or van with driver?",
        "body": [
          "For travelers who prefer a more convenient journey, booking a private transfer with a driver is an option worth considering.",
          "Instead of coordinating multiple bus transfers, you can arrange pickup from your hotel, home, or preferred location in Iloilo City and travel directly to Caticlan Jetty Port. This is particularly convenient for families, groups of friends, tourists, and travelers carrying several bags.",
          "A private transfer also allows you to arrange your departure time in advance and travel together in one vehicle, helping make the journey more comfortable and organized."
        ],
        "list": [],
        "bullets": [],
        "after": []
      }
    ],
    "highlights": [],
    "itinerary": [],
    "inclusions": [],
    "closing": {
      "title": "Travel from Iloilo to Caticlan with ELA's Car Rental",
      "body": [
        "ELA's Car Rental offers private transportation from Iloilo City to Caticlan Jetty Port, subject to availability and advance arrangement.",
        "Whether you're traveling with your family, friends, or a group, we can help you arrange transportation for your trip to Boracay."
      ]
    },
    "photos": [
      {
        "file": {
          "kind": "static",
          "src": "/images/tours/caticlan-boracay-sandcastle.jpg"
        },
        "alt": "An \"I love Boracay\" sandcastle on White Beach",
        "width": 1280,
        "height": 853,
        "focus": "50% 90%"
      },
      {
        "file": {
          "kind": "static",
          "src": "/images/tours/caticlan-beach-family.jpg"
        },
        "alt": "A family on Boracay's White Beach at dusk",
        "width": 1280,
        "height": 853,
        "focus": ""
      },
      {
        "file": {
          "kind": "static",
          "src": "/images/tours/caticlan-boat.jpg"
        },
        "alt": "Travellers with luggage boarding a boat at the jetty",
        "width": 1280,
        "height": 853,
        "focus": ""
      },
      {
        "file": {
          "kind": "static",
          "src": "/images/tours/caticlan-jetty-port.jpg"
        },
        "alt": "Travellers with suitcases at the Caticlan Jetty Port Terminal",
        "width": 1280,
        "height": 855,
        "focus": ""
      },
      {
        "file": {
          "kind": "static",
          "src": "/images/tours/caticlan-coast-van.jpg"
        },
        "alt": "A white ELA's van on a coastal road above the sea",
        "width": 1280,
        "height": 720,
        "focus": ""
      },
      {
        "file": {
          "kind": "static",
          "src": "/images/tours/caticlan-white-beach.png"
        },
        "alt": "Three friends on Boracay's White Beach with a sailboat and palm trees",
        "width": 1774,
        "height": 887,
        "focus": ""
      }
    ],
    "map": {
      "photo": {
        "file": {
          "kind": "static",
          "src": "/images/tours/caticlan-route-map.jpg"
        },
        "alt": "Map of the drive from Iloilo City to Caticlan Jetty Port, about 4 to 6 hours",
        "width": 1266,
        "height": 1242,
        "focus": ""
      },
      "section": 1
    },
    "published": true
  },
  {
    "slug": "iloilo-city-to-concepcion",
    "kind": "transfers",
    "name": "Iloilo City to Concepcion",
    "price": 7000,
    "unit": "per van",
    "capacity": "Up to 15 passengers",
    "facts": [
      {
        "label": "Group size",
        "value": "Up to 15 passengers"
      }
    ],
    "tagline": "A hidden island paradise in northern Iloilo",
    "intro": "Concepcion, Iloilo, a coastal municipality in northern Iloilo blessed with beautiful islands, white sand beaches, clear waters, and breathtaking mountain scenery. With approximately 16 offshore islands, Concepcion is an excellent destination for island hopping, snorkeling, swimming, and relaxing by the sea.",
    "sections": [
      {
        "title": "Must-visit attractions in Concepcion",
        "body": [],
        "list": [
          {
            "title": "Agho Island",
            "body": "Known for its beautiful white sand beach, coral gardens, and scenic coastal views, Agho Island is a wonderful destination for travelers who love nature and peaceful surroundings."
          },
          {
            "title": "Pan de Azucar Island and Mount Manaphag",
            "body": "Pan de Azucar is the largest of Concepcion's islands. Its iconic Mount Manaphag rises dramatically above the surrounding landscape, creating one of the area's most recognizable views. The island also features interesting rock formations and beaches, making it attractive to nature lovers and adventure seekers."
          },
          {
            "title": "Bulubadiangan Island",
            "body": "Famous for its shifting white sandbar and beautiful blue waters, Bulubadiangan Island is a favorite stop for visitors who want to swim, take photographs, and enjoy the coastal scenery."
          },
          {
            "title": "Malangabang and Igbon Islands",
            "body": "These islands offer more opportunities to appreciate Concepcion's coastal beauty. Igbon is known for diving spots in its surrounding waters, while Malangabang provides a glimpse of island community life and scenic seaside views."
          }
        ],
        "bullets": [],
        "after": []
      },
      {
        "title": "Things to do in Concepcion",
        "body": [
          "Your visit can be more than just a beach trip. Depending on weather conditions and local arrangements, you can enjoy:"
        ],
        "list": [],
        "bullets": [
          "Island hopping to discover beautiful beaches and sandbars",
          "Swimming and snorkeling in suitable areas",
          "Photography and sightseeing",
          "Exploring natural rock formations",
          "Hiking adventures on Pan de Azucar, with appropriate local guidance",
          "Enjoying fresh seafood and experiencing local island life"
        ],
        "after": [
          "Travel tip: Arrange your boat transfers and island-hopping itinerary ahead of time. Sea conditions, access, and available facilities can vary, so check with local operators before traveling."
        ]
      },
      {
        "title": "How to get to Concepcion from Iloilo City",
        "body": [
          "Concepcion is located along the northeastern coast of Panay Island. The journey from Iloilo City takes you through the scenic countryside of northern Iloilo before reaching the coastal town, where you can arrange boat trips to the surrounding islands.",
          "For a more convenient journey, book a private van transfer with ELA's Car Rental."
        ],
        "list": [],
        "bullets": [],
        "after": []
      },
      {
        "title": "Why choose a private van transfer?",
        "body": [],
        "list": [],
        "bullets": [
          "Convenient pickup and drop-off arrangements",
          "Comfortable travel for families, friends, and groups",
          "Flexible departure times by arrangement",
          "Space for passengers and luggage, depending on vehicle capacity",
          "Easier coordination with your planned boat departure"
        ],
        "after": [
          "A private van transfer covers your land transportation. Boat transfers, island-hopping fees, and other travel expenses should be confirmed separately."
        ]
      }
    ],
    "highlights": [],
    "itinerary": [],
    "inclusions": [],
    "closing": {
      "title": "Make your Concepcion adventure more convenient with ELA's Car Rental",
      "body": [
        "Whether you're planning a family vacation, a barkada getaway, or an island-hopping adventure, Concepcion offers a refreshing opportunity to explore the natural beauty of northern Iloilo."
      ]
    },
    "photos": [
      {
        "file": {
          "kind": "static",
          "src": "/images/tours/concepcion-sandbar.png"
        },
        "alt": "Outrigger boats beside a white sandbar curving out to a green island off Concepcion",
        "width": 1672,
        "height": 941,
        "focus": ""
      },
      {
        "file": {
          "kind": "static",
          "src": "/images/tours/concepcion-coast-van.png"
        },
        "alt": "A white van on a coastal road above a beach and green hills",
        "width": 1672,
        "height": 941,
        "focus": ""
      },
      {
        "file": {
          "kind": "static",
          "src": "/images/tours/concepcion-family.png"
        },
        "alt": "A family of five on a white sandbar with a green island behind them",
        "width": 1672,
        "height": 941,
        "focus": ""
      }
    ],
    "map": {
      "photo": {
        "file": {
          "kind": "static",
          "src": "/images/tours/concepcion-route-map.png"
        },
        "alt": "Map of the drive from Iloilo City to Concepcion, Iloilo, about 1 hr 53 min (~95 km)",
        "width": 1145,
        "height": 1374,
        "focus": ""
      },
      "section": 2
    },
    "published": true
  },
  {
    "slug": "iloilo-city-to-bancal-port",
    "kind": "transfers",
    "name": "Iloilo City to Bancal Port, Carles",
    "price": 11000,
    "unit": "per van",
    "capacity": "Up to 15 passengers",
    "facts": [
      {
        "label": "Group size",
        "value": "Up to 15 passengers"
      }
    ],
    "tagline": "Your gateway to Gigantes Islands!",
    "intro": "Planning to explore the beautiful Gigantes Islands in northern Iloilo? Your adventure starts with a land trip from Iloilo City to Bancal Port in Carles, Iloilo, the main jump-off point for island-hopping tours to Islas de Gigantes.",
    "sections": [
      {
        "title": "",
        "body": [
          "The road journey typically takes around 4–5 hours, depending on traffic and road conditions. If you have a scheduled boat departure, it is best to leave Iloilo City early and allow extra time for unexpected delays and port arrangements."
        ],
        "list": [],
        "bullets": [],
        "after": []
      },
      {
        "title": "Why book a private transfer?",
        "body": [
          "Booking a private car or van with a driver makes your trip more convenient. You can arrange pickup at your hotel, home, or preferred location in Iloilo City and travel directly to Bancal Port without the hassle of changing public transportation.",
          "Private transportation is especially helpful when carrying luggage, traveling with children, or catching an early morning island-hopping boat."
        ],
        "list": [],
        "bullets": [],
        "after": []
      }
    ],
    "highlights": [],
    "itinerary": [],
    "inclusions": [],
    "closing": {
      "title": "Travel comfortably with ELA's Car Rental",
      "body": [
        "Let ELA's Car Rental take you from Iloilo City to Bancal Port, Carles, so you can focus on enjoying your Gigantes Islands adventure!"
      ]
    },
    "photos": [
      {
        "file": {
          "kind": "static",
          "src": "/images/tours/bancal-port.jpg"
        },
        "alt": "Travellers on the pier beside outrigger boats at Bancal Port",
        "width": 1280,
        "height": 720,
        "focus": ""
      },
      {
        "file": {
          "kind": "static",
          "src": "/images/tours/bancal-gigantes-view.jpg"
        },
        "alt": "A couple at a viewpoint above a white sandbar and a green island in the Gigantes Islands",
        "width": 1280,
        "height": 960,
        "focus": ""
      }
    ],
    "map": {
      "photo": {
        "file": {
          "kind": "static",
          "src": "/images/tours/bancal-route-map.jpg"
        },
        "alt": "Map of the drive from Iloilo City to Bancal Port, Carles, about 4 to 5 hours",
        "width": 1254,
        "height": 1254,
        "focus": ""
      },
      "section": 0
    },
    "published": true
  },
  {
    "slug": "city-tour",
    "kind": "tours",
    "name": "City Tour",
    "price": 9000,
    "unit": "per van",
    "capacity": "Up to 15 passengers",
    "facts": [
      {
        "label": "Group size",
        "value": "Up to 15 passengers"
      }
    ],
    "tagline": "",
    "intro": "Discover Iloilo's heritage, culture, local food, and top attractions with comfortable and convenient private transportation.",
    "sections": [],
    "highlights": [
      {
        "title": "Visit top attractions",
        "body": "Explore Iloilo's famous landmarks, churches, and tourist spots."
      },
      {
        "title": "Convenient transportation",
        "body": "Travel between destinations without the hassle of finding rides."
      },
      {
        "title": "Ideal for first-time visitors",
        "body": "Enjoy a smoother and more organized city tour."
      },
      {
        "title": "Flexible itinerary",
        "body": "Customize your stops based on your interests and schedule."
      },
      {
        "title": "Perfect for families and groups",
        "body": "Travel together comfortably in a suitable vehicle."
      },
      {
        "title": "Make the most of your day",
        "body": "Explore more of Iloilo with transportation arranged in advance."
      }
    ],
    "itinerary": [],
    "inclusions": [],
    "closing": {
      "title": "Explore Iloilo with ease!",
      "body": []
    },
    "photos": [
      {
        "file": {
          "kind": "static",
          "src": "/images/tours/city-tour-collage.jpg"
        },
        "alt": "Three ELA's cars in front of Iloilo heritage sites: a mansion, Jaro Cathedral and Calle Real",
        "width": 1280,
        "height": 427,
        "focus": ""
      },
      {
        "file": {
          "kind": "static",
          "src": "/images/tours/city-tour-family.jpg"
        },
        "alt": "A family beside a white ELA's van in front of a heritage building on Calle Real",
        "width": 1280,
        "height": 853,
        "focus": ""
      },
      {
        "file": {
          "kind": "static",
          "src": "/images/tours/city-tour-mansion.jpg"
        },
        "alt": "A white ELA's van outside a lit-up heritage mansion at dusk",
        "width": 1280,
        "height": 853,
        "focus": ""
      }
    ],
    "map": null,
    "published": true
  },
  {
    "slug": "city-tour-garin-farm",
    "kind": "tours",
    "name": "City Tour + Garin Farm",
    "price": 10000,
    "unit": "per van",
    "capacity": "Up to 15 passengers",
    "facts": [
      {
        "label": "Group size",
        "value": "Up to 15 passengers"
      }
    ],
    "tagline": "10–12 hours · Private transportation with ELA's Car Rental",
    "intro": "Discover Iloilo's rich history, cultural landmarks, and spiritual attractions with a memorable day tour featuring the famous Garin Farm in San Joaquin, Iloilo.",
    "sections": [],
    "highlights": [],
    "itinerary": [
      {
        "time": "8:00 AM",
        "title": "Jaro Cathedral & Jaro Plaza",
        "detail": "Visit one of Iloilo's most iconic religious landmarks."
      },
      {
        "time": "9:00 AM",
        "title": "Molo Church & Molo Mansion",
        "detail": "Explore the historic church and heritage mansion, perfect for sightseeing and photo opportunities."
      },
      {
        "time": "10:00 AM",
        "title": "Travel to Garin Farm, San Joaquin, Iloilo",
        "detail": ""
      },
      {
        "time": "11:30 AM – 2:00 PM",
        "title": "Garin Farm pilgrimage experience",
        "detail": "Explore the farm, visit the religious attractions, experience the famous Stairway to Heaven, and enjoy scenic views. Lunch break included."
      },
      {
        "time": "2:00 PM",
        "title": "Optional visit to Miagao Church",
        "detail": "Visit the UNESCO World Heritage-listed church, subject to available time."
      },
      {
        "time": "3:00 PM",
        "title": "Travel back to Iloilo City",
        "detail": ""
      },
      {
        "time": "5:00 PM",
        "title": "Iloilo River Esplanade",
        "detail": "Enjoy a relaxing riverside walk and photo opportunities, depending on arrival time."
      },
      {
        "time": "6:00 PM – 8:00 PM",
        "title": "Dinner & hotel drop-off",
        "detail": ""
      }
    ],
    "inclusions": [
      "Private air-conditioned vehicle",
      "Professional driver",
      "Hotel pickup and drop-off within Iloilo City",
      "Flexible sightseeing and photo stops"
    ],
    "closing": null,
    "photos": [
      {
        "file": {
          "kind": "static",
          "src": "/images/tours/garin-farm-collage.jpg"
        },
        "alt": "Iloilo sights side by side: the Esplanade, an arch, Miagao Church, Garin Farm's white heaven and its lit pilgrimage walk",
        "width": 1280,
        "height": 463,
        "focus": ""
      },
      {
        "file": {
          "kind": "static",
          "src": "/images/tours/garin-farm-pilgrimage.jpg"
        },
        "alt": "A family beside a red ELA's car at the lit entrance to the Garin Farm pilgrimage at dusk",
        "width": 1280,
        "height": 720,
        "focus": ""
      },
      {
        "file": {
          "kind": "static",
          "src": "/images/tours/garin-farm-heaven.png"
        },
        "alt": "A couple in front of the white heaven sculptures and cross at Garin Farm",
        "width": 1448,
        "height": 1086,
        "focus": ""
      }
    ],
    "map": null,
    "published": true
  },
  {
    "slug": "guimaras-tour",
    "kind": "tours",
    "name": "Guimaras Tour",
    "price": 11500,
    "unit": "per van",
    "capacity": "Up to 15 passengers",
    "facts": [
      {
        "label": "Group size",
        "value": "Up to 15 passengers"
      }
    ],
    "tagline": "Enjoy an all-in package with van, driver, fuel & RORO!",
    "intro": "Guimaras is famous for its sweet mangoes, beautiful beaches, historic landmarks, and scenic coastal views. Whether you're traveling with family, friends, or a group, a private tour allows you to explore the island comfortably without the hassle of arranging separate transportation.",
    "sections": [
      {
        "title": "What can you visit in Guimaras?",
        "body": [
          "Your itinerary can include popular attractions such as:"
        ],
        "list": [
          {
            "title": "Trappist Monastery",
            "body": "Shop for local products and famous Guimaras mango delicacies."
          },
          {
            "title": "Guisi Lighthouse",
            "body": "Discover a historic lighthouse with scenic coastal views."
          },
          {
            "title": "Alubihod Beach",
            "body": "Enjoy the island's relaxing beach atmosphere."
          },
          {
            "title": "Navalas Church",
            "body": "Visit one of Guimaras' historic churches."
          },
          {
            "title": "The Smallest Plaza",
            "body": "Stop by a well-known local landmark."
          },
          {
            "title": "Guimaras Wind Farm",
            "body": "Enjoy scenic views and photo opportunities where access is permitted."
          }
        ],
        "bullets": [],
        "after": []
      }
    ],
    "highlights": [],
    "itinerary": [],
    "inclusions": [],
    "closing": {
      "title": "Why choose an all-in Guimaras tour package?",
      "body": [
        "Traveling from Iloilo to Guimaras with a vehicle requires planning your ferry arrangements and sightseeing route. With an arranged package, you can enjoy the convenience of having your transportation organized in advance."
      ]
    },
    "photos": [
      {
        "file": {
          "kind": "static",
          "src": "/images/tours/guimaras-collage.jpg"
        },
        "alt": "Guimaras sights together: mangoes, pizza, windmills at sunset, the Guimaras sign before the capitol and a white-sand cove",
        "width": 1280,
        "height": 427,
        "focus": "bottom"
      },
      {
        "file": {
          "kind": "static",
          "src": "/images/tours/guimaras-windmills.jpg"
        },
        "alt": "A family at a viewpoint with the Guimaras wind turbines behind them",
        "width": 1280,
        "height": 720,
        "focus": ""
      },
      {
        "file": {
          "kind": "static",
          "src": "/images/tours/guimaras-sign.jpg"
        },
        "alt": "Travellers at the colourful Guimaras sign in front of the provincial capitol, with an ELA's van",
        "width": 1280,
        "height": 960,
        "focus": ""
      }
    ],
    "map": {
      "photo": {
        "file": {
          "kind": "static",
          "src": "/images/tours/guimaras-route-map.jpg"
        },
        "alt": "Map of the trip from Iloilo City to Guimaras by van and RoRo ferry, about 1 to 1.5 hours",
        "width": 1254,
        "height": 1254,
        "focus": ""
      },
      "section": 0
    },
    "published": true
  },
  {
    "slug": "private-van-with-driver",
    "kind": "hire",
    "name": "Private van with driver",
    "price": 6500,
    "unit": "per day",
    "capacity": "Per day, 10–12 hours, fuel excluded",
    "facts": [
      {
        "label": "Service hours",
        "value": "10–12 hours a day"
      },
      {
        "label": "Fuel",
        "value": "Excluded"
      },
      {
        "label": "Coverage",
        "value": "Iloilo Province and Panay Island"
      }
    ],
    "tagline": "No itinerary yet? Explore Iloilo & Panay with a private vehicle and driver!",
    "intro": "With ELA's Car Rental, you can hire a private vehicle with a driver and explore destinations across Iloilo Province and Panay Island without needing a fixed itinerary in advance.",
    "sections": [
      {
        "title": "",
        "body": [
          "Whether you're visiting heritage landmarks, beautiful beaches, mountain destinations, local food spots, or neighboring provinces, you have the flexibility to plan your trip according to your interests."
        ],
        "list": [],
        "bullets": [],
        "after": []
      },
      {
        "title": "What's included?",
        "body": [],
        "list": [],
        "bullets": [
          "Private van with driver",
          "10–12 hours of service per day",
          "Flexible destinations within Iloilo Province and Panay Island",
          "Convenient pickup and drop-off arrangements",
          "Ideal for families, barkadas, tourists, and group trips"
        ],
        "after": [
          "Fuel is excluded and will be shouldered separately by the customer. Additional arrangements or charges may apply for extended hours, depending on the agreed booking terms."
        ]
      },
      {
        "title": "Where can you go?",
        "body": [
          "Explore destinations such as:"
        ],
        "list": [],
        "bullets": [
          "Iloilo City heritage and food tours",
          "Garin Farm and Miagao Church",
          "Gigantes Islands via Bancal Port, Carles",
          "Roxas City, Capiz",
          "Kalibo and other destinations in Aklan",
          "Antique's scenic coastal and mountain attractions"
        ],
        "after": [
          "Travel time, route, and daily service hours should be considered when planning distant destinations. Boat transfers and island-hopping tours are separate unless specifically included."
        ]
      }
    ],
    "highlights": [],
    "itinerary": [],
    "inclusions": [],
    "closing": {
      "title": "Why book with ELA's Car Rental?",
      "body": [
        "No need to worry about driving, navigating unfamiliar roads, or arranging multiple vehicles. Travel together, enjoy your stops, and make the most of your vacation with private transportation."
      ]
    },
    "photos": [
      {
        "file": {
          "kind": "static",
          "src": "/images/tours/van-hire-collage.jpg"
        },
        "alt": "An ELA's van and car on a coastal road with Panay sights behind: Miagao Church, Garin Farm, Iloilo City, Calle Real, Antique, Gigantes Islands, Kamalasag Falls and Boracay",
        "width": 1280,
        "height": 512,
        "focus": "bottom"
      }
    ],
    "map": {
      "photo": {
        "file": {
          "kind": "static",
          "src": "/images/tours/van-hire-map.jpg"
        },
        "alt": "Map of Panay marking Boracay, Roxas City, Carles, Concepcion, Aningalan, Iloilo City, Miagao Church, Garin Farm and Guimaras Island",
        "width": 1080,
        "height": 1350,
        "focus": ""
      },
      "section": 2
    },
    "published": true
  }
]
$trips$::jsonb) with ordinality as built_in (trip, position)
on conflict (slug) do nothing;
