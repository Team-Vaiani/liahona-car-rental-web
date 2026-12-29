"use client";

import { useState } from "react";
import type { BookingDetails } from "@/api/bookings";
import { ApiError } from "@/api/client";
import {
  Alert,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Checkbox,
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
import { useBookingMutations } from "../hooks/use-booking-mutations";
import { useBookingChanges } from "../hooks/use-bookings";

const t = content.admin.bookings.detail.change;

/**
 * Rental Terms 4.4 and 7.2: staff record a change they approved. A confirmed booking can change its dates,
 * times and vehicle; a rental under way only its return. Mounted only while open, so it starts afresh.
 */
export function ChangeBooking({ details, onClose }: { details: BookingDetails; onClose: () => void }) {
  const { booking, payment } = details;
  const active = booking.status === "active";
  const [vehicleId, setVehicleId] = useState(booking.vehicleId ?? "");
  const [pickupDate, setPickupDate] = useState(booking.pickupDate);
  const [pickupTime, setPickupTime] = useState(booking.pickupTime);
  const [returnDate, setReturnDate] = useState(booking.returnDate ?? "");
  const [returnTime, setReturnTime] = useState(booking.returnTime ?? "");
  const [chargeText, setChargeText] = useState("0");
  const [note, setNote] = useState("");
  const [keepRateChosen, setKeepRate] = useState(false);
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

  // The price follows the vehicle and the number of days (change_booking does the same).
  const charge = chargeValid ? Number(chargeText) : 0;
  const days = countRentalDays(period);
  const vehicle = vehicles.data?.find((v) => v.id === vehicleId);
  const ownRate = sameVehicle || !vehicle ? booking.dailyRate : vehicle.pricePerDay;
  const dearer = ownRate > booking.dailyRate;
  const keepRate = dearer && keepRateChosen;
  const rate = keepRate ? booking.dailyRate : ownRate;
  const newTotal =
    booking.total + (rate + booking.driverRate) * days - booking.vehicleTotal - booking.driverTotal + charge;
  const paid = payment?.status === "paid" ? payment.amount : (payment?.downPayment?.amount ?? 0);

  const choices = (vehicles.data ?? []).filter(
    (v) => v.id === booking.vehicleId || (v.status === "available" && (!booking.withDriver || offersDriver(v.category))),
  );

  function save() {
    if (unchanged || !validPeriod || !chargeValid) {
      setShowErrors(true);
      return;
    }
    change.mutate(
      { id: booking.id, vehicleId, ...period, charge: Number(chargeText), note: note.trim(), keepRate },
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
        {!unchanged && validPeriod && (
          <div role="status" className="flex flex-col gap-1 rounded-md bg-surface-muted p-3 text-sm">
            {days !== booking.days && <p>{t.days(booking.days, days)}</p>}
            {rate !== booking.dailyRate && <p>{t.rate(formatCurrency(rate), formatCurrency(booking.dailyRate))}</p>}
            <p className="font-medium">
              {newTotal === booking.total
                ? t.sameTotal(formatCurrency(newTotal))
                : t.newTotal(formatCurrency(newTotal), formatCurrency(booking.total))}
            </p>
            {paid > newTotal && <p>{t.toRefund(formatCurrency(paid - newTotal))}</p>}
          </div>
        )}
        {dearer && (
          <Checkbox
            label={t.keepRate(formatCurrency(booking.dailyRate))}
            checked={keepRateChosen}
            onChange={(e) => setKeepRate(e.target.checked)}
          />
        )}
        <FormField label={t.charge} hint={t.chargeHint} error={showErrors && !chargeValid ? t.chargeInvalid : undefined}>
          <Input inputMode="numeric" value={chargeText} onChange={(e) => setChargeText(e.target.value)} />
        </FormField>
        <FormField label={t.note}>
          <Textarea value={note} onChange={(e) => setNote(e.target.value)} />
        </FormField>
        {showErrors && unchanged && <Alert variant="warning" title={t.unchanged} />}
        {change.isError && (
          <Alert
            variant="danger"
            title={change.error instanceof ApiError && change.error.code !== "unknown" ? change.error.message : content.admin.common.saveError}
          />
        )}
      </div>
    </Modal>
  );
}

const when = (iso: string) => `${formatDateLong(iso.slice(0, 10))}, ${formatTime12h(iso.slice(11, 16))}`;

/** The approved changes so far, with what each did to the price. Nothing when there are none. */
export function BookingChanges({ bookingId }: { bookingId: string }) {
  const { data: changes = [] } = useBookingChanges(bookingId);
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
              {item.oldDays !== item.newDays && <p className="text-sm">{t.days(item.oldDays, item.newDays)}</p>}
              {item.priceChange !== 0 && (
                <p className="text-sm">
                  {t.priceLine(`${item.priceChange < 0 ? "−" : "+"}${formatCurrency(Math.abs(item.priceChange))}`)}
                </p>
              )}
              {item.charge > 0 && <p className="text-sm">{t.chargeLine(formatCurrency(item.charge))}</p>}
              {item.priceChange === 0 && item.charge === 0 && <p className="text-sm">{t.samePrice}</p>}
              {item.note && <p className="text-sm whitespace-pre-wrap text-muted">{item.note}</p>}
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
