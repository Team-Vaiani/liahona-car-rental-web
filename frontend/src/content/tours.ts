import type { Tour, TourPhoto } from "@/types";

/**
 * The tours the site shows while it has no Supabase connection (see src/api/tours.ts). With a connection, staff
 * edit the same list in Admin → Website editor → Tours (the trips table, filled by …_liahona_tours.sql).
 */

/** A photo in public/images/tours, supplied by Liahona. */
function photo(file: string, alt: string): TourPhoto {
  return { file: { kind: "static", src: `/images/tours/${file}.webp` }, alt };
}

const tour = (value: Pick<Tour, "slug" | "name" | "description"> & Partial<Tour>): Tour => ({
  id: value.slug,
  price: null,
  priceUnit: "",
  photo: null,
  stops: [],
  published: true,
  ...value,
});

export const fallbackTours: Tour[] = [
  tour({
    slug: "city-tour",
    name: "City Tour",
    description: "The best-known sights in and around Puerto Princesa.",
    stops: [
      { name: "Underground River", photo: photo("underground-river", "Inside a cave of the Underground River, with green water below") },
      { name: "Honda Bay", photo: photo("honda-bay", "An outrigger boat on clear water at Honda Bay") },
      { name: "Baker's Hill", photo: photo("bakers-hill", "The Baker's Hill sign and garden") },
      { name: "Mitra Ranch", photo: photo("mitra-ranch", "A horse grazing on the hill at Mitra Ranch") },
      { name: "Crocodile Farm", photo: photo("crocodile-farm", "The Palawan Wildlife Rescue and Conservation Center sign") },
      { name: "Immaculate Conception Cathedral", photo: photo("immaculate-conception-cathedral", "The white facade and twin towers of the Immaculate Conception Cathedral") },
      { name: "Baywalk", photo: photo("baywalk", "The I Love Puerto Princesa sign and palm trees at the Baywalk") },
      { name: "Palawan Museum", photo: photo("palawan-museum", "The front of the Palawan Museum") },
      { name: "Ugong Rock Adventures", photo: photo("ugong-rock", "A tall limestone cliff with trees growing on it") },
      { name: "Sabang Beach", photo: photo("sabang-beach", "Palm trees and huts on Sabang Beach") },
    ],
  }),
  tour({
    slug: "el-nido",
    name: "El Nido, Palawan",
    description: "Limestone cliffs, clear water and island beaches.",
    photo: photo("el-nido", "A beach below green limestone cliffs in El Nido"),
  }),
  tour({
    slug: "san-vicente-port-barton",
    name: "San Vicente, Port Barton",
    description: "Quiet, palm-lined beaches on Palawan's west coast.",
    photo: photo("san-vicente", "A boat beside a palm-lined beach in San Vicente"),
  }),
  tour({
    slug: "balabac",
    name: "Balabac, Palawan",
    description: "White sandbars and islands at Palawan's southern tip.",
    photo: photo("balabac", "A white sand island surrounded by reef in Balabac, from above"),
  }),
];
