import { fallbackVehicles } from "../../src/content/vehicles";
import type { Vehicle } from "@/types";

/**
 * The cars on the website after the migrations: one entry per car (20261111120000_vehicles_per_car.sql adds a row
 * per car from its type's row and sets the old type rows to Inactive), plus the two motorcycle rows. Their names,
 * types, rates, seats and home page picks are the same as the site's built-in catalog, so the tests use that.
 * The database's photos differ from the built-in ones for the motorcycles, which the tests don't check.
 */
export const seedVehicles: Vehicle[] = fallbackVehicles;
