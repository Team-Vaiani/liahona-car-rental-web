/** Opens the contact form with a request for this tour already started. */
export const askHref = (slug: string) => `/contact?tour=${encodeURIComponent(slug)}`;

/** The list of tours on the Tours page, and one tour in it, for links within the page. */
export const TOUR_LIST_ID = "tour-list";
export const tourAnchor = (slug: string) => `tour-${slug}`;
