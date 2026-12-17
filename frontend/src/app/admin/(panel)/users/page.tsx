import type { Metadata } from "next";
import { content } from "@/content";
import { RoleTable } from "@/features/users/components/role-table";
import { UserTable } from "@/features/users/components/user-table";

export const metadata: Metadata = { title: content.admin.users.title };

/**
 * Staff accounts and the roles they can have, by rank. Opens for the Owner, administrators and roles with
 * any Users permission (src/lib/permissions.ts).
 */
export default function UsersPage() {
  return (
    <div className="flex flex-col gap-12">
      <UserTable />
      <RoleTable />
    </div>
  );
}
