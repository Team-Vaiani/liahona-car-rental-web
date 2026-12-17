import { tourPhotos, tripPhotos, type ImageAsset } from "@/assets/config";
import { content } from "@/content";
import type { TripInput, TripPhoto } from "@/lib/trips";
import type { Tour, TourKind } from "@/types";

/**
 * The trips the Tours & Transfers pages started with (/special-offers/<slug>), keyed by the offer's name in
 * content.specialOffers.priceLists, which holds their names, prices and group sizes. Staff now change the trips
 * on Admin → Website editor → Tours & transfers (the trips table, src/lib/trips.ts), which starts with exactly
 * these (builtInTrips below); the website shows these only until the database has the table, or without a
 * Supabase connection.
 * Only the owner's own text goes here: a trip shows each part (tagline, intro, write-up sections, reasons to
 * book, itinerary, inclusions, closing banner) only once the owner has given it.
 *
 * `photos` names the owner's pictures in tripPhotos (src/assets/config.ts), shown in that order in the
 * page's photo grid, after the card's photo, which always leads; a name that isn't there is skipped. A trip without the owner's photos yet keeps them empty
 * (at the owner's request, Oct 2026) and shows a blank photo slot.
 */
export type TourDetails = Pick<Tour, "slug" | "tagline" | "intro" | "sections" | "highlights" | "itinerary" | "inclusions" | "closing"> & {
  photos: string[];
  /** The owner's route map in tripPhotos, and the write-up section (by index) it belongs at the end of. */
  map?: { photo: string; section: number };
};

