import type { User } from "@/types";
import { timestampAt } from "./helpers";
import { CO_OWNER_ROLE, OWNER_ROLE } from "./roles";

/**
 * Demo staff. All use the demo password (see src/api/auth.ts). One is deactivated to show that state.
 * The first is the Owner; the others show what each role can open.
 */
export const seedUsers: User[] = [
  { id: "usr-01", name: "Ramon Villareal", email: "admin@carrental.example", active: true, roleId: OWNER_ROLE, createdAt: timestampAt(-200) },
  { id: "usr-02", name: "Liza Manalo", email: "liza.manalo@carrental.example", active: true, roleId: "rol-sales", createdAt: timestampAt(-150) },
  { id: "usr-03", name: "Enzo Carreon", email: "enzo.carreon@carrental.example", active: true, roleId: CO_OWNER_ROLE, createdAt: timestampAt(-120) },
  { id: "usr-04", name: "Beatriz Aquino", email: "accounting@carrental.example", active: true, roleId: "rol-accounting", createdAt: timestampAt(-100) },
  { id: "usr-05", name: "Dennis Ocampo", email: "operations@carrental.example", active: true, roleId: "rol-operations", createdAt: timestampAt(-90) },
  { id: "usr-06", name: "Marco Estrada", email: "marco.estrada@carrental.example", active: false, roleId: "rol-sales", createdAt: timestampAt(-180) },
];
