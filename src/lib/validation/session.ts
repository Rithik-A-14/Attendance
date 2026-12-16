import { z } from "zod";
import { isAllowedVeltechEmail } from "./email";

const SELFIE_DATA_URL_RE =
  /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/;

function rejectBlankOrBoolean(value: unknown): unknown {
  if (value === null || value === undefined || typeof value === "boolean") {
    return undefined;
  }
  if (typeof value === "string" && value.trim().length === 0) {
    return undefined;
  }
  return value;
}

function finiteNumber(schema: z.ZodNumber) {
  return z.preprocess(rejectBlankOrBoolean, schema);
}

const latitudeSchema = finiteNumber(z.coerce.number().finite().min(-90).max(90));
const longitudeSchema = finiteNumber(z.coerce.number().finite().min(-180).max(180));

export const attendanceStatusSchema = z.enum(["present", "excused", "rejected"]);

export const createSessionSchema = z
  .object({
    course_id: z.string().uuid("Valid course ID is required"),
    lat: latitudeSchema.optional(),
    lng: longitudeSchema.optional(),
    radius_m: finiteNumber(z.coerce.number().finite().int().min(10).max(5000)).optional(),
    qr_interval_sec: finiteNumber(z.coerce.number().finite().int().min(3).max(600)).default(120),
  })
  .refine((data) => (data.lat === undefined) === (data.lng === undefined), {
    message: "Both lat and lng must be provided together",
    path: ["lat"],
  });

export const checkinPayloadSchema = z.object({
  token: z.string().trim().min(1, "QR token is required").max(2048),
  roll_no: z.string().trim().min(1, "Roll number is required").max(64),
  college_email: z
    .string()
    .trim()
    .toLowerCase()
    .email("Valid college email is required")
    .max(254)
    .refine(isAllowedVeltechEmail, "Only @veltech.edu.in email addresses are allowed"),
  phone: z
    .string()
    .trim()
    .min(7, "Valid phone number is required")
    .max(32)
    .refine(
      (value) => /^[+\d\s().-]+$/.test(value) && (value.match(/\d/g)?.length ?? 0) >= 7,
      "Valid phone number is required"
    ),
  lat: latitudeSchema,
  lng: longitudeSchema,
  selfie_data_url: z
    .string()
    .trim()
    .regex(SELFIE_DATA_URL_RE, "Invalid selfie image data")
    .max(5_000_000, "Selfie exceeds maximum allowed size")
    .optional(),
});

export const overrideAttendanceSchema = z
  .object({
    record_id: z.string().uuid("Valid attendance record ID is required").optional(),
    session_id: z.string().uuid("Valid session ID is required").optional(),
    roll_no: z.string().trim().min(1, "Roll number is required").max(64).optional(),
    college_email: z
      .string()
      .trim()
      .toLowerCase()
      .email("Valid college email is required")
      .max(254)
      .refine(isAllowedVeltechEmail, "Only @veltech.edu.in email addresses are allowed")
      .nullable()
      .optional(),
    phone: z.string().trim().max(32).nullable().optional(),
    status: attendanceStatusSchema,
  })
  .refine((data) => Boolean(data.record_id || data.roll_no), {
    message: "Either record_id or roll_no is required",
  });

export type AttendanceStatus = z.infer<typeof attendanceStatusSchema>;
export type CreateSessionInput = z.infer<typeof createSessionSchema>;
export type CheckinPayloadInput = z.infer<typeof checkinPayloadSchema>;
export type OverrideAttendanceInput = z.infer<typeof overrideAttendanceSchema>;