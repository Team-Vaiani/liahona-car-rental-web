/**
 * Sample vlogs, shown only where the website has no Supabase connection (local work and screenshots). The real
 * ones come from the vlogs table (Website editor → Vlogs), with their videos on Bunny Stream.
 */

import type { PublicVlog } from "@/lib/vlogs";

/** Newest first. */
export const mockVlogs: PublicVlog[] = [
  {
    slug: "elas-car-rental-website-goes-live",
    title: "ELA's Car Rental Website Goes Live!",
    author: "Peter",
    uploadedOn: "2077-10-23",
    durationLabel: "4:12",
    poster: { src: "/images/featured-backdrop.webp", alt: "A street at sunset" },
    description: [
      "Watch as Peter and Erika demonstrate on how to use their car rental website. Customers are guided on the easy-to-use and friendly interface of ELA's to ensure a smooth and quick booking process with everything they need to know at the ready.",
    ],
    comments: [
      {
        name: "John",
        bookings: 3,
        postedAt: "2077-10-24",
        body: "Helpful stuff. Good to see that even a local business like ELA's is adapting to the modern age.",
      },
      {
        name: "Suzy Bautista",
        postedAt: "2077-10-25",
        body: "I just registered an account to try this out after watching this video!",
      },
    ],
    embedUrl: null,
  },
  {
    slug: "iloilo-city-to-caticlan-the-drive",
    title: "Iloilo City to Caticlan: The Whole Drive in Five Minutes",
    author: "Erika",
    uploadedOn: "2077-10-09",
    durationLabel: "5:03",
    poster: { src: "/images/tours/caticlan-coast-van.jpg", alt: "ELA's van on the coast road to Caticlan" },
    description: [
      "From the city to the Caticlan jetty port, sped up from start to finish. Erika points out the stopovers, the best time to leave and where to grab breakfast on the way to Boracay.",
    ],
    comments: [
      { name: "Mark", bookings: 1, postedAt: "2077-10-11", body: "We did this trip last summer. The driver knew every shortcut!" },
    ],
    embedUrl: null,
  },
  {
    slug: "picking-up-your-car-at-iloilo-airport",
    title: "Picking Up Your Car at Iloilo Airport",
    author: "Peter",
    uploadedOn: "2077-09-28",
    durationLabel: "2:47",
    poster: { src: "/images/tours/airport-van.jpg", alt: "ELA's van waiting at Iloilo Airport" },
    description: [
      "Landing soon? Peter walks you from the arrivals exit to your car, shows what to bring and how the hand-over works.",
    ],
    comments: [],
    embedUrl: null,
  },
  {
    slug: "a-day-out-at-garin-farm",
    title: "A Day Out at Garin Farm",
    author: "Erika",
    uploadedOn: "2077-09-14",
    durationLabel: "3:30",
    poster: { src: "/images/tours/garin-farm-heaven.png", alt: "The white stairway at Garin Farm" },
    description: ["Erika takes a family of five up the pilgrimage stairway at Garin Farm and back in time for lunch."],
    comments: [],
    embedUrl: null,
  },
  {
    slug: "guimaras-island-hopping-with-the-family",
    title: "Guimaras Island Hopping with the Family",
    author: "Peter",
    uploadedOn: "2077-08-30",
    durationLabel: "4:48",
    poster: { src: "/images/tours/guimaras-windmills.jpg", alt: "Wind turbines on Guimaras" },
    description: ["Mangoes, windmills and a boat between islands: a full day on Guimaras with one of our renter families."],
    comments: [],
    embedUrl: null,
  },
];
