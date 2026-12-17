"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { loadSiteContent, removeSitePhotos, saveSiteContent, uploadedPaths } from "@/api/site-content";
import { ApiError } from "@/api/client";
import { useToast } from "@/components/ui";
import { content } from "@/content";
import { siteContentKeys } from "@/features/shared/query-keys";
import type { SiteContent, SiteContentKey } from "@/lib/site-content";

const t = content.admin.website;

/** The website's content as saved (over the built-in text), for the Website editor. */
export function useSiteContent() {
  return useQuery({ queryKey: siteContentKeys.all, queryFn: loadSiteContent });
}

/** One part of the website, as saved before and as it is now. */
type SavePart = { [K in SiteContentKey]: { key: K; value: SiteContent[K]; before: SiteContent[K] } }[SiteContentKey];

/**
 * Saves one part of the website. Photos the save replaced or removed are deleted from Storage afterwards.
 */
export function useSaveSiteContent() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  return useMutation({
    mutationFn: async ({ key, value, before }: SavePart) => {
      await saveSiteContent(key, value as never);
      const kept = new Set(uploadedPaths(value));
      await removeSitePhotos(uploadedPaths(before).filter((path) => !kept.has(path)));
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: siteContentKeys.all });
      toast({ title: t.saved, variant: "success" });
    },
    onError: (error) => {
      toast({
        title: error instanceof ApiError && error.code === "forbidden" ? t.forbidden : error instanceof ApiError && error.code === "unknown" ? error.message : t.saveError,
        variant: "danger",
      });
    },
  });
}
