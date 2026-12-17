"use client";

import { useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import type { DeliveryZone } from "@/api/delivery";
import { z } from "zod";
import { MAX_DELIVERY_FEE } from "@/api/delivery";
import {
  Alert,
  Button,
  Card,
  ErrorState,
  FormField,
  Input,
  Modal,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui";
import { content } from "@/content";
import { formatCurrency } from "@/lib/currency";
import { useDeliveryZones, useUpdateDeliveryFees } from "../hooks/use-delivery-fees";

const t = content.admin.website.delivery;

const fee = z
  .string()
  .trim()
  .regex(/^\d+$/, t.invalid)
  .refine((text) => Number(text) <= MAX_DELIVERY_FEE, t.invalid);

/** An area's delivery and collection fees, typed as text and converted to numbers when saved. */
const deliveryFeesSchema = z.object({ deliveryFee: fee, collectionFee: fee });

type DeliveryFeesValues = z.infer<typeof deliveryFeesSchema>;

/** Website editor → Delivery fees: the delivery and collection fees, by area (Puerto Princesa City, the airport). */
export function DeliveryFeesEditor() {
  const zones = useDeliveryZones();
  const [changing, setChanging] = useState<DeliveryZone | null>(null);

  return (
    // Not a <section>: the table's own region already carries the same name.
    <Card className="max-w-5xl gap-5 p-5 md:p-6">
      <div className="flex flex-col gap-1">
        <h2 className="text-xl">{t.title}</h2>
        <p className="max-w-narrow text-muted">{t.description}</p>
      </div>

      {zones.isError ? (
        <ErrorState onRetry={() => zones.refetch()} />
      ) : zones.isPending ? (
        <div className="flex flex-col gap-2" aria-hidden="true">
          <Skeleton className="h-12" />
          <Skeleton className="h-12" />
        </div>
      ) : (
        <Table label={t.title} variant="striped">
          <TableHeader>
            <TableRow>
              <TableHead>{t.columns.area}</TableHead>
              <TableHead>{t.columns.delivery}</TableHead>
              <TableHead>{t.columns.collection}</TableHead>
              <TableHead>{t.columns.actions}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {zones.data.map((zone) => (
              <TableRow key={zone.id}>
                <TableCell className="font-medium">{zone.name}</TableCell>
                <TableCell className="whitespace-nowrap">{formatCurrency(zone.deliveryFee)}</TableCell>
                <TableCell className="whitespace-nowrap">{formatCurrency(zone.collectionFee)}</TableCell>
                <TableCell>
                  <Button variant="outline" size="sm" onClick={() => setChanging(zone)}>
                    {t.change}
                    <span className="sr-only"> {zone.name}</span>
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
      <p className="text-sm text-muted">{t.outsideNote}</p>

      <Modal
        open={changing !== null}
        onOpenChange={(open) => !open && setChanging(null)}
        title={changing ? t.modalTitle(changing.name) : ""}
        size="sm"
      >
        {changing && <FeesForm zone={changing} onClose={() => setChanging(null)} />}
      </Modal>
    </Card>
  );
}

function FeesForm({ zone, onClose }: { zone: DeliveryZone; onClose: () => void }) {
  const update = useUpdateDeliveryFees();
  const form = useForm<DeliveryFeesValues>({
    resolver: zodResolver(deliveryFeesSchema),
    defaultValues: { deliveryFee: String(zone.deliveryFee), collectionFee: String(zone.collectionFee) },
  });
  const { register, formState } = form;

  const onSubmit = form.handleSubmit(({ deliveryFee, collectionFee }) =>
    update.mutate(
      { id: zone.id, deliveryFee: Number(deliveryFee), collectionFee: Number(collectionFee) },
      { onSuccess: onClose },
    ),
  );

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
      {update.isError && <Alert variant="danger">{content.admin.common.saveError}</Alert>}
      <FormField label={t.deliveryLabel} required hint={t.feeHint} error={formState.errors.deliveryFee?.message}>
        <Input {...register("deliveryFee")} inputMode="numeric" autoComplete="off" />
      </FormField>
      <FormField label={t.collectionLabel} required hint={t.feeHint} error={formState.errors.collectionFee?.message}>
        <Input {...register("collectionFee")} inputMode="numeric" autoComplete="off" />
      </FormField>
      <Alert variant="info">{t.impact}</Alert>
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="outline" onClick={onClose} disabled={update.isPending}>
          {content.admin.common.cancel}
        </Button>
        <Button type="submit" loading={update.isPending}>
          {update.isPending ? content.admin.common.saving : content.admin.common.save}
        </Button>
      </div>
    </form>
  );
}
