"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { ApiError } from "@/api/client";
import type { RoleRow } from "@/api/roles";
import { Alert, Button, Checkbox, ErrorState, FormField, Input, Modal, Select, Skeleton } from "@/components/ui";
import type { User } from "@/types";
import { content } from "@/content";
import { useAuth } from "@/features/auth/hooks/use-auth";
import { useRoles } from "../hooks/use-roles";
import { useUserMutations, userErrorMessage } from "../hooks/use-staff";
import { userFormSchema, type UserFormValues } from "../schemas";

const t = content.admin.users.form;

interface UserFormModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Pass a user to edit; leave out to add a new one. */
  user?: User;
}

export function UserFormModal({ open, onOpenChange, user }: UserFormModalProps) {
  const roles = useRoles();
  return (
    <Modal open={open} onOpenChange={onOpenChange} title={user ? t.editTitle : t.addTitle} size="md">
      {/* Mounted only while the dialog is open, so it always starts from fresh values. */}
      {roles.data ? (
        <UserForm user={user} roles={roles.data} onClose={() => onOpenChange(false)} />
      ) : roles.isError ? (
        <ErrorState onRetry={() => roles.refetch()} />
      ) : (
        <Skeleton className="h-64" />
      )}
    </Modal>
  );
}

function UserForm({ user, roles, onClose }: { user?: User; roles: RoleRow[]; onClose: () => void }) {
  const { session, can, outranks } = useAuth();
  const { create, update } = useUserMutations();
  const mutation = user ? update : create;

  const form = useForm<UserFormValues>({
    resolver: zodResolver(userFormSchema),
    defaultValues: {
      name: user?.name ?? "",
      email: user?.email ?? "",
      roleId: user?.roleId ?? "",
      active: user?.active ?? true,
    },
  });
  const { register, setError, formState } = form;
  const { errors } = formState;
  const editingSelf = user !== undefined && user.id === session?.userId;
  const ownerRole = roles.find((role) => role.isOwner);
  // The Owner role is given and taken away in Supabase only, and an Owner stays active.
  const editingOwner = ownerRole !== undefined && user?.roleId === ownerRole.id;

  const onSubmit = form.handleSubmit(({ roleId, ...rest }) => {
    const values = { ...rest, roleId: editingOwner ? ownerRole.id : roleId || null };
    const options = {
      onSuccess: onClose,
      onError: (error: Error) => {
        if (error instanceof ApiError && error.code === "duplicate_email") {
          setError("email", { message: content.admin.users.errors.duplicate_email });
        }
      },
    };
    if (user) update.mutate({ id: user.id, input: values }, options);
    else create.mutate(values, options);
  });

  const emailProblem = mutation.error instanceof ApiError && mutation.error.code === "duplicate_email";

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
      {mutation.isError && !emailProblem && <Alert variant="danger">{userErrorMessage(mutation.error)}</Alert>}

      <FormField label={t.name} required error={errors.name?.message}>
        <Input {...register("name")} autoComplete="off" />
      </FormField>
      <FormField label={t.email} required error={errors.email?.message}>
        <Input {...register("email")} type="email" autoComplete="off" />
      </FormField>
      <FormField label={t.role} hint={editingOwner ? t.ownerRole : undefined}>
        <Select {...register("roleId")} disabled={editingOwner}>
          <option value="">{t.noRole}</option>
          {roles
            // Only roles ranked below yours (the Owner gives any role but the Owner role itself).
            .filter((role) =>
              role.isOwner ? editingOwner : session?.isOwner === true || outranks(role.position) || role.id === user?.roleId,
            )
            .map((role) => (
              <option key={role.id} value={role.id}>
                {role.name}
              </option>
            ))}
        </Select>
      </FormField>
      {/* Turning an account off needs "Remove users"; without it the account keeps its state. */}
      {can("remove_users") && (
        <Checkbox {...register("active")} label={t.active} disabled={editingSelf || editingOwner} />
      )}
      {!user && <p className="text-sm text-muted">{t.passwordNote}</p>}

      <div className="flex flex-wrap justify-end gap-2 pt-2">
        <Button variant="outline" onClick={onClose} disabled={mutation.isPending}>
          {content.admin.common.cancel}
        </Button>
        <Button type="submit" loading={mutation.isPending}>
          {mutation.isPending ? content.admin.common.saving : content.admin.common.save}
        </Button>
      </div>
    </form>
  );
}
