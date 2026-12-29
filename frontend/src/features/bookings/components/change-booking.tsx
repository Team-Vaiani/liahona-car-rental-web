"use client";

import { useState } from "react";
import {
  Alert,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  DatePicker,
  FormField,
  Input,
  Modal,
  Select,
  Textarea,
  TimeSelect,
} from "@/components/ui";
import { content } from "@/content";
import { useVehicleList } from "@/features/vehicles/hooks/use-vehicles";
import { formatCurrency } from "@/lib/currency";
import { formatDateLong, formatDateTime, formatTime12h, todayISO, toTimestamp } from "@/lib/dates";
import { offersDriver } from "@/lib/pricing";
import { countRentalDays, isLongTerm } from "@/lib/rental";
import type { Booking } from "@/types";
import { useBookingMutations } from "../hooks/use-booking-mutations";
import { useBookingChanges } from "../hooks/use-bookings";

const t = content.admin.bookings.detail.change;

/**
 * Rental Terms 4.4 and 7.2: staff record a change they approved. A confirmed booking can change its dates,
 * times and vehicle; a rental under way only its return. Mounted only while open, so it starts afresh.
 */
export function ChangeBooking({ booking, onClose }: { booking: Booking; onClose: () => void }) {
  const active = booking.status === "active";
  const [vehicleId, setVehicleId] = useState(booking.vehicleId ?? "");
  const [pickupDate, setPickupDate] = useState(booking.pickupDate);
  const [pickupTime, setPickupTime] = useState(booking.pickupTime);
  const [returnDate, setReturnDate] = useState(booking.returnDate ?? "");
  const [returnTime, setReturnTime] = useState(booking.returnTime ?? "");
  const [chargeText, setChargeText] = useState("0");
  const [note, setNote] = useState("");
  const [showErrors, setShowErrors] = useState(false);
  const vehicles = useVehicleList();
  const { change } = useBookingMutations();

  const period = { pickupDate, pickupTime, returnDate, returnTime };
  const sameVehicle = vehicleId === booking.vehicleId;
  const unchanged =
    sameVehicle &&
    pickupDate === booking.pickupDate &&
    pickupTime === booking.pickupTime &&
    returnDate === booking.returnDate &&
    returnTime === booking.returnTime;
  const validPeriod = toTimestamp(returnDate, returnTime) > toTimestamp(pickupDate, pickupTime);
  const chargeValid = /^\d{1,7}$/.test(chargeText.trim());

  // The booked vehicle keeps its booked rate; another one is at its rate today.
  const vehicle = vehicles.data?.find((v) => v.id === vehicleId);
  const rate = sameVehicle ? booking.dailyRate : vehicle?.pricePerDay;
  const paidFor = booking.vehicleTotal + booking.driverTotal + booking.extraCharges;
  const difference =
    !unchanged && validPeriod && rate !== undefined ? (rate + booking.driverRate) * countRentalDays(period) - paidFor : null;

  const choices = (vehicles.data ?? []).filter(
    (v) => v.id === booking.vehicleId || (v.status === "available" && (!booking.withDriver || offersDriver(v.category))),
  );

  function save() {
    if (unchanged || !validPeriod || !chargeValid) {
      setShowErrors(true);
      return;
    }
    change.mutate(
      { id: booking.id, vehicleId, ...period, charge: Number(chargeText), note: note.trim() },
      { onSuccess: onClose },
    );
  }

  return (
    <Modal
      open
      onOpenChange={(open) => !open && onClose()}
      title={t.title(booking.reference)}
      description={t.description}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            {content.admin.common.cancel}
          </Button>
          <Button loading={change.isPending} onClick={save}>
            {t.save}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {!active && (
          <>
            <FormField label={t.vehicle}>
              <Select value={vehicleId} onChange={(e) => setVehicleId(e.target.value)}>
                {choices.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name}
                  </option>
                ))}
              </Select>
            </FormField>
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField label={t.pickupDate}>
                <DatePicker value={pickupDate} onChange={setPickupDate} min={todayISO()} />
              </FormField>
              <FormField label={t.pickupTime}>
                <TimeSelect value={pickupTime} onChange={setPickupTime} />
              </FormField>
            </div>
          </>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField label={t.returnDate} error={validPeriod ? undefined : content.validation.returnBeforePickup}>
            <DatePicker value={returnDate} onChange={setReturnDate} min={pickupDate} />
          </FormField>
          <FormField label={t.returnTime}>
            <TimeSelect value={returnTime} onChange={setReturnTime} />
          </FormField>
        </div>
        {validPeriod && isLongTerm(period) && <Alert variant="warning" title={t.longTerm} />}
        {difference !== null && (
          <p role="status" className="rounded-md bg-surface-muted p-3 text-sm">
            {difference > 0 ? t.suggestion(formatCurrency(difference)) : t.cheaper}
          </p>
        )}
        <FormField label={t.charge} hint={t.chargeHint} error={showErrors && !chargeValid ? t.chargeInvalid : undefined}>
          <Input inputMode="numeric" value={chargeText} onChange={(e) => setChargeText(e.target.value)} />
        </FormField>
        <FormField label={t.note}>
          <Textarea value={note} onChange={(e) => setNote(e.target.value)} />
        </FormField>
        {showErrors && unchanged && <Alert variant="warning" title={t.unchanged} />}
        {change.isError && <Alert variant="danger" title={change.error.message} />}
      </div>
    </Modal>
  );
}

const when = (iso: string) => `${formatDateLong(iso.slice(0, 10))}, ${formatTime12h(iso.slice(11, 16))}`;

/** The approved changes so far, with any charge still to be paid. Nothing when there are none. */
export function BookingChanges({ bookingId, canManage }: { bookingId: string; canManage: boolean }) {
  const { data: changes = [] } = useBookingChanges(bookingId);
  const { receiveCharge } = useBookingMutations();
  if (changes.length === 0) return null;
  return (
    <Card as="section" aria-labelledby="changes-heading">
      <CardHeader>
        <CardTitle as="h2" id="changes-heading" className="text-xl">
          {t.historyTitle}
        </CardTitle>
      </CardHeader>
      <CardContent>
        <ul className="flex flex-col gap-4">
          {changes.map((item) => (
            <li key={item.id} className="flex flex-col gap-1">
              <p className="text-sm text-muted">{formatDateTime(item.createdAt)}</p>
              <p className="font-medium">{t.period(when(item.newPickup), when(item.newReturn))}</p>
              {item.vehicleChanged && <p>{t.newVehicle}</p>}
              <p className="text-sm">
                {item.charge > 0
                  ? `${t.chargeLine(formatCurrency(item.charge))} (${t.status[item.chargeStatus]})`
                  : t.status.none}
              </p>
              {item.note && <p className="text-sm whitespace-pre-wrap text-muted">{item.note}</p>}
              {canManage && item.chargeStatus === "due" && (
                <Button
                  variant="outline"
                  size="sm"
                  className="self-start"
                  loading={receiveCharge.isPending && receiveCharge.variables === item.id}
                  onClick={() => receiveCharge.mutate(item.id)}
                >
                  {t.markReceived}
                </Button>
              )}
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
