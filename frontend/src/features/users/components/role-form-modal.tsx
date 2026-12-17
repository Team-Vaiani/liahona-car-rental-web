"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Controller, useForm } from "react-hook-form";
import { ApiError } from "@/api/client";
import type { RoleRow } from "@/api/roles";
import { Alert, Badge, Button, Checkbox, FieldGroup, FormField, Input, Modal, Textarea } from "@/components/ui";
import { content } from "@/content";
import { useAuth } from "@/features/auth/hooks/use-auth";
import {
  DANGEROUS_PERMISSIONS,
  PERMISSION_GROUPS,
  PERMISSION_NEEDS,
  STAFF_PERMISSIONS,
  type StaffPermission,
} from "@/lib/constants";
import { cn } from "@/lib/cn";
import { effectivePermissions } from "@/lib/permissions";
import { roleErrorMessage, useRoleMutations } from "../hooks/use-roles";
import { roleFormSchema, type RoleFormValues } from "../schemas";

const t = content.admin.roles.form;

interface RoleFormModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Pass a role to edit; leave out to add a new one. Never the Owner role (changed in Supabase only). */
  role?: RoleRow;
}

export function RoleFormModal({ open, onOpenChange, role }: RoleFormModalProps) {
  return (
    <Modal open={open} onOpenChange={onOpenChange} title={role ? t.editTitle : t.addTitle} size="lg">
      {/* Mounted only while the dialog is open, so it always starts from fresh values. */}
      <RoleForm role={role} onClose={() => onOpenChange(false)} />
    </Modal>
  );
}

/**
 * Ticks a permission and what it needs, or unticks it and what needs it, leaving alone the ones the
 * signed-in person may not change.
 */
function toggle(
  current: readonly StaffPermission[],
  permission: StaffPermission,
  on: boolean,
  mine: readonly StaffPermission[],
): StaffPermission[] {
  const next = new Set(current);
  if (on) {
    next.add(permission);
    for (const needed of PERMISSION_NEEDS[permission] ?? []) if (mine.includes(needed)) next.add(needed);
  } else {
    next.delete(permission);
    for (const [other, needs] of Object.entries(PERMISSION_NEEDS) as [StaffPermission, StaffPermission[]][]) {
      if (needs.includes(permission) && mine.includes(other)) next.delete(other);
    }
  }
  return STAFF_PERMISSIONS.filter((p) => next.has(p));
}

function RoleForm({ role, onClose }: { role?: RoleRow; onClose: () => void }) {
  const { session } = useAuth();
  // People can only give or take away permissions they have themselves (the database checks this too).
  const mine = effectivePermissions(session);
  const { create, update } = useRoleMutations();
  const mutation = role ? update : create;

  const form = useForm<RoleFormValues>({
    resolver: zodResolver(roleFormSchema),
    defaultValues: {
      name: role?.name ?? "",
      description: role?.description ?? "",
      permissions: role?.permissions ?? [],
    },
  });
  const { register, control, setError, formState } = form;
  const { errors } = formState;

  const onSubmit = form.handleSubmit((values) => {
    const options = {
      onSuccess: onClose,
      onError: (error: Error) => {
        if (error instanceof ApiError && error.code === "duplicate_name") {
          setError("name", { message: content.admin.roles.errors.duplicate_name });
        }
      },
    };
    if (role) update.mutate({ id: role.id, input: values }, options);
    else create.mutate(values, options);
  });

  const nameProblem = mutation.error instanceof ApiError && mutation.error.code === "duplicate_name";
  const someNotMine = STAFF_PERMISSIONS.some((permission) => !mine.includes(permission));

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
      {mutation.isError && !nameProblem && <Alert variant="danger">{roleErrorMessage(mutation.error)}</Alert>}

      <FormField label={t.name} required error={errors.name?.message}>
        <Input {...register("name")} autoComplete="off" />
      </FormField>
      <FormField label={t.description} error={errors.description?.message}>
        <Textarea {...register("description")} rows={2} />
      </FormField>

      <Controller
        control={control}
        name="permissions"
        render={({ field }) => (
          <FieldGroup label={t.permissions} hint={someNotMine ? `${t.permissionsHint} ${t.notYours}` : t.permissionsHint}>
            {field.value.includes("administrator") && <Alert variant="warning">{t.administratorOn}</Alert>}
            <div className="grid gap-3 sm:grid-cols-2">
              {PERMISSION_GROUPS.map((group) => (
                <fieldset
                  key={group.id}
                  className={cn(
                    "flex min-w-0 flex-col gap-3 rounded-lg border border-border p-4",
                    group.id === "general" && "sm:col-span-2",
                  )}
                >
                  <legend className="px-1 text-sm font-semibold text-foreground">
                    {content.admin.permissionGroups[group.id]}
                  </legend>
                  {group.permissions.map((permission: StaffPermission) => (
                    <Checkbox
                      key={permission}
                      label={
                        <span className="inline-flex flex-wrap items-center gap-2">
                          {content.admin.permissions[permission].label}
                          {DANGEROUS_PERMISSIONS.includes(permission) && <Badge variant="warning">{t.powerful}</Badge>}
                        </span>
                      }
                      description={content.admin.permissions[permission].description}
                      checked={field.value.includes(permission)}
                      disabled={!mine.includes(permission)}
                      onChange={(e) => field.onChange(toggle(field.value, permission, e.target.checked, mine))}
                    />
                  ))}
                </fieldset>
              ))}
            </div>
          </FieldGroup>
        )}
      />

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
