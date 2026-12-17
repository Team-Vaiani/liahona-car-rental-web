"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { listSentEmails, type SentEmail } from "@/api/sent-emails";
import {
  Badge,
  EmptyState,
  ErrorState,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  type BadgeVariant,
} from "@/components/ui";
import { content } from "@/content";
import { formatDateTime } from "@/lib/dates";

const t = content.admin.emails.log;

const STATUS_BADGE: Record<SentEmail["status"], BadgeVariant> = {
  sent: "success",
  waiting: "neutral",
  failed: "danger",
  skipped: "warning",
};

/** Admin > Emails: what the website has sent, and what is waiting or failed. */
export function SentEmails() {
  const emails = useQuery({ queryKey: ["sent-emails"], queryFn: () => listSentEmails(), refetchInterval: 30_000 });

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <h2 className="text-xl">{t.title}</h2>
        <p className="max-w-prose text-muted">{t.description}</p>
      </div>
      {emails.isError ? (
        <ErrorState onRetry={() => emails.refetch()} />
      ) : emails.isPending ? (
        <div className="flex flex-col gap-2" aria-hidden="true">
          <Skeleton className="h-12" />
          <Skeleton className="h-12" />
        </div>
      ) : emails.data.length === 0 ? (
        <EmptyState title={t.empty} />
      ) : (
        <Table label={t.title} variant="striped">
          <TableHeader>
            <TableRow>
              <TableHead>{t.columns.when}</TableHead>
              <TableHead>{t.columns.email}</TableHead>
              <TableHead>{t.columns.about}</TableHead>
              <TableHead>{t.columns.status}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {emails.data.map((email) => (
              <TableRow key={email.id}>
                <TableCell className="whitespace-nowrap">{formatDateTime(email.createdAt)}</TableCell>
                <TableCell>{t.events[email.event] ?? email.event}</TableCell>
                <TableCell>
                  {email.href ? (
                    <Link href={email.href} className="text-link underline underline-offset-4">
                      {email.about}
                    </Link>
                  ) : (
                    email.about
                  )}
                </TableCell>
                <TableCell>
                  <Badge variant={STATUS_BADGE[email.status]} title={email.error ?? undefined}>
                    {email.status === "failed" ? t.status.failed(email.attempts) : t.status[email.status]}
                  </Badge>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </div>
  );
}
