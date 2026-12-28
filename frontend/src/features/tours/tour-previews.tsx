import { pictureUrl } from "@/api/site-content";
import { content } from "@/content";
import type { Tour } from "@/types";
import { PhotoFlow, type FlowPhoto } from "./photo-flow";

/** The most photos the home page moves through. */
const MAX_PHOTOS = 12;

/** Every tour photo, taking turns between the tours, so each tour shows early on: a tour's card photo, or its places' photos. */
function tourPhotos(tours: Tour[]): FlowPhoto[] {
  const perTour = tours.map((tour): FlowPhoto[] => {
    const stops = tour.stops.flatMap(({ name, photo }) =>
      photo ? [{ title: name, detail: tour.name, src: pictureUrl(photo.file), alt: photo.alt || name }] : [],
    );
    if (stops.length > 0) return stops;
    return tour.photo ? [{ title: tour.name, src: pictureUrl(tour.photo.file), alt: tour.photo.alt || tour.name }] : [];
  });
  const longest = Math.max(0, ...perTour.map((photos) => photos.length));
  return Array.from({ length: longest }, (_, i) => perTour.flatMap((photos) => photos[i] ?? []))
    .flat()
    .slice(0, MAX_PHOTOS);
}

/** The home page's moving tour photos. The one in front opens the Tours page. */
export function TourPreviews({ tours, className }: { tours: Tour[]; className?: string }) {
  return <PhotoFlow label={content.tours.carousel.label} photos={tourPhotos(tours)} href="/tours" sizes="(min-width: 64rem) 35vw, 70vw" className={className} />;
}
