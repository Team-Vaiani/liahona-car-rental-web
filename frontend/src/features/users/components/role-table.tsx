"use client";

import { useState } from "react";
import type { RoleRow } from "@/api/roles";
import {
  Badge,
  Button,
  ConfirmModal,
  EmptyState,
  ErrorState,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui";
import { content } from "@/content";
import { useAuth } from "@/features/auth/hooks/use-auth";
import { PERMISSION_GROUPS, STAFF_PERMISSIONS } from "@/lib/constants";
import { useRoleMutations, useRoles } from "../hooks/use-roles";
import { RoleFormModal } from "./role-form-modal";

const t = content.admin.roles;

/** What a role may do, in a few words: the pages it reaches and how many permissions it has. */
function permissionsSummary(role: RoleRow): string {
  if (role.isOwner || role.permissions.includes("administrator")) return t.allPermissions;
  if (role.permissions.length === 0) return t.noPermissions;
  const pages = PERMISSION_GROUPS.filter((group) =>
    group.permissions.some((permission) => role.permissions.includes(permission)),
  ).map((group) => content.admin.permissionGroups[group.id]);
  return `${pages.join(", ")} (${t.permissionCount(role.permissions.length, STAFF_PERMISSIONS.length)})`;
}

/**
 * The roles, by rank (Users screen). People with "Manage permissions" add roles, and edit, move and delete
 * the ones ranked below their own; everyone else sees the list.
 */
export function RoleTable() {
  const roles = useRoles();
  const { can, outranks } = useAuth();
  const { reorder, remove } = useRoleMutations();
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<RoleRow | null>(null);
  const [deleting, setDeleting] = useState<RoleRow | null>(null);

  const managesRoles = can("manage_permissions");
  /** May the signed-in person change this role? Only roles ranked below their own. */
  const canChange = (role: RoleRow | undefined) => role !== undefined && managesRoles && !role.isOwner && outranks(role.position);

  /** Swaps a role with the one above it (-1) or below it (+1). */
  function move(list: RoleRow[], index: number, step: -1 | 1) {
    const other = list[index + step];
    const role = list[index];
    if (!other || !role) return;
    reorder.mutate(step === -1 ? [role.id, other.id] : [other.id, role.id]);
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div className="flex flex-col gap-2">
          <h2>{t.title}</h2>
          <p className="max-w-narrow text-lg text-muted">{t.description}</p>
        </div>
        {managesRoles && <Button onClick={() => setAdding(true)}>{t.add}</Button>}
      </div>

      {roles.isError ? (
        <ErrorState onRetry={() => roles.refetch()} />
      ) : roles.isPending ? (
        <div className="flex flex-col gap-2" aria-hidden="true">
          {Array.from({ length: 3 }, (_, i) => (
            <Skeleton key={i} className="h-12" />
          ))}
        </div>
      ) : roles.data.length === 0 ? (
        <EmptyState title={t.title} />
      ) : (
        <>
          <Table label={t.title} variant="striped">
            <TableHeader>
              <TableRow>
                <TableHead>{t.columns.rank}</TableHead>
                <TableHead>{t.columns.name}</TableHead>
                <TableHead>{t.columns.permissions}</TableHead>
                <TableHead>{t.columns.users}</TableHead>
                <TableHead>{t.columns.actions}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {roles.data.map((role, index, list) => {
                const changeable = canChange(role);
                const isAdministrator = !role.isOwner && role.permissions.includes("administrator");
                return (
                  <TableRow key={role.id}>
                    <TableCell>
                      <div className="flex items-center gap-1 whitespace-nowrap">
                        <span className="w-6 font-mono">{index + 1}</span>
                        {changeable && (
                          <>
                            <Button
                              variant="ghost"
                              size="sm"
                              aria-label={t.moveUp(role.name)}
                              disabled={!canChange(list[index - 1]) || reorder.isPending}
                              onClick={() => move(list, index, -1)}
                            >
                              <span aria-hidden="true">↑</span>
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              aria-label={t.moveDown(role.name)}
                              disabled={!canChange(list[index + 1]) || reorder.isPending}
                              onClick={() => move(list, index, 1)}
                            >
                              <span aria-hidden="true">↓</span>
                            </Button>
                          </>
                        )}
                      </div>
                    </TableCell>
                    <TableCell className="min-w-48">
                      <div className="flex flex-col gap-1">
                        <span className="flex flex-wrap items-center gap-2 font-medium">
                          {role.name}
                          {role.isOwner && <Badge variant="info">{t.owner}</Badge>}
                          {isAdministrator && <Badge variant="warning">{t.administrator}</Badge>}
                        </span>
                        {(role.isOwner || role.description) && (
                          <span className="text-sm text-muted">{role.isOwner ? t.ownerNote : role.description}</span>
                        )}
                      </div>
                    </TableCell>
                    <TableCell className="min-w-56">{permissionsSummary(role)}</TableCell>
                    <TableCell>{role.userCount}</TableCell>
                    <TableCell>
                      {changeable && (
                        <div className="flex gap-1">
                          <Button variant="ghost" size="sm" onClick={() => setEditing(role)}>
                            {content.admin.common.edit}
                            <span className="sr-only"> {role.name}</span>
                          </Button>
                          <Button variant="ghost" size="sm" disabled={role.userCount > 0} onClick={() => setDeleting(role)}>
                            {content.admin.common.delete}
                            <span className="sr-only"> {role.name}</span>
                          </Button>
                        </div>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
          <p className="text-sm text-muted">
            {t.rankHint} {managesRoles && t.deleteHint} {t.applyNote}
          </p>
        </>
      )}

      <RoleFormModal open={adding} onOpenChange={setAdding} />
      <RoleFormModal open={editing !== null} onOpenChange={(open) => !open && setEditing(null)} role={editing ?? undefined} />
      <ConfirmModal
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title={deleting ? t.deleteTitle(deleting.name) : ""}
        description={t.deleteDescription}
        confirmLabel={content.admin.common.delete}
        cancelLabel={content.admin.common.cancel}
        loading={remove.isPending}
        onConfirm={() => deleting && remove.mutate(deleting.id, { onSettled: () => setDeleting(null) })}
      />
    </div>
  );
}
