/** Cache keys for admin data. Kept together so any screen can refresh what another screen changed. */
export const customerKeys = {
  all: ["customers"] as const,
  list: (params: unknown) => [...customerKeys.all, "list", params] as const,
  profile: (id: string) => [...customerKeys.all, "profile", id] as const,
};

export const leadKeys = {
  all: ["leads"] as const,
  list: (params: unknown) => [...leadKeys.all, "list", params] as const,
  detail: (id: string) => [...leadKeys.all, "detail", id] as const,
  board: () => [...leadKeys.all, "board"] as const,
};

export const bookingKeys = {
  all: ["bookings"] as const,
  list: (params: unknown) => [...bookingKeys.all, "list", params] as const,
  detail: (id: string) => [...bookingKeys.all, "detail", id] as const,
};

export const reviewKeys = {
  all: ["reviews"] as const,
  admin: () => [...reviewKeys.all, "admin"] as const,
  public: () => [...reviewKeys.all, "public"] as const,
};

export const taskKeys = {
  all: ["tasks"] as const,
  list: (params: unknown) => [...taskKeys.all, "list", params] as const,
  linked: (type: string, id: string) => [...taskKeys.all, "linked", type, id] as const,
  options: (type: string) => [...taskKeys.all, "options", type] as const,
};

export const rentalPhotoKeys = {
  all: ["rental-photos"] as const,
  admin: () => [...rentalPhotoKeys.all, "admin"] as const,
  public: () => [...rentalPhotoKeys.all, "public"] as const,
};

export const siteContentKeys = {
  all: ["site-content"] as const,
};

/** The vehicle types in Admin → Website editor → Vehicles (all of them, inactive ones too). */
export const adminVehicleKeys = {
  all: ["admin-vehicles"] as const,
};

/** Vehicle tags (Website editor → Vehicles → Tags), read by the editor and the car form. */
export const vehicleTagKeys = {
  all: ["vehicle-tags"] as const,
};

/** The tours in Admin → Website editor → Tours (hidden ones too). */
export const adminTourKeys = {
  all: ["admin-tours"] as const,
};
