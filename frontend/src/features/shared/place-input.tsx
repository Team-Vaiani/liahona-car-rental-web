"use client";

import { forwardRef, useRef, useState, type ChangeEvent } from "react";
import { Combobox, Input, type InputProps } from "@/components/ui";
import { content } from "@/content";
import { pointFromText, pointToText, type GeoPoint } from "@/lib/delivery";
import { describeMapSpot, MAPS_API_KEY } from "@/lib/maps";
import { LocationMap } from "./location-map";
import { usePlaceSuggestions } from "./use-place-suggestions";

const t = content.places;

export interface PlaceInputProps extends InputProps {
  /** Names the map for screen readers (e.g. content.places.pickupMap). */
  mapLabel: string;
  /** The place's pin when the field opens ("lat,lng"), e.g. from the home page search. */
  initialPoint?: string;
  /** The pin changed: "lat,lng" from the map or a suggestion, or undefined once the visitor types. */
  onPointChange?: (point: string | undefined) => void;
}

/**
 * A pick-up or return location field. Visitors can type anything (an address, or paste a Google Maps
 * link). With a maps API key (lib/maps.ts) it also shows a map above the field and suggests places as they
 * type: picking a suggestion fills the field and moves the map's pin there, and tapping the map (or
 * dragging the pin) fills the field with that spot's address. Works with React Hook Form's `register`
 * like a plain Input.
 */
export const PlaceInput = forwardRef<HTMLInputElement, PlaceInputProps>(function PlaceInput(
  { mapLabel, initialPoint, onPointChange, ...props },
  ref,
) {
  if (!MAPS_API_KEY) return <Input ref={ref} {...props} />;
  return <PlaceField ref={ref} mapLabel={mapLabel} initialPoint={initialPoint} onPointChange={onPointChange} {...props} />;
});

const PlaceField = forwardRef<HTMLInputElement, PlaceInputProps>(function PlaceField(
  { mapLabel, initialPoint, onPointChange, onChange, ...props },
  ref,
) {
  const input = useRef<HTMLInputElement | null>(null);
  const [text, setText] = useState("");
  const [pin, setPinState] = useState<GeoPoint | null>(() => pointFromText(initialPoint));

  /** Moves the pin and tells the form, which works out the delivery fee from it. */
  function setPin(position: GeoPoint | null) {
    setPinState(position);
    onPointChange?.(position ? pointToText(position) : undefined);
  }
  const [locating, setLocating] = useState(false);
  // Only the latest map tap or suggestion may fill the field (lookups can finish out of order).
  const lastPick = useRef(0);
  const { suggestions, picked } = usePlaceSuggestions(text);

  /** Puts a place's text in the field and tells the form, as if it had been typed. */
  function fill(value: string) {
    const node = input.current;
    if (!node) return;
    picked(value);
    node.value = value;
    setText(value);
    onChange?.({ target: node, currentTarget: node, type: "change" } as ChangeEvent<HTMLInputElement>);
  }

  return (
    <>
      <LocationMap
        label={mapLabel}
        pin={pin}
        locating={locating}
        onPick={(position) => {
          const pick = ++lastPick.current;
          setPin(position);
          setLocating(true);
          describeMapSpot(position)
            .then((description) => {
              if (pick === lastPick.current) fill(description);
            })
            .finally(() => {
              if (pick === lastPick.current) setLocating(false);
            });
        }}
      />
      <Combobox
        ref={(node) => {
          input.current = node;
          if (typeof ref === "function") ref(node);
          else if (ref) ref.current = node;
        }}
        {...props}
        options={suggestions.map((place) => ({ id: place.id, label: place.main, detail: place.secondary }))}
        listLabel={t.listLabel}
        countLabel={t.count}
        footer={t.poweredBy}
        onChange={(event) => {
          // Typing replaces a pending map lookup, and the pin no longer matches the text.
          lastPick.current++;
          setLocating(false);
          if (pin) setPin(null);
          setText(event.target.value);
          onChange?.(event);
        }}
        onOptionSelect={(option) => {
          const place = suggestions.find((suggestion) => suggestion.id === option.id);
          if (!place) return;
          lastPick.current++;
          setLocating(false);
          fill(place.text);
          setPin(place.position);
        }}
      />
    </>
  );
});
