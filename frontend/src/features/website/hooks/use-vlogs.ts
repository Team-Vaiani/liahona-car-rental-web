"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiError } from "@/api/client";
import { addVlog, deleteVlog, listAdminVlogs, saveVlog, setVlogPublished, syncVlog } from "@/api/vlog-editor";
import { useToast } from "@/components/ui";
import { content } from "@/content";
import { vlogKeys } from "@/features/shared/query-keys";
import type { VlogInput } from "@/lib/vlogs";

const t = content.admin.website.vlogs;

/**
 * Every vlog, shown or not. While any video is still being processed by Bunny, asks Bunny every 15 seconds
 * how it's doing (each check updates the vlog), so "Processing" turns into "Ready" without a reload.
 */
export function useAdminVlogs() {
  return useQuery({
    queryKey: vlogKeys.all,
    queryFn: async () => {
      const vlogs = await listAdminVlogs();
      const waiting = vlogs.filter((vlog) => vlog.status === "processing" || vlog.status === "uploading");
      if (waiting.length === 0) return vlogs;
      const states = await Promise.all(waiting.map((vlog) => syncVlog(vlog.id).catch(() => null)));
      const byId = new Map(waiting.map((vlog, i) => [vlog.id, states[i]]));
      return vlogs.map((vlog) => {
        const state = byId.get(vlog.id);
        return state ? { ...vlog, status: state.status, durationSeconds: state.durationSeconds } : vlog;
      });
    },
    refetchInterval: (query) =>
      query.state.data?.some((vlog) => vlog.status === "processing") ? 15_000 : false,
  });
}

export function useVlogMutations() {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const onSuccess = (title: string) => () => {
    queryClient.invalidateQueries({ queryKey: vlogKeys.all });
    toast({ title, variant: "success" });
  };
  const onError = (error: Error) => {
    queryClient.invalidateQueries({ queryKey: vlogKeys.all });
    toast({
      title:
        error instanceof ApiError && error.code === "forbidden"
          ? content.admin.website.forbidden
          : error instanceof ApiError && error.code === "not_configured"
            ? t.notConfigured
            : content.admin.common.saveError,
      variant: "danger",
    });
  };

  return {
    add: useMutation({
      mutationFn: ({ input, file, onProgress }: { input: VlogInput; file: File; onProgress: (percent: number) => void }) =>
        addVlog(input, file, onProgress),
      onSuccess: onSuccess(t.form.added),
      onError,
    }),
    save: useMutation({
      mutationFn: ({ id, input }: { id: string; input: VlogInput }) => saveVlog(id, input),
      onSuccess: onSuccess(t.form.saved),
      onError,
    }),
    setPublished: useMutation({
      mutationFn: ({ id, published }: { id: string; published: boolean }) => setVlogPublished(id, published),
      onSuccess: (vlog) => onSuccess(vlog.published ? t.shownToast : t.hiddenToast)(),
      onError,
    }),
    remove: useMutation({ mutationFn: (id: string) => deleteVlog(id), onSuccess: onSuccess(t.deleted), onError }),
  };
}
