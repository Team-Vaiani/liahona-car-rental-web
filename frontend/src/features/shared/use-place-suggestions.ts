"use client";

import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { fetchPlaceSuggestions, MAPS_API_KEY, type PlaceSuggestion } from "@/lib/maps";

/** Ask for suggestions only after a short pause in typing, and once there is enough to go on. */
const DELAY_MS = 250;
const MIN_LENGTH = 3;

/**
 * Place suggestions for what is typed in a location field. Empty without an API key, for a
 * pasted link, or if the search service cannot be reached: the field then simply works as a text box.
 * Call `picked` after a suggestion is chosen, so its text is not looked up again.
 */
export function usePlaceSuggestions(text: string): { suggestions: PlaceSuggestion[]; picked: (text: string) => void } {
  const [query, setQuery] = useState("");
  const [lastPicked, setLastPicked] = useState<string | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => setQuery(text.trim()), DELAY_MS);
    return () => clearTimeout(timer);
  }, [text]);

  const enabled =
    MAPS_API_KEY !== "" &&
    query.length >= MIN_LENGTH &&
    // A pasted Google Maps link (or any link) is already exact.
    !/^https?:\/\//i.test(query) &&
    query !== lastPicked;

  const result = useQuery({
    queryKey: ["place-suggestions", query],
    queryFn: ({ signal }) => fetchPlaceSuggestions(query, signal),
    enabled,
    staleTime: 5 * 60_000,
    retry: false,
  });

  return {
    suggestions: enabled && text.trim() === query ? (result.data ?? []) : [],
    picked: (pickedText: string) => setLastPicked(pickedText.trim()),
  };
}