export const tourDetails: Record<string, TourDetails> = {
  "Airport to Hotel (City Area)": {
    slug: "airport-to-hotel",
    // The owner's own text (Oct 2026).
    highlights: [
      {
        title: "Stress-free arrival",
        body: "Skip the hassle of finding transportation after a long flight. Book your ride in advance and enjoy a smooth airport pickup.",
      },
      {
        title: "Ideal for first-time visitors",
        body: "Explore Iloilo with confidence, even if you're unfamiliar with local transportation.",
      },
      {
        title: "Direct hotel transfer",
        body: "Travel straight from Iloilo International Airport to your hotel or accommodation in Metro Iloilo.",
      },
      {
        title: "Comfortable travel",
        body: "Enjoy an air-conditioned private van with space for your group and luggage.",
      },
      {
        title: "Confirmed rates in advance",
        body: "Know your transfer cost before arrival and plan your travel budget accordingly.",
      },
      {
        title: "Perfect for families and groups",
        body: "Travel together conveniently without arranging multiple vehicles.",
      },
      {
        title: "Peace of mind",
        body: "With your transportation arranged ahead of time, you can relax and focus on enjoying your Iloilo visit.",
      },
    ],
    photos: ["airport-van", "airport-city-welcome", "airport-greeting", "airport-terminal"],
  },

  "Iloilo City to Caticlan": {
    slug: "iloilo-city-to-caticlan",
    // The owner's own text (Oct 2026), sent as "Iloilo City to Caticlan Jetty Port: Your Gateway to Boracay!".
    tagline: "Your gateway to Boracay!",
    intro:
      "Before enjoying Boracay's white-sand beaches and crystal-clear waters, one important thing to plan is your transportation from Iloilo to Caticlan Jetty Port in Malay, Aklan.",
    sections: [
      {
        body: [
          "Caticlan Jetty Port is one of the main gateways to Boracay Island, where travelers take a boat to reach the island. For those coming from Iloilo, the journey involves several hours of land travel, making it important to choose a transportation option that suits your schedule and travel needs.",
        ],
      },
      {
        title: "How far is Iloilo City from Caticlan Port?",
        body: [
          "The road journey from Iloilo City to Caticlan generally takes around 4–6 hours, depending on traffic, road conditions, and your chosen route. Travelers should allow extra time, especially when catching a scheduled boat transfer or traveling with family and luggage.",
        ],
      },
      {
        title: "Why consider a private car or van with driver?",
        body: [
          "For travelers who prefer a more convenient journey, booking a private transfer with a driver is an option worth considering.",
          "Instead of coordinating multiple bus transfers, you can arrange pickup from your hotel, home, or preferred location in Iloilo City and travel directly to Caticlan Jetty Port. This is particularly convenient for families, groups of friends, tourists, and travelers carrying several bags.",
          "A private transfer also allows you to arrange your departure time in advance and travel together in one vehicle, helping make the journey more comfortable and organized.",
        ],
      },
    ],
    highlights: [],
    closing: {
      title: "Travel from Iloilo to Caticlan with ELA's Car Rental",
      body: [
        "ELA's Car Rental offers private transportation from Iloilo City to Caticlan Jetty Port, subject to availability and advance arrangement.",
        "Whether you're traveling with your family, friends, or a group, we can help you arrange transportation for your trip to Boracay.",
      ],
    },
    photos: [
      "caticlan-beach-family",
      "caticlan-boracay-sandcastle",
      "caticlan-boat",
      "caticlan-jetty-port",
      "caticlan-coast-van",
      "caticlan-white-beach",
    ],
    map: { photo: "caticlan-route-map", section: 1 },
  },

  "Iloilo City to Concepcion": {
    slug: "iloilo-city-to-concepcion",
    // The owner's own text (Oct 2026), sent as "Discover Concepcion, Iloilo: A Hidden Island Paradise in Northern Iloilo".
    tagline: "A hidden island paradise in northern Iloilo",
    intro:
      "Concepcion, Iloilo, a coastal municipality in northern Iloilo blessed with beautiful islands, white sand beaches, clear waters, and breathtaking mountain scenery. With approximately 16 offshore islands, Concepcion is an excellent destination for island hopping, snorkeling, swimming, and relaxing by the sea.",
    sections: [
      {
        title: "Must-visit attractions in Concepcion",
        body: [],
        list: [
          {
            title: "Agho Island",
            body: "Known for its beautiful white sand beach, coral gardens, and scenic coastal views, Agho Island is a wonderful destination for travelers who love nature and peaceful surroundings.",
          },
          {
            title: "Pan de Azucar Island and Mount Manaphag",
            body: "Pan de Azucar is the largest of Concepcion's islands. Its iconic Mount Manaphag rises dramatically above the surrounding landscape, creating one of the area's most recognizable views. The island also features interesting rock formations and beaches, making it attractive to nature lovers and adventure seekers.",
          },
          {
            title: "Bulubadiangan Island",
            body: "Famous for its shifting white sandbar and beautiful blue waters, Bulubadiangan Island is a favorite stop for visitors who want to swim, take photographs, and enjoy the coastal scenery.",
          },
          {
            title: "Malangabang and Igbon Islands",
            body: "These islands offer more opportunities to appreciate Concepcion's coastal beauty. Igbon is known for diving spots in its surrounding waters, while Malangabang provides a glimpse of island community life and scenic seaside views.",
          },
        ],
      },
      {
        title: "Things to do in Concepcion",
        body: [
          "Your visit can be more than just a beach trip. Depending on weather conditions and local arrangements, you can enjoy:",
        ],
        bullets: [
          "Island hopping to discover beautiful beaches and sandbars",
          "Swimming and snorkeling in suitable areas",
          "Photography and sightseeing",
          "Exploring natural rock formations",
          "Hiking adventures on Pan de Azucar, with appropriate local guidance",
          "Enjoying fresh seafood and experiencing local island life",
        ],
        after: [
          "Travel tip: Arrange your boat transfers and island-hopping itinerary ahead of time. Sea conditions, access, and available facilities can vary, so check with local operators before traveling.",
        ],
      },
      {
        title: "How to get to Concepcion from Iloilo City",
        body: [
          "Concepcion is located along the northeastern coast of Panay Island. The journey from Iloilo City takes you through the scenic countryside of northern Iloilo before reaching the coastal town, where you can arrange boat trips to the surrounding islands.",
          "For a more convenient journey, book a private van transfer with ELA's Car Rental.",
        ],
      },
      {
        title: "Why choose a private van transfer?",
        body: [],
        bullets: [
          "Convenient pickup and drop-off arrangements",
          "Comfortable travel for families, friends, and groups",
          "Flexible departure times by arrangement",
          "Space for passengers and luggage, depending on vehicle capacity",
          "Easier coordination with your planned boat departure",
        ],
        after: [
          "A private van transfer covers your land transportation. Boat transfers, island-hopping fees, and other travel expenses should be confirmed separately.",
        ],
      },
    ],
    highlights: [],
    closing: {
      title: "Make your Concepcion adventure more convenient with ELA's Car Rental",
      body: [
        "Whether you're planning a family vacation, a barkada getaway, or an island-hopping adventure, Concepcion offers a refreshing opportunity to explore the natural beauty of northern Iloilo.",
      ],
    },
    photos: ["concepcion-coast-van", "concepcion-sandbar", "concepcion-family"],
    map: { photo: "concepcion-route-map", section: 2 },
  },

  "City Tour": {
    slug: "city-tour",
    // The owner's own text (Oct 2026), sent as "Iloilo City Day Tour".
    intro:
      "Discover Iloilo's heritage, culture, local food, and top attractions with comfortable and convenient private transportation.",
    highlights: [
      { title: "Visit top attractions", body: "Explore Iloilo's famous landmarks, churches, and tourist spots." },
      { title: "Convenient transportation", body: "Travel between destinations without the hassle of finding rides." },
      { title: "Ideal for first-time visitors", body: "Enjoy a smoother and more organized city tour." },
      { title: "Flexible itinerary", body: "Customize your stops based on your interests and schedule." },
      { title: "Perfect for families and groups", body: "Travel together comfortably in a suitable vehicle." },
      { title: "Make the most of your day", body: "Explore more of Iloilo with transportation arranged in advance." },
    ],
    closing: { title: "Explore Iloilo with ease!" },
    photos: ["city-tour-family", "city-tour-collage", "city-tour-mansion"],
  },

  "City Tour + Garin Farm": {
    slug: "city-tour-garin-farm",
    // The owner's own text (Oct 2026), sent as "Iloilo City Tour + Garin Farm Pilgrimage Tour".
    tagline: "10–12 hours · Private transportation with ELA's Car Rental",
    intro:
      "Discover Iloilo's rich history, cultural landmarks, and spiritual attractions with a memorable day tour featuring the famous Garin Farm in San Joaquin, Iloilo.",
    highlights: [],
    itinerary: [
      { time: "8:00 AM", title: "Jaro Cathedral & Jaro Plaza", detail: "Visit one of Iloilo's most iconic religious landmarks." },
      {
        time: "9:00 AM",
        title: "Molo Church & Molo Mansion",
        detail: "Explore the historic church and heritage mansion, perfect for sightseeing and photo opportunities.",
      },
      { time: "10:00 AM", title: "Travel to Garin Farm, San Joaquin, Iloilo" },
      {
        time: "11:30 AM – 2:00 PM",
        title: "Garin Farm pilgrimage experience",
        detail:
          "Explore the farm, visit the religious attractions, experience the famous Stairway to Heaven, and enjoy scenic views. Lunch break included.",
      },
      {
        time: "2:00 PM",
        title: "Optional visit to Miagao Church",
        detail: "Visit the UNESCO World Heritage-listed church, subject to available time.",
      },
      { time: "3:00 PM", title: "Travel back to Iloilo City" },
      {
        time: "5:00 PM",
        title: "Iloilo River Esplanade",
        detail: "Enjoy a relaxing riverside walk and photo opportunities, depending on arrival time.",
      },
      { time: "6:00 PM – 8:00 PM", title: "Dinner & hotel drop-off" },
    ],
    inclusions: [
      "Private air-conditioned vehicle",
      "Professional driver",
      "Hotel pickup and drop-off within Iloilo City",
      "Flexible sightseeing and photo stops",
    ],
    photos: ["garin-farm-collage", "garin-farm-pilgrimage", "garin-farm-heaven"],
  },

  "Guimaras Tour": {
    slug: "guimaras-tour",
    // The owner's own text (Oct 2026), sent as "Guimaras Tour from Iloilo".
    tagline: "Enjoy an all-in package with van, driver, fuel & RORO!",
    intro:
      "Guimaras is famous for its sweet mangoes, beautiful beaches, historic landmarks, and scenic coastal views. Whether you're traveling with family, friends, or a group, a private tour allows you to explore the island comfortably without the hassle of arranging separate transportation.",
    sections: [
      {
        title: "What can you visit in Guimaras?",
        body: ["Your itinerary can include popular attractions such as:"],
        list: [
          { title: "Trappist Monastery", body: "Shop for local products and famous Guimaras mango delicacies." },
          { title: "Guisi Lighthouse", body: "Discover a historic lighthouse with scenic coastal views." },
          { title: "Alubihod Beach", body: "Enjoy the island's relaxing beach atmosphere." },
          { title: "Navalas Church", body: "Visit one of Guimaras' historic churches." },
          { title: "The Smallest Plaza", body: "Stop by a well-known local landmark." },
          { title: "Guimaras Wind Farm", body: "Enjoy scenic views and photo opportunities where access is permitted." },
        ],
      },
    ],
    highlights: [],
    closing: {
      title: "Why choose an all-in Guimaras tour package?",
      body: [
        "Traveling from Iloilo to Guimaras with a vehicle requires planning your ferry arrangements and sightseeing route. With an arranged package, you can enjoy the convenience of having your transportation organized in advance.",
      ],
    },
    photos: ["guimaras-windmills", "guimaras-collage", "guimaras-sign"],
    map: { photo: "guimaras-route-map", section: 0 },
  },

  "Iloilo City to Bancal Port, Carles": {
    slug: "iloilo-city-to-bancal-port",
    // The owner's own text (Oct 2026), sent as "Iloilo City to Bancal Port, Carles: Your Gateway to Gigantes Islands!".
    // Took the "Gigantes Day Tour" price at the owner's request (Oct 2026), then moved to the transfers; no photo of Bancal Port yet.
    tagline: "Your gateway to Gigantes Islands!",
    intro:
      "Planning to explore the beautiful Gigantes Islands in northern Iloilo? Your adventure starts with a land trip from Iloilo City to Bancal Port in Carles, Iloilo, the main jump-off point for island-hopping tours to Islas de Gigantes.",
    sections: [
      {
        body: [
          "The road journey typically takes around 4–5 hours, depending on traffic and road conditions. If you have a scheduled boat departure, it is best to leave Iloilo City early and allow extra time for unexpected delays and port arrangements.",
        ],
      },
      {
        title: "Why book a private transfer?",
        body: [
          "Booking a private car or van with a driver makes your trip more convenient. You can arrange pickup at your hotel, home, or preferred location in Iloilo City and travel directly to Bancal Port without the hassle of changing public transportation.",
          "Private transportation is especially helpful when carrying luggage, traveling with children, or catching an early morning island-hopping boat.",
        ],
      },
    ],
    highlights: [],
    closing: {
      title: "Travel comfortably with ELA's Car Rental",
      body: [
        "Let ELA's Car Rental take you from Iloilo City to Bancal Port, Carles, so you can focus on enjoying your Gigantes Islands adventure!",
      ],
    },
    photos: ["bancal-port", "bancal-gigantes-view"],
    map: { photo: "bancal-route-map", section: 0 },
  },

  "Private van with driver": {
    slug: "private-van-with-driver",
    // The owner's own text (Oct 2026), sent as "Private Van with Driver — ₱6,500 per Day". Its rate, hours,
    // fuel and coverage are the price card's rows (content.specialOffers.priceLists).
    tagline: "No itinerary yet? Explore Iloilo & Panay with a private vehicle and driver!",
    intro:
      "With ELA's Car Rental, you can hire a private vehicle with a driver and explore destinations across Iloilo Province and Panay Island without needing a fixed itinerary in advance.",
    sections: [
      {
        body: [
          "Whether you're visiting heritage landmarks, beautiful beaches, mountain destinations, local food spots, or neighboring provinces, you have the flexibility to plan your trip according to your interests.",
        ],
      },
      {
        title: "What's included?",
        body: [],
        bullets: [
          "Private van with driver",
          "10–12 hours of service per day",
          "Flexible destinations within Iloilo Province and Panay Island",
          "Convenient pickup and drop-off arrangements",
          "Ideal for families, barkadas, tourists, and group trips",
        ],
        after: [
          "Fuel is excluded and will be shouldered separately by the customer. Additional arrangements or charges may apply for extended hours, depending on the agreed booking terms.",
        ],
      },
      {
        title: "Where can you go?",
        body: ["Explore destinations such as:"],
        bullets: [
          "Iloilo City heritage and food tours",
          "Garin Farm and Miagao Church",
          "Gigantes Islands via Bancal Port, Carles",
          "Roxas City, Capiz",
          "Kalibo and other destinations in Aklan",
          "Antique's scenic coastal and mountain attractions",
        ],
        after: [
          "Travel time, route, and daily service hours should be considered when planning distant destinations. Boat transfers and island-hopping tours are separate unless specifically included.",
        ],
      },
    ],
    highlights: [],
    closing: {
      title: "Why book with ELA's Car Rental?",
      body: [
        "No need to worry about driving, navigating unfamiliar roads, or arranging multiple vehicles. Travel together, enjoy your stops, and make the most of your vacation with private transportation.",
      ],
    },
    photos: ["van-hire-collage"],
    map: { photo: "van-hire-map", section: 2 },
  },
};

