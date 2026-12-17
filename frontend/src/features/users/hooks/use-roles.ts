"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiError } from "@/api/client";
import { createRole, deleteRole, listRoles, reorderRoles, updateRole, type RoleInput } from "@/api/roles";
import { useToast } from "@/components/ui";
import { content } from "@/content";
import { sessionKey } from "@/features/auth/hooks/use-auth";
import { userKeys } from "./use-users";

const t = content.admin.roles;

export const roleKeys = { all: ["roles"] as const };

/** Every role, with how many people have it (Users screen). */
export function useRoles() {
  return useQuery({ queryKey: roleKeys.all, queryFn: listRoles });
}

/** The message for a failed role change, in plain words. */
export function roleErrorMessage(error: unknown): string {
  const code = error instanceof ApiError ? error.code : "unknown";
  return code in t.errors ? t.errors[code as keyof typeof t.errors] : t.errors.unknown;
}

/** Add, edit, reorder and delete roles. */
export function useRoleMutations() {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: roleKeys.all });
    queryClient.invalidateQueries({ queryKey: userKeys.all });
    queryClient.invalidateQueries({ queryKey: sessionKey });
  };

  return {
    create: useMutation({
      mutationFn: (input: RoleInput) => createRole(input),
      onSuccess: () => {
        refresh();
        toast({ title: t.added, variant: "success" });
      },
    }),
    update: useMutation({
      mutationFn: ({ id, input }: { id: string; input: RoleInput }) => updateRole(id, input),
      onSuccess: () => {
        refresh();
        toast({ title: t.saved, variant: "success" });
      },
    }),
    reorder: useMutation({
      mutationFn: (roleIds: string[]) => reorderRoles(roleIds),
      onSuccess: () => {
        refresh();
        toast({ title: t.moved, variant: "success" });
      },
      onError: (error) => {
        refresh();
        toast({ title: roleErrorMessage(error), variant: "danger" });
      },
    }),
    remove: useMutation({
      mutationFn: (id: string) => deleteRole(id),
      onSuccess: () => {
        refresh();
        toast({ title: t.deleted, variant: "success" });
      },
      onError: (error) => toast({ title: roleErrorMessage(error), variant: "danger" }),
    }),
  };
}
