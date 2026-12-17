import type { Metadata } from "next";
import { content } from "@/content";
import { AllReviews } from "@/features/reviews/components/all-reviews";
import { buildMetadata } from "@/lib/seo";

export const metadata: Metadata = buildMetadata({ ...content.allReviews.meta, path: "/reviews" });

/** Every published review, linked from "View all reviews" on the home page. */
export default function ReviewsPage() {
  return <AllReviews />;
}