/** One of the owner's photos (src/assets/config.ts) as a trip photo. */
function tripPhoto(photo: ImageAsset): TripPhoto | null {
  if (!photo.src || !photo.width || !photo.height) return null;
  return { file: { kind: "static", src: photo.src }, alt: photo.alt, width: photo.width, height: photo.height, focus: photo.focus ?? "" };
}

/**
 * Every trip as it started, in the Tours & Transfers page's order: the price lists' names, prices and group
 * sizes, plus the details above. The card's photo leads, then the rest in the owner's order.
 */
export const builtInTrips: TripInput[] = content.specialOffers.priceLists.flatMap((list) =>
  list.items.flatMap((item): TripInput[] => {
    const details = tourDetails[item.name];
    if (!details) return [];
    const card = tourPhotos[item.name];
    const listed = details.photos.map((name) => tripPhotos[name] ?? tourPhotos[name]).filter((photo): photo is ImageAsset => Boolean(photo));
    const ordered = card && listed.some((photo) => photo.src === card.src) ? [card, ...listed.filter((photo) => photo.src !== card.src)] : listed;
    const mapPhoto = details.map && tripPhotos[details.map.photo] && tripPhoto(tripPhotos[details.map.photo]);
    // A trip takes its list's kind and group size and is priced per van; the van with driver brings its own.
    const own = "kind" in item ? item : null;
    const capacity = own?.capacity ?? list.capacity;
    return [
      {
        slug: details.slug,
        kind: (own?.kind ?? list.id) as TourKind,
        name: item.name,
        price: item.price,
        unit: own?.unit ?? content.tourDetail.perVan,
        capacity,
        facts: own ? [...own.facts] : [{ label: content.tourDetail.capacity, value: capacity }],
        tagline: details.tagline ?? "",
        intro: details.intro ?? "",
        description: "",
        sections: (details.sections ?? []).map((section) => ({
          title: section.title ?? "",
          body: section.body,
          list: section.list ?? [],
          bullets: section.bullets ?? [],
          after: section.after ?? [],
        })),
        highlights: details.highlights,
        itinerary: (details.itinerary ?? []).map((stop) => ({ time: stop.time ?? "", title: stop.title, detail: stop.detail ?? "" })),
        inclusions: details.inclusions ?? [],
        closing: details.closing ? { title: details.closing.title, body: details.closing.body ?? [] } : null,
        photos: ordered.map(tripPhoto).filter((photo): photo is TripPhoto => photo !== null),
        map: mapPhoto && details.map ? { photo: mapPhoto, section: details.map.section } : null,
        published: true,
      },
    ];
  }),
);
